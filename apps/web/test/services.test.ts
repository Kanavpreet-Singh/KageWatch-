import { randomBytes, randomUUID } from "node:crypto";
import { decrypt } from "@kagewatch/core/crypto";
import { createDatabase, incidents, memberships, monitors, notificationChannels, organizations, user } from "@kagewatch/db";
import { createTestDatabase } from "@kagewatch/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuth } from "../src/server/auth-config";
import { parseEnv } from "../src/server/env";
import type { Actor } from "../src/server/services/actor";
import * as channels from "../src/server/services/channels";
import { getIncident, listIncidents } from "../src/server/services/incidents";
import * as service from "../src/server/services/monitors";
import * as pages from "../src/server/services/status-pages";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let connection: ReturnType<typeof createDatabase>;
const encryptionKey = randomBytes(32).toString("base64");

beforeAll(async () => {
  database = await createTestDatabase();
  connection = createDatabase(database.url);
});

afterAll(async () => {
  await connection.close();
  await database.drop();
});

async function actor(role: Actor["role"] = "owner", organizationId?: string): Promise<Actor> {
  const { db } = connection;
  const id = organizationId ?? (await db.insert(organizations).values({ name: "Test" }).returning())[0]!.id;
  return { db, organizationId: id, userId: randomUUID(), role, encryptionKey, allowPrivateHosts: new Set() };
}

const input = {
  name: "Checkout API",
  url: "https://api.acme.dev/health",
  method: "GET",
  headers: [{ name: "Authorization", value: "Bearer s3cret-token" }],
  body: null,
  expectedStatus: "200-299",
  bodyContains: null,
  followRedirects: true,
  intervalSeconds: 60,
  timeoutMs: 10_000,
  degradedAfterMs: 2_000,
  regions: ["iad", "fra"],
  failureThreshold: 2,
  recoveryThreshold: 2,
};

const channelInput = (url: string) => ({
  config: { type: "webhook", url, secret: "whsec_0123456789abcdef" },
  preferences: { name: "Ops hook", enabled: true, notifyOnDown: true, notifyOnRecovery: true, delaySeconds: 0, monitorIds: null },
});

describe("monitor secrets and validation", () => {
  it("stores headers encrypted and never returns their values", async () => {
    const owner = await actor();
    const { id } = await service.createMonitor(owner, input);

    const [row] = await owner.db.select().from(monitors).where(eq(monitors.id, id));
    expect(row!.headersEncrypted).not.toContain("s3cret");

    const view = await service.getMonitor(owner, id);
    expect(JSON.stringify(view)).not.toContain("s3cret");
    expect(view.headers).toEqual([{ name: "Authorization", value: service.KEPT_SECRET }]);
  });

  it("keeps a masked header value when the monitor is edited", async () => {
    const owner = await actor();
    const { id } = await service.createMonitor(owner, input);
    const before = await service.getMonitor(owner, id);

    await service.updateMonitor(owner, id, before.version, { ...input, name: "Renamed", headers: before.headers });
    const [row] = await owner.db.select().from(monitors).where(eq(monitors.id, id));
    expect(decrypt(row!.headersEncrypted!, encryptionKey)).toContain("s3cret-token");
  });

  it("refuses an edit made from a stale form", async () => {
    const owner = await actor();
    const { id } = await service.createMonitor(owner, input);
    const { version } = await service.getMonitor(owner, id);
    await service.updateMonitor(owner, id, version, input);
    await expect(service.updateMonitor(owner, id, version, input)).rejects.toMatchObject({ code: "conflict" });
  });

  it.each(["http://127.0.0.1/", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "file:///etc/passwd"])(
    "refuses to monitor %s",
    async (url) => {
      const owner = await actor();
      await expect(service.createMonitor(owner, { ...input, url })).rejects.toMatchObject({ code: "invalid" });
    },
  );

  it("refuses a webhook channel that points inside the network", async () => {
    const owner = await actor();
    await expect(channels.createChannel(owner, channelInput("http://10.0.0.5/hook"))).rejects.toMatchObject({
      code: "invalid",
    });
  });
});

