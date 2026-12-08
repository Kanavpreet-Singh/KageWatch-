import {
  checkResults,
  checkRounds,
  incidentEvents,
  incidents,
  maintenanceWindows,
  notificationDeliveries,
  roundRollups,
} from "@kagewatch/db";
import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DatabaseContext } from "../src/context";
import { recordResult } from "../src/evaluator/finalize";
import { deliverDueNotifications } from "../src/notifier/outbox";
import type { Sender } from "../src/notifier/send";
import { claimDueRounds, scheduleDueChecks } from "../src/scheduler/dispatch";
import { sweep } from "../src/scheduler/sweep";
import {
  createChannel,
  createMonitor,
  createTestDatabase,
  getMonitor,
  result,
  seedOrganization,
  testContext,
} from "./testkit";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let ctx: DatabaseContext;
let org: string;

beforeAll(async () => {
  database = await createTestDatabase();
  ctx = testContext(database.url);
  org = await seedOrganization(ctx);
});

afterAll(async () => {
  await ctx.close();
  await database.drop();
});

/** Removes other monitors so each test schedules only its own. */
async function isolate() {
  await ctx.db.execute(sql`delete from monitors`);
  await ctx.db.execute(sql`delete from notification_channels`);
}

/** Schedules one round and answers it from every region. */
async function round(monitorId: string, answers: boolean[]) {
  await ctx.db.execute(sql`update monitors set next_check_at = now() - interval '1 second' where id = ${monitorId}`);
  const [due] = await claimDueRounds(ctx);
  const regions = due!.round.expectedRegions;
  for (const [i, ok] of answers.entries()) {
    await recordResult(ctx, result(due!.round.id, monitorId, regions[i]!, ok));
  }
  return due!.round.id;
}

const incidentsFor = (monitorId: string) => ctx.db.select().from(incidents).where(eq(incidents.monitorId, monitorId));

const deliveriesFor = (incidentId: string) =>
  ctx.db
    .select()
    .from(notificationDeliveries)
    .where(eq(notificationDeliveries.incidentId, incidentId))
    .orderBy(asc(notificationDeliveries.createdAt));

describe("scheduling", () => {
  it("does not hand the same check to two schedulers", async () => {
    await isolate();
    for (let i = 0; i < 40; i++) await createMonitor(ctx, org);
    const second = testContext(database.url);

    const claims = await Promise.all([claimDueRounds(ctx), claimDueRounds(second), claimDueRounds(ctx)]);
    await second.close();

    const ids = claims.flat().map((c) => c.monitor.id);
    expect(ids).toHaveLength(40);
    expect(new Set(ids).size).toBe(40);
  });

  it("runs a missed check once and skips the rest", async () => {
    await isolate();
    const monitor = await createMonitor(ctx, org, { intervalSeconds: 60 });
    await ctx.db.execute(sql`update monitors set next_check_at = now() - interval '1 hour' where id = ${monitor.id}`);

    expect(await claimDueRounds(ctx)).toHaveLength(1);
    expect(await claimDueRounds(ctx)).toHaveLength(0);
    const next = (await getMonitor(ctx, monitor.id)).nextCheckAt.getTime();
    expect(next).toBeGreaterThan(Date.now());
    expect(next).toBeLessThanOrEqual(Date.now() + 60_000);
  });

  it("does not queue behind a round that is still open", async () => {
    await isolate();
    const monitor = await createMonitor(ctx, org);
    await claimDueRounds(ctx);
    await ctx.db.execute(sql`update monitors set next_check_at = now() - interval '1 second' where id = ${monitor.id}`);
    expect(await claimDueRounds(ctx)).toHaveLength(0);
  });

  it("skips paused monitors", async () => {
    await isolate();
    await createMonitor(ctx, org, { paused: true });
    expect(await claimDueRounds(ctx)).toHaveLength(0);
  });

  it("re-dispatches a round that was committed but never enqueued", async () => {
    await isolate();
    const monitor = await createMonitor(ctx, org);
    // The scheduler "dies" here: the claim is committed, dispatch never runs.
    await claimDueRounds(ctx, new Date());

    const later = new Date(Date.now() + 8000);
    expect((await sweep(ctx, later)).redispatched).toBe(1);
    const [stored] = await ctx.db.select().from(checkRounds).where(eq(checkRounds.monitorId, monitor.id));
    expect(stored!.dispatchedAt).not.toBeNull();
    expect(await ctx.queue("probe-iad").getJob(`${stored!.id}.iad`)).toBeDefined();
  });

  it("closes a round at its deadline and removes unclaimed jobs", async () => {
    await isolate();
    const monitor = await createMonitor(ctx, org);
    await scheduleDueChecks(ctx);
    const [open] = await ctx.db.select().from(checkRounds).where(eq(checkRounds.monitorId, monitor.id));
    await recordResult(ctx, result(open!.id, monitor.id, "iad", false));

    await sweep(ctx, new Date(open!.deadlineAt.getTime() + 1000));

    const [closed] = await ctx.db.select().from(checkRounds).where(eq(checkRounds.id, open!.id));
    expect(closed).toMatchObject({ verdict: "inconclusive", reports: 1 });
    expect(await ctx.queue("probe-fra").getJob(`${open!.id}.fra`)).toBeUndefined();
    // One scout's word is not evidence, and our own gap changes nothing.
    expect(await getMonitor(ctx, monitor.id)).toMatchObject({ status: "pending", consecutiveFailures: 0 });
  });
});

