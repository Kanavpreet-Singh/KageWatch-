import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkResults, checkRounds } from "@kagewatch/db";
import { eq } from "drizzle-orm";
import type http from "node:http";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { DatabaseContext } from "../src/context";
import { startSentinel } from "../src/sentinel";
import {
  ENCRYPTION_KEY,
  REDIS_URL,
  createMonitor,
  createTestDatabase,
  listen,
  seedOrganization,
  testConfig,
  until,
} from "./testkit";

/** Kills a scout process in the middle of a check and expects another to finish it. */

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tsx = createRequire(path.join(app, "package.json")).resolve("tsx/cli");

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let control: Awaited<ReturnType<typeof startSentinel>>;
let target: Awaited<ReturnType<typeof listen>>;
const scouts = new Map<string, ChildProcess>();
const held: http.ServerResponse[] = [];
let requests = 0;

function startScout(id: string, prefix: string) {
  // A real, separate OS process, started the same way as in production.
  const child = spawn(process.execPath, [tsx, "src/main.ts"], {
    cwd: app,
    env: {
      ...process.env,
      SENTINEL_ROLES: "scout",
      SCOUT_REGIONS: "iad",
      WORKER_ID: id,
      REDIS_URL,
      ENCRYPTION_KEY,
      PROBE_ALLOW_PRIVATE_HOSTS: "127.0.0.1",
      QUEUE_PREFIX: prefix,
      NODE_ENV: "test",
      HEALTH_PORT: "",
    },
    stdio: "ignore",
  });
  scouts.set(id, child);
}

beforeAll(async () => {
  database = await createTestDatabase();
  target = await listen((_request, response) => {
    // The first request hangs until its scout is gone.
    if (++requests === 1) held.push(response);
    else response.end("ok");
  });
  const config = testConfig(database.url, { roles: new Set(["scheduler", "evaluator"]) });
  control = await startSentinel(config);
  control.ctx.log.level = "silent";
});

afterAll(async () => {
  for (const child of scouts.values()) child.kill("SIGKILL");
  held.forEach((response) => response.destroy());
  await control.stop();
  target.close();
  await database.drop();
});

it("hands a crashed scout's unfinished check to another scout", async () => {
  const ctx = control.ctx as DatabaseContext;
  const online = (id: string) =>
    until(async () => ctx.redis.exists(`${ctx.config.prefix}:worker:${id}`), { what: `${id} to report in` });

  // Only scout A is on duty when the check starts, so it is the one holding it.
  startScout("scout-a", ctx.config.prefix);
  await online("scout-a");
  const org = await seedOrganization(ctx);
  const monitor = await createMonitor(ctx, org, { url: target.url, regions: ["iad"], timeoutMs: 25_000 });
  await until(async () => requests === 1, { what: "scout A to start the check" });

  startScout("scout-b", ctx.config.prefix);
  await online("scout-b");
  // SIGKILL: no shutdown hooks, no chance to hand anything back.
  scouts.get("scout-a")!.kill("SIGKILL");
  const killedAt = Date.now();

  const stored = await until(
    async () => (await ctx.db.select().from(checkResults).where(eq(checkResults.monitorId, monitor.id)))[0],
    { what: "the recovered result", timeoutMs: 40_000 },
  );
  console.info(`Check recovered ${((Date.now() - killedAt) / 1000).toFixed(1)}s after the scout was killed`);

  expect(stored).toMatchObject({ ok: true, workerId: "scout-b" });
  expect(requests).toBe(2);
  const verdict = await until(
    async () => (await ctx.db.select().from(checkRounds).where(eq(checkRounds.id, stored.roundId)))[0]?.verdict,
  );
  expect(verdict).toBe("up");
}, 90_000);