describe("workspace isolation", () => {
  it("answers 'not found' for everything that belongs to another workspace", async () => {
    const owner = await actor();
    const outsider = await actor();
    const { id: monitorId } = await service.createMonitor(owner, input);
    await channels.createChannel(owner, channelInput("https://hooks.acme.dev/kw"));
    const [channel] = await channels.listChannels(owner);
    const { id: pageId } = await pages.saveStatusPage(owner, null, {
      title: "Acme",
      slug: "acme-isolation",
      description: null,
      published: false,
      components: [],
    });
    const [incident] = await owner.db
      .insert(incidents)
      .values({
        organizationId: owner.organizationId,
        monitorId,
        startedAt: new Date(),
        confirmedAt: new Date(),
        causeKind: "status",
        causeSummary: "503",
        openingRoundId: randomUUID(),
      })
      .returning();

    const attempts = [
      () => service.getMonitor(outsider, monitorId),
      () => service.updateMonitor(outsider, monitorId, 1, input),
      () => service.setPaused(outsider, monitorId, true),
      () => service.checkNow(outsider, monitorId),
      () => service.deleteMonitor(outsider, monitorId),
      () => channels.updateChannel(outsider, channel!.id, channelInput("https://x.dev").preferences),
      () => channels.deleteChannel(outsider, channel!.id),
      () => channels.sendTest(outsider, channel!.id),
      () => pages.getStatusPage(outsider, pageId),
      () => pages.deleteStatusPage(outsider, pageId),
      () => getIncident(outsider, incident!.id),
      // Attaching someone else's monitor to your own resources.
      () => pages.saveStatusPage(outsider, null, {
        title: "Theirs",
        slug: "theirs",
        description: null,
        published: true,
        components: [{ monitorId, displayName: "Stolen" }],
      }),
      () => channels.createChannel(outsider, {
        ...channelInput("https://x.dev/h"),
        preferences: { ...channelInput("https://x.dev").preferences, monitorIds: [monitorId] },
      }),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ code: "not_found" });

    expect(await service.listMonitors(outsider)).toEqual([]);
    expect(await channels.listChannels(outsider)).toEqual([]);
    expect(await listIncidents(outsider)).toEqual([]);
    expect((await service.getMonitor(owner, monitorId)).paused).toBe(false);
  });

  it("lets a viewer read but not change, and hides channel destinations", async () => {
    const owner = await actor();
    const viewer = await actor("viewer", owner.organizationId);
    const { id } = await service.createMonitor(owner, input);
    await channels.createChannel(owner, channelInput("https://hooks.acme.dev/private-token"));

    expect(await service.listMonitors(viewer)).toHaveLength(1);
    expect(JSON.stringify(await channels.listChannels(viewer))).not.toContain("hooks.acme.dev");
    expect(JSON.stringify(await channels.listChannels(owner))).not.toContain("private-token");

    for (const attempt of [
      () => service.createMonitor(viewer, input),
      () => service.updateMonitor(viewer, id, 1, input),
      () => service.setPaused(viewer, id, true),
      () => service.checkNow(viewer, id),
      () => service.deleteMonitor(viewer, id),
      () => channels.createChannel(viewer, channelInput("https://x.dev/h")),
      () => pages.saveStatusPage(viewer, null, {}),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: "forbidden" });
    }
  });
});

describe("public status page", () => {
  it("publishes display names and states, and nothing about the target", async () => {
    const owner = await actor();
    const { id: monitorId } = await service.createMonitor(owner, { ...input, name: "internal-billing-v2" });
    const page = {
      title: "Acme status",
      slug: "acme-public",
      description: null,
      published: false,
      components: [{ monitorId, displayName: "Payments" }],
    };
    const { id } = await pages.saveStatusPage(owner, null, page);
    expect(await pages.getPublicStatus(owner.db, "acme-public")).toBeNull();

    await pages.saveStatusPage(owner, id, { ...page, published: true });
    const published = JSON.stringify(await pages.getPublicStatus(owner.db, "acme-public"));
    expect(published).toContain("Payments");
    for (const secret of ["internal-billing", "api.acme.dev", "s3cret", "Authorization", monitorId, owner.organizationId]) {
      expect(published).not.toContain(secret);
    }
  });

  it("rejects the same monitor listed twice", async () => {
    const owner = await actor();
    const { id: monitorId } = await service.createMonitor(owner, input);
    await expect(
      pages.saveStatusPage(owner, null, {
        title: "Twice",
        slug: "twice",
        description: null,
        published: true,
        components: [
          { monitorId, displayName: "A" },
          { monitorId, displayName: "B" },
        ],
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("accounts", () => {
  const env = parseEnv({
    DATABASE_URL: "unused",
    ENCRYPTION_KEY: encryptionKey,
    BETTER_AUTH_SECRET: "a-secret-that-is-long-enough-for-tests",
    BETTER_AUTH_URL: "http://localhost:3000",
  } as unknown as NodeJS.ProcessEnv);
  const password = "correct-horse-battery";

  it("gives every new account its own workspace as owner", async () => {
    const auth = createAuth(connection.db, env);
    const { user: created } = await auth.api.signUpEmail({ body: { name: "Mei Tanaka", email: "mei@acme.dev", password } });
    const rows = await connection.db.select().from(memberships).where(eq(memberships.userId, created.id));
    expect(rows).toMatchObject([{ role: "owner" }]);
  });

  it("does not let anyone change the shared demo account", async () => {
    const auth = createAuth(connection.db, env);
    await auth.api.signUpEmail({ body: { name: "Demo", email: env.demoEmail, password } });

    const post = (path: string, body: unknown, cookie = "") =>
      auth.handler(
        new Request(`http://localhost:3000/api/auth${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:3000", cookie },
          body: JSON.stringify(body),
        }),
      );
    const signedIn = await post("/sign-in/email", { email: env.demoEmail, password });
    const cookie = signedIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

    const response = await post("/change-password", { currentPassword: password, newPassword: "taken-over-12345" }, cookie);
    expect(response.status).toBe(403);
    expect((await post("/sign-in/email", { email: env.demoEmail, password })).status).toBe(200);
    expect(await connection.db.select().from(user).where(eq(user.email, env.demoEmail))).toHaveLength(1);
  });
});