describe("certificate expiry", () => {
  const days = (n: number) => new Date(Date.now() + n * 86_400_000 + 3_600_000);

  async function seeing(monitorId: string, expiresAt: Date) {
    await ctx.db.execute(sql`update monitors set next_check_at = now() - interval '1 second' where id = ${monitorId}`);
    const [due] = await claimDueRounds(ctx);
    for (const region of due!.round.expectedRegions) {
      const answer = result(due!.round.id, monitorId, region, true);
      await recordResult(ctx, {
        ...answer,
        details: { ...answer.details, certificateExpiresAt: expiresAt.toISOString() },
      });
    }
  }

  it("warns once at each level, and starts over after renewal", async () => {
    await isolate();
    const monitor = await createMonitor(ctx, org);
    await createChannel(ctx, org, { type: "webhook", url: "https://hooks.acme.dev/x", secret: "s".repeat(32) });
    const warnings = async () =>
      (await ctx.db.select().from(notificationDeliveries).where(eq(notificationDeliveries.event, "certificate"))).length;

    const first = days(40);
    await seeing(monitor.id, first);
    expect(await warnings()).toBe(0);
    expect((await getMonitor(ctx, monitor.id)).certificateExpiresAt).toEqual(first);

    const soon = days(10);
    await seeing(monitor.id, soon);
    await seeing(monitor.id, soon);
    expect(await warnings()).toBe(1);

    const urgent = days(1);
    await seeing(monitor.id, urgent);
    expect(await warnings()).toBe(2);

    await seeing(monitor.id, days(90));
    expect((await getMonitor(ctx, monitor.id)).certificateWarnedDays).toBeNull();
    await seeing(monitor.id, days(5));
    expect(await warnings()).toBe(3);
  });
});

describe("maintenance", () => {
  const during = (monitorId: string | null) =>
    ctx.db.insert(maintenanceWindows).values({
      organizationId: org,
      title: "Upgrade",
      startsAt: new Date(Date.now() - 3_600_000),
      endsAt: new Date(Date.now() + 3_600_000),
      monitorIds: monitorId ? [monitorId] : null,
    });

  it("records failures during planned work without raising or counting them", async () => {
    await isolate();
    await ctx.db.delete(maintenanceWindows);
    const monitor = await createMonitor(ctx, org);
    await during(monitor.id);
    for (let i = 0; i < 3; i++) await round(monitor.id, [false, false, false]);

    expect(await incidentsFor(monitor.id)).toHaveLength(0);
    expect(await getMonitor(ctx, monitor.id)).toMatchObject({ status: "down", consecutiveFailures: 0 });
    const rounds = await ctx.db.select().from(checkRounds).where(eq(checkRounds.monitorId, monitor.id));
    expect(rounds.every((r) => r.maintenance && r.verdict === "down")).toBe(true);
    const counted = await ctx.db.select().from(roundRollups).where(eq(roundRollups.monitorId, monitor.id));
    expect(counted.reduce((n, r) => n + r.rounds, 0)).toBe(0);

    // Still broken when the work ends: confirmed afresh, then raised.
    await ctx.db.delete(maintenanceWindows);
    await round(monitor.id, [false, false, false]);
    expect(await incidentsFor(monitor.id)).toHaveLength(0);
    await round(monitor.id, [false, false, false]);
    expect(await incidentsFor(monitor.id)).toHaveLength(1);
  });

  it("covers only the monitors it names", async () => {
    await isolate();
    await ctx.db.delete(maintenanceWindows);
    const covered = await createMonitor(ctx, org, { nextCheckAt: new Date(Date.now() + 3_600_000) });
    const other = await createMonitor(ctx, org, { nextCheckAt: new Date(Date.now() + 3_600_000) });
    await during(covered.id);
    for (let i = 0; i < 2; i++) await round(other.id, [false, false, false]);
    expect(await incidentsFor(other.id)).toHaveLength(1);
    await ctx.db.delete(maintenanceWindows);
  });
});

