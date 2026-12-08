import { OBJECTIVE_TARGETS, OBJECTIVE_WINDOW_DAYS, errorBudget, type ErrorBudget } from "@kagewatch/core";
import { monitors, roundRollups } from "@kagewatch/db";
import { and, asc, eq, gte, sql } from "drizzle-orm";
import { ServiceError, assertCanWrite, isUuid, notFound, type Actor } from "./actor";
import { record } from "./activity";

/** How far back the export goes: as long as rollups are kept. */
const EXPORT_DAYS = 90;

const DAY = 86_400_000;

async function httpMonitor(actor: Actor, id: string) {
  if (!isUuid(id)) notFound("Monitor");
  const [row] = await actor.db
    .select({ id: monitors.id, name: monitors.name, target: monitors.sloTarget, intervalSeconds: monitors.intervalSeconds })
    .from(monitors)
    .where(and(eq(monitors.id, id), eq(monitors.organizationId, actor.organizationId), eq(monitors.kind, "http")));
  return row ?? notFound("Monitor");
}

export async function setObjective(actor: Actor, id: string, target: number | null): Promise<void> {
  assertCanWrite(actor);
  if (target !== null && !(OBJECTIVE_TARGETS as readonly number[]).includes(target)) {
    throw new ServiceError("Choose one of the listed objectives", "invalid");
  }
  const monitor = await httpMonitor(actor, id);
  await actor.db.update(monitors).set({ sloTarget: target }).where(eq(monitors.id, id));
  await record(actor, target === null ? "removed the uptime objective of" : `set a ${target}% uptime objective for`, monitor.name);
}

export type Objective = ErrorBudget & { target: number; uptime: number | null; rounds: number };

export async function objective(actor: Actor, id: string, now = new Date()): Promise<Objective | null> {
  const monitor = await httpMonitor(actor, id);
  if (monitor.target === null) return null;

  const [totals] = await actor.db
    .select({
      rounds: sql<number>`coalesce(sum(${roundRollups.rounds}), 0)::int`,
      downRounds: sql<number>`coalesce(sum(${roundRollups.downRounds}), 0)::int`,
    })
    .from(roundRollups)
    .where(
      and(eq(roundRollups.monitorId, id), gte(roundRollups.bucket, new Date(now.getTime() - OBJECTIVE_WINDOW_DAYS * DAY))),
    );
  const { rounds, downRounds } = totals!;

  return {
    ...errorBudget({ target: monitor.target, downRounds, intervalSeconds: monitor.intervalSeconds }),
    target: monitor.target,
    rounds,
    uptime: rounds ? 1 - downRounds / rounds : null,
  };
}

/** Hourly availability as CSV. Every cell is a number or a timestamp, so nothing needs escaping. */
export async function availabilityCsv(actor: Actor, id: string, now = new Date()): Promise<string> {
  await httpMonitor(actor, id);
  const rows = await actor.db
    .select()
    .from(roundRollups)
    .where(and(eq(roundRollups.monitorId, id), gte(roundRollups.bucket, new Date(now.getTime() - EXPORT_DAYS * DAY))))
    .orderBy(asc(roundRollups.bucket));

  const lines = rows.map((r) => {
    const uptime = r.rounds ? ((1 - r.downRounds / r.rounds) * 100).toFixed(3) : "";
    return [r.bucket.toISOString(), r.rounds, r.downRounds, r.degradedRounds, uptime].join(",");
  });
  return ["hour_utc,checks,down,degraded,uptime_percent", ...lines, ""].join("\r\n");
}
