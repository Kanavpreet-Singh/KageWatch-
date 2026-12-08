import { randomBytes, randomUUID } from "node:crypto";
import { errorBudget } from "@kagewatch/core";
import { createDatabase, monitors, organizations, roundRollups } from "@kagewatch/db";
import { createTestDatabase } from "@kagewatch/db/testing";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Actor } from "../src/server/services/actor";
import { availabilityCsv, objective, setObjective } from "../src/server/services/objectives";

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

async function setup() {
  const { db } = connection;
  const [organization] = await db.insert(organizations).values({ name: "Acme" }).returning();
  const actor: Actor = {
    db,
    organizationId: organization!.id,
    userId: randomUUID(),
    role: "owner",
    encryptionKey: randomBytes(32).toString("base64"),
    allowPrivateHosts: new Set(),
  };
  const [monitor] = await db
    .insert(monitors)
    .values({ organizationId: actor.organizationId, name: "API", url: "https://acme.dev", regions: ["ap-south"], intervalSeconds: 60 })
    .returning();
  return { actor, id: monitor!.id };
}

it("turns a target into downtime that can be spent", () => {
  // 0.1% of 30 days is 43.2 minutes.
  const budget = errorBudget({ target: 99.9, downRounds: 10, intervalSeconds: 60 });
  expect(budget.budgetMs).toBe(2_592_000);
  expect(budget.spentMs).toBe(600_000);
  expect(budget.remaining).toBeCloseTo(0.769, 3);
  expect(errorBudget({ target: 99.9, downRounds: 100, intervalSeconds: 60 }).remaining).toBeLessThan(0);
});

it("counts only the last 30 days against the objective, and exports 90", async () => {
  const { actor, id } = await setup();
  const now = new Date("2026-06-30T12:00:00Z");
  const hour = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000);
  await actor.db.insert(roundRollups).values([
    { monitorId: id, bucket: hour(1), rounds: 60, downRounds: 3, degradedRounds: 1 },
    { monitorId: id, bucket: hour(45), rounds: 60, downRounds: 60 },
  ]);

  expect(await objective(actor, id, now)).toBeNull();
  await setObjective(actor, id, 99.9);
  expect(await objective(actor, id, now)).toMatchObject({ rounds: 60, uptime: 0.95, spentMs: 180_000 });

  const csv = (await availabilityCsv(actor, id, now)).trim().split("\r\n");
  expect(csv).toHaveLength(3);
  expect(csv[2]).toBe(`${hour(1).toISOString()},60,3,1,95.000`);
});

it("refuses odd targets, viewers and other workspaces", async () => {
  const { actor, id } = await setup();
  const other = await setup();
  await expect(setObjective(actor, id, 50)).rejects.toMatchObject({ code: "invalid" });
  await expect(setObjective({ ...actor, role: "viewer" }, id, 99)).rejects.toMatchObject({ code: "forbidden" });
  await expect(setObjective(other.actor, id, 99)).rejects.toMatchObject({ code: "not_found" });
  await expect(availabilityCsv(other.actor, id)).rejects.toMatchObject({ code: "not_found" });
});
