import { rateLimit, session, user } from "@kagewatch/db";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { DatabaseContext } from "../src/context";
import { applyRetention } from "../src/scheduler/sweep";
import { createTestDatabase, testContext } from "./testkit";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let ctx: DatabaseContext;

beforeAll(async () => {
  database = await createTestDatabase();
  ctx = testContext(database.url);
});

afterAll(async () => {
  await ctx.close();
  await database.drop();
});

it("removes expired sessions and stale rate limit counters, and keeps live ones", async () => {
  const now = new Date();
  await ctx.db.insert(user).values({ id: "u1", name: "Mei", email: "mei@acme.dev" });
  await ctx.db.insert(session).values([
    { id: "live", token: "a", userId: "u1", expiresAt: new Date(now.getTime() + 60_000) },
    { id: "expired", token: "b", userId: "u1", expiresAt: new Date(now.getTime() - 60_000) },
  ]);
  await ctx.db.insert(rateLimit).values([
    { id: "recent", key: "a", count: 1, lastRequest: now.getTime() },
    { id: "stale", key: "b", count: 1, lastRequest: now.getTime() - 2 * 86_400_000 },
  ]);

  await applyRetention(ctx, now);

  expect((await ctx.db.select().from(session)).map((s) => s.id)).toEqual(["live"]);
  expect((await ctx.db.select().from(rateLimit)).map((r) => r.id)).toEqual(["recent"]);
});
