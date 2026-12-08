import { incidents, maintenanceWindows, monitors, notificationDeliveries } from "@kagewatch/db";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { DatabaseContext } from "../src/context";
import { claimDueRounds } from "../src/scheduler/dispatch";
import { checkHeartbeats } from "../src/scheduler/heartbeats";
import { createChannel, createMonitor, createTestDatabase, getMonitor, seedOrganization, testContext } from "./testkit";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let ctx: DatabaseContext;
let org: string;

const start = new Date("2026-03-01T00:00:00Z");
const at = (seconds: number) => new Date(start.getTime() + seconds * 1000);

beforeAll(async () => {
  database = await createTestDatabase();
  ctx = testContext(database.url);
  org = await seedOrganization(ctx);
  await createChannel(ctx, org, { type: "webhook", url: "https://hooks.acme.dev/x", secret: "s".repeat(32) });
});

afterAll(async () => {
  await ctx.close();
  await database.drop();
});

beforeEach(async () => {
  await ctx.db.delete(monitors);
  await ctx.db.delete(maintenanceWindows);
});

/** Expected every 60 seconds, with 30 seconds of grace. */
const heartbeat = () =>
  createMonitor(ctx, org, {
    kind: "heartbeat",
    url: "",
    regions: [],
    intervalSeconds: 60,
    graceSeconds: 30,
    expectSince: start,
    pingTokenHash: randomUUID(),
    nextCheckAt: start,
  });

const ping = (id: string, when: Date) => ctx.db.update(monitors).set({ lastPingAt: when }).where(eq(monitors.id, id));
const incidentsFor = (id: string) => ctx.db.select().from(incidents).where(eq(incidents.monitorId, id));

it("is never sent to the scouts", async () => {
  await heartbeat();
  expect(await claimDueRounds(ctx, at(1000))).toEqual([]);
});

it("raises one incident when the ping is late, and resolves it when one arrives", async () => {
  const monitor = await heartbeat();
  await ping(monitor.id, at(10));
  await checkHeartbeats(ctx, at(20));
  expect((await getMonitor(ctx, monitor.id)).status).toBe("up");

  // Due at 10 + 60 + 30 = 100.
  await checkHeartbeats(ctx, at(99));
  expect(await incidentsFor(monitor.id)).toHaveLength(0);
  await checkHeartbeats(ctx, at(101));
  await checkHeartbeats(ctx, at(500));
  const [incident, ...others] = await incidentsFor(monitor.id);
  expect(others).toEqual([]);
  expect(incident).toMatchObject({ causeKind: "heartbeat", startedAt: at(100), resolvedAt: null });
  expect((await getMonitor(ctx, monitor.id)).status).toBe("down");

  await ping(monitor.id, at(520));
  await checkHeartbeats(ctx, at(521));
  expect((await incidentsFor(monitor.id))[0]!.resolvedAt).toEqual(at(521));
  expect((await getMonitor(ctx, monitor.id)).status).toBe("up");
  const sent = await ctx.db.select().from(notificationDeliveries).where(eq(notificationDeliveries.incidentId, incident!.id));
  expect(sent.map((d) => d.event)).toContain("down");
});

it("notices a job that never ran at all", async () => {
  const monitor = await heartbeat();
  await checkHeartbeats(ctx, at(91));
  expect(await incidentsFor(monitor.id)).toMatchObject([{ causeSummary: "No ping has ever arrived" }]);
});

it("stays quiet during maintenance and while paused", async () => {
  const covered = await heartbeat();
  const paused = await heartbeat();
  await ctx.db.update(monitors).set({ paused: true }).where(eq(monitors.id, paused.id));
  await ctx.db
    .insert(maintenanceWindows)
    .values({ organizationId: org, title: "Work", startsAt: start, endsAt: at(3600), monitorIds: [covered.id] });

  await checkHeartbeats(ctx, at(600));
  expect(await incidentsFor(covered.id)).toHaveLength(0);
  expect(await incidentsFor(paused.id)).toHaveLength(0);
});