describe("verification and incidents", () => {
  it("does not open an incident when regions disagree", async () => {
    await isolate();
    const monitor = await createMonitor(ctx, org);
    for (let i = 0; i < 3; i++) await round(monitor.id, [false, true, true]);

    expect(await incidentsFor(monitor.id)).toHaveLength(0);
    expect((await getMonitor(ctx, monitor.id)).status).toBe("degraded");
  });

  it("brings the confirmation check forward", async () => {
    await isolate();
    const monitor = await createMonitor(ctx, org, { intervalSeconds: 300 });
    await round(monitor.id, [false, false, true]);

    const wait = (await getMonitor(ctx, monitor.id)).nextCheckAt.getTime() - Date.now();
    expect(wait).toBeLessThanOrEqual(10_000);
    expect(await incidentsFor(monitor.id)).toHaveLength(0);
  });

  it("opens one incident, then resolves it only after recovery is confirmed", async () => {
    await isolate();
    const monitor = await createMonitor(ctx, org);
    const first = await round(monitor.id, [false, false, false]);
    for (let i = 0; i < 3; i++) await round(monitor.id, [false, false, false]);

    let [incident] = await incidentsFor(monitor.id);
    expect(await incidentsFor(monitor.id)).toHaveLength(1);
    const [firstRound] = await ctx.db.select().from(checkRounds).where(eq(checkRounds.id, first));
    expect(incident!.startedAt).toEqual(firstRound!.scheduledFor);
    expect(incident!.causeSummary).toContain("503");

    await round(monitor.id, [true, true, true]);
    [incident] = await incidentsFor(monitor.id);
    expect(incident!.resolvedAt).toBeNull();

    await round(monitor.id, [true, true, true]);
    [incident] = await incidentsFor(monitor.id);
    expect(incident!.resolvedAt).not.toBeNull();
    expect((await getMonitor(ctx, monitor.id)).status).toBe("up");

    const timeline = await ctx.db
      .select({ type: incidentEvents.type })
      .from(incidentEvents)
      .where(eq(incidentEvents.incidentId, incident!.id))
      .orderBy(asc(incidentEvents.id));
    expect(timeline.map((e) => e.type)).toEqual(["suspected", "opened", "recovering", "resolved"]);

    // A later failure is a new incident.
    await round(monitor.id, [false, false, false]);
    await round(monitor.id, [false, false, false]);
    expect(await incidentsFor(monitor.id)).toHaveLength(2);
  });

  it("survives every result arriving at once, and twice", async () => {
    await isolate();
    const monitor = await createMonitor(ctx, org, { failureThreshold: 1 });
    await createChannel(ctx, org, { type: "email", to: "ops@example.com" });
    const [due] = await claimDueRounds(ctx);

    const reports = ["iad", "fra", "sin"].map((region) => result(due!.round.id, monitor.id, region, false));
    await Promise.all([...reports, ...reports, ...reports].map((report) => recordResult(ctx, report)));

    const found = await incidentsFor(monitor.id);
    expect(found).toHaveLength(1);
    expect(await ctx.db.$count(checkResults, eq(checkResults.roundId, due!.round.id))).toBe(3);
    expect(await deliveriesFor(found[0]!.id)).toHaveLength(1);
    const [rollup] = await ctx.db.select().from(roundRollups).where(eq(roundRollups.monitorId, monitor.id));
    expect(rollup).toMatchObject({ rounds: 1, downRounds: 1 });
  });

  it("refuses a second open incident at the database level", async () => {
    await isolate();
    const monitor = await createMonitor(ctx, org, { failureThreshold: 1 });
    await round(monitor.id, [false, false, false]);
    const [incident] = await incidentsFor(monitor.id);
    await expect(ctx.db.insert(incidents).values({ ...incident!, id: undefined })).rejects.toThrow();
  });

  it("ignores a round that is older than the monitor's state", async () => {
    await isolate();
    const monitor = await createMonitor(ctx, org, { failureThreshold: 1 });
    await round(monitor.id, [true, true, true]);

    const [old] = await ctx.db
      .insert(checkRounds)
      .values({
        monitorId: monitor.id,
        scheduledFor: new Date(Date.now() - 3_600_000),
        deadlineAt: new Date(Date.now() + 60_000),
        expectedRegions: ["iad", "fra", "sin"],
      })
      .returning();
    for (const region of ["iad", "fra", "sin"]) await recordResult(ctx, result(old!.id, monitor.id, region, false));

    expect((await getMonitor(ctx, monitor.id)).status).toBe("up");
    expect(await incidentsFor(monitor.id)).toHaveLength(0);
  });
});

