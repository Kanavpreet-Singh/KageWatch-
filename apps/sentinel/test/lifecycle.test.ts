import { incidentEvents, incidents, notificationDeliveries } from "@kagewatch/db";
import { signWebhook } from "@kagewatch/core/crypto";
import { asc, eq, sql } from "drizzle-orm";
import type http from "node:http";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { DatabaseContext } from "../src/context";
import { startSentinel } from "../src/sentinel";
import {
  createChannel,
  createMonitor,
  createTestDatabase,
  getMonitor,
  listen,
  seedOrganization,
  testConfig,
  until,
} from "./testkit";

/**
 * The whole path with nothing stubbed: scheduler, three scouts, evaluator and
 * notifier, a real target that is switched off and on, and a real webhook.
 */

const SECRET = "webhook-signing-secret";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let sentinel: Awaited<ReturnType<typeof startSentinel>>;
let ctx: DatabaseContext;
let target: Awaited<ReturnType<typeof listen>>;
let hook: Awaited<ReturnType<typeof listen>>;
let healthy = true;
const received: { headers: http.IncomingHttpHeaders; body: string }[] = [];

beforeAll(async () => {
  database = await createTestDatabase();
  target = await listen((_request, response) => {
    response.writeHead(healthy ? 200 : 503).end(healthy ? "ok" : "unavailable");
  });
  hook = await listen((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      received.push({ headers: request.headers, body });
      response.end();
    });
  });
  sentinel = await startSentinel(
    testConfig(database.url, {
      roles: new Set(["scheduler", "scout", "evaluator", "notifier"]),
      scoutRegions: ["iad", "fra", "sin"],
    }),
  );
  sentinel.ctx.log.level = "silent";
  ctx = sentinel.ctx as DatabaseContext;
});

afterAll(async () => {
  await sentinel.stop();
  target.close();
  hook.close();
  await database.drop();
});

it("detects, verifies, alerts and resolves an outage", async () => {
  const org = await seedOrganization(ctx);
  await createChannel(ctx, org, { type: "webhook", url: hook.url, secret: SECRET });
  const monitor = await createMonitor(ctx, org, { url: target.url, timeoutMs: 3000 });
  // Rather than wait for the interval, keep making the monitor due.
  const hurry = () => ctx.db.execute(sql`update monitors set next_check_at = now() where id = ${monitor.id}`);
  const waitFor = (what: string, check: () => Promise<unknown>) =>
    until(
      async () => {
        await hurry();
        return check();
      },
      { what, intervalMs: 400 },
    );

  await waitFor("first success", async () => (await getMonitor(ctx, monitor.id)).status === "up");

  healthy = false;
  const incident = await waitFor("an incident", async () => {
    const [found] = await ctx.db.select().from(incidents).where(eq(incidents.monitorId, monitor.id));
    return found;
  }) as typeof incidents.$inferSelect;
  expect(incident.causeKind).toBe("status");
  await until(async () => received.length === 1, { what: "the outage webhook" });

  healthy = true;
  await waitFor("resolution", async () => {
    const [found] = await ctx.db.select().from(incidents).where(eq(incidents.id, incident.id));
    return found?.resolvedAt;
  });
  await until(async () => received.length === 2, { what: "the recovery webhook" });

  expect(received.map((r) => r.headers["x-kagewatch-event"])).toEqual(["down", "recovery"]);
  const [first] = received;
  const timestamp = Number(first!.headers["x-kagewatch-timestamp"]);
  expect(first!.headers["x-kagewatch-signature"]).toBe(`sha256=${signWebhook(first!.body, SECRET, timestamp)}`);

  const deliveries = await ctx.db
    .select()
    .from(notificationDeliveries)
    .where(eq(notificationDeliveries.incidentId, incident.id));
  expect(deliveries.map((d) => d.status)).toEqual(["sent", "sent"]);

  const timeline = await ctx.db
    .select({ type: incidentEvents.type })
    .from(incidentEvents)
    .where(eq(incidentEvents.incidentId, incident.id))
    .orderBy(asc(incidentEvents.id));
  expect(timeline.map((e) => e.type)).toEqual(
    expect.arrayContaining(["suspected", "opened", "notification_sent", "recovering", "resolved"]),
  );
  expect(await ctx.db.$count(incidents, eq(incidents.monitorId, monitor.id))).toBe(1);
}, 90_000);
