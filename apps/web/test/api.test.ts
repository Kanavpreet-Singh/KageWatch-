import { randomBytes, randomUUID } from "node:crypto";
import { apiKeys, createDatabase, organizations } from "@kagewatch/db";
import { createTestDatabase } from "@kagewatch/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { badgeSvg, overallState } from "../src/lib/badge";
import { API_REQUESTS_PER_MINUTE, readJson, withApiKey } from "../src/server/api";
import { api } from "../src/server/api-resources";
import type { Actor } from "../src/server/services/actor";
import { createApiKey, listApiKeys, revokeApiKey } from "../src/server/services/api-keys";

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

async function owner(): Promise<Actor> {
  const { db } = connection;
  const [organization] = await db.insert(organizations).values({ name: "Acme" }).returning();
  return { db, organizationId: organization!.id, userId: randomUUID(), role: "owner", encryptionKey, allowPrivateHosts: new Set() };
}

const request = (key: string | null, body?: unknown) =>
  new Request("http://localhost/api/v1/monitors", {
    method: body === undefined ? "GET" : "POST",
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

const dependencies = () => ({ db: connection.db, encryptionKey, allowPrivateHosts: new Set<string>() });
const list = (key: string | null) => withApiKey(request(key), dependencies(), api.listMonitors);
const create = (key: string, body: unknown) => {
  const sent = request(key, body);
  return withApiKey(sent, dependencies(), async (actor) => api.createMonitor(actor, await readJson(sent)));
};

it("stores only a fingerprint and rejects missing, unknown and revoked keys", async () => {
  const actor = await owner();
  const { key } = await createApiKey(actor, { name: "ci", scope: "read" });
  const [row] = await actor.db.select().from(apiKeys).where(eq(apiKeys.organizationId, actor.organizationId));
  expect(JSON.stringify(row)).not.toContain(key);

  expect((await list(null)).status).toBe(401);
  expect((await list(`kw_${"a".repeat(32)}`)).status).toBe(401);
  expect((await list(key)).status).toBe(200);

  await revokeApiKey(actor, row!.id);
  expect((await list(key)).status).toBe(401);
});

it("keeps a read key from writing, and applies the same URL rules as the form", async () => {
  const actor = await owner();
  const read = (await createApiKey(actor, { name: "r", scope: "read" })).key;
  const write = (await createApiKey(actor, { name: "w", scope: "write" })).key;
  const monitor = { name: "API", url: "https://api.acme.dev/health" };

  expect((await create(read, monitor)).status).toBe(403);
  expect((await create(write, { ...monitor, url: "http://169.254.169.254/" })).status).toBe(422);
  expect((await create(write, "not json")).status).toBe(422);

  const created = await create(write, monitor);
  expect(created.status).toBe(200);
  expect(await created.json()).toMatchObject({ data: { name: "API", status: "pending" } });
});

it("only ever sees its own workspace", async () => {
  const first = await owner();
  const second = await owner();
  await create((await createApiKey(first, { name: "w", scope: "write" })).key, { name: "Secret", url: "https://a.dev" });
  const other = (await createApiKey(second, { name: "w", scope: "write" })).key;

  expect(await (await list(other)).json()).toEqual({ data: [] });
});

it("limits how often a key can call", async () => {
  const actor = await owner();
  const { key } = await createApiKey(actor, { name: "busy", scope: "read" });
  const statuses = [];
  for (let i = 0; i <= API_REQUESTS_PER_MINUTE; i++) statuses.push((await list(key)).status);
  expect(statuses.slice(0, -1).every((s) => s === 200)).toBe(true);
  expect(statuses.at(-1)).toBe(429);
});

it("lets only owners manage keys", async () => {
  const actor = await owner();
  await expect(createApiKey({ ...actor, role: "editor" }, { name: "x", scope: "write" })).rejects.toMatchObject({
    code: "forbidden",
  });
  expect(() => listApiKeys({ ...actor, role: "viewer" })).toThrow();
});

it("sums a status page up as its worst component", () => {
  expect(overallState(["up", "down", "degraded"])).toBe("outage");
  expect(overallState(["up", "maintenance"])).toBe("maintenance");
  expect(overallState(["up", "paused"])).toBe("operational");
  expect(overallState([])).toBe("unknown");
  expect(badgeSvg("outage")).toContain("status: outage");
});