describe("notifications", () => {
  async function outage(channelPatch = {}) {
    await isolate();
    const monitor = await createMonitor(ctx, org, { failureThreshold: 1, recoveryThreshold: 1 });
    await createChannel(ctx, org, { type: "email", to: "ops@example.com" }, channelPatch);
    await round(monitor.id, [false, false, false]);
    const [incident] = await incidentsFor(monitor.id);
    return { monitor, incidentId: incident!.id };
  }

  const later = (ms: number) => new Date(Date.now() + ms);

  it("retries with backoff and sends once", async () => {
    const { incidentId } = await outage();
    let calls = 0;
    const flaky: Sender = async () => {
      if (++calls < 3) throw new Error("SMTP unavailable");
    };

    await deliverDueNotifications(ctx, flaky);
    // Not due again yet.
    expect(await deliverDueNotifications(ctx, flaky)).toBe(0);

    await deliverDueNotifications(ctx, flaky, later(60_000));
    await deliverDueNotifications(ctx, flaky, later(600_000));
    await deliverDueNotifications(ctx, flaky, later(3_600_000));

    expect(calls).toBe(3);
    const [delivery] = await deliveriesFor(incidentId);
    expect(delivery).toMatchObject({ status: "sent", attempts: 3, lastError: null });
  });

  it("gives up after the last attempt and records why", async () => {
    const { incidentId } = await outage();
    const broken: Sender = async () => {
      throw new Error("Connection refused");
    };
    for (let day = 1; day <= 10; day++) await deliverDueNotifications(ctx, broken, later(day * 86_400_000));

    const [delivery] = await deliveriesFor(incidentId);
    expect(delivery).toMatchObject({ status: "failed", attempts: 6, lastError: "Connection refused" });
    const events = await ctx.db.select().from(incidentEvents).where(eq(incidentEvents.incidentId, incidentId));
    expect(events.map((e) => e.type)).toContain("notification_failed");
  });

  it("does not send a delivery twice when two notifiers run", async () => {
    await outage();
    let calls = 0;
    const send: Sender = async () => {
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 100));
    };
    await Promise.all([deliverDueNotifications(ctx, send), deliverDueNotifications(ctx, send)]);
    expect(calls).toBe(1);
  });

  it("sends a recovery notice after the outage notice", async () => {
    const { monitor, incidentId } = await outage();
    await deliverDueNotifications(ctx, async () => {});
    await round(monitor.id, [true, true, true]);

    expect((await deliveriesFor(incidentId)).map((d) => d.event)).toEqual(["down", "recovery"]);
  });

  it("stays silent about an outage shorter than the channel's delay", async () => {
    const { monitor, incidentId } = await outage({ delaySeconds: 600 });
    let calls = 0;
    const send: Sender = async () => void calls++;
    await deliverDueNotifications(ctx, send);
    await round(monitor.id, [true, true, true]);
    await deliverDueNotifications(ctx, send, later(3_600_000));

    expect(calls).toBe(0);
    expect((await deliveriesFor(incidentId)).map((d) => [d.event, d.status])).toEqual([["down", "cancelled"]]);
  });
});
