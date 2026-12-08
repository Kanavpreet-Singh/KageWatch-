import { randomBytes, randomUUID } from "node:crypto";
import { createDatabase, memberships, organizations, user } from "@kagewatch/db";
import { createTestDatabase } from "@kagewatch/db/testing";
import { afterAll, beforeAll, expect, it } from "vitest";
import { listActivity } from "../src/server/services/activity";
import type { Actor } from "../src/server/services/actor";
import { authenticateApiKey, createApiKey } from "../src/server/services/api-keys";
import { createMonitor, deleteMonitor, setPaused } from "../src/server/services/monitors";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let connection: ReturnType<typeof createDatabase>;

beforeAll(async () => {
  database = await createTestDatabase();
  connection = createDatabase(database.url);
});

afterAll(async () => {
  await connection.close();
  await database.drop();
});

async function owner(): Promise<Actor> {
  const { db } = connection;
  const userId = randomUUID();
  await db.insert(user).values({ id: userId, name: "Mei", email: `${userId}@acme.dev` });
  const [organization] = await db.insert(organizations).values({ name: "Acme" }).returning();
  await db.insert(memberships).values({ organizationId: organization!.id, userId, role: "owner" });
  const config = { encryptionKey: randomBytes(32).toString("base64"), allowPrivateHosts: new Set<string>() };
  return { db, organizationId: organization!.id, userId, role: "owner", ...config };
}

const monitor = {
  name: "Checkout",
  url: "https://example.com/health?token=hunter2",
  method: "GET",
  headers: [],
  body: null,
  expectedStatus: "200-299",
  bodyContains: null,
  timeoutMs: 10_000,
  intervalSeconds: 60,
  followRedirects: true,
  degradedAfterMs: null,
  regions: ["bom"],
  quorum: 1,
  failureThreshold: 2,
  recoveryThreshold: 2,
};

it("names who did what, for people and API keys, and keeps it after deletion", async () => {
  const actor = await owner();
  const { id } = await createMonitor(actor, monitor);
  await setPaused(actor, id, true);

  const { key } = await createApiKey(actor, { name: "deploy", scope: "write" });
  const machine = await authenticateApiKey(actor.db, key, actor);
  await deleteMonitor(machine!, id);

  const entries = await listActivity(actor);
  expect(entries.map((e) => `${e.actorName} ${e.action} ${e.subject}`)).toEqual([
    "API key deploy deleted the monitor Checkout",
    "Mei created the API key deploy",
    "Mei paused the monitor Checkout",
    "Mei added the monitor Checkout",
  ]);
  // Targets and secrets stay out of the log.
  expect(JSON.stringify(entries)).not.toMatch(/hunter2|example\.com|kw_/);
});

it("shows a workspace only its own entries and records nothing for refused changes", async () => {
  const actor = await owner();
  const other = await owner();
  await createMonitor(actor, monitor);
  await expect(createMonitor({ ...actor, role: "viewer" }, monitor)).rejects.toMatchObject({ code: "forbidden" });

  expect(await listActivity(actor)).toHaveLength(1);
  expect(await listActivity(other)).toEqual([]);
});
