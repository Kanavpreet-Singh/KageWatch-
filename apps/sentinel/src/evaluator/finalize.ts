import { applyRound, confirmationSlot, decideRound, type ProbeResult } from "@kagewatch/core";
import {
  checkResults,
  checkRounds,
  covering,
  incidentEvents,
  maintenanceWindows,
  monitors,
  type Transaction,
} from "@kagewatch/db";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { DatabaseContext } from "../context";
import { noteCertificate } from "./certificates";
import { addEvent, findOpenIncident, openIncident, resolveIncident, type Evidence } from "./incidents";
import { addToRollups } from "./rollups";

type Monitor = typeof monitors.$inferSelect;
type Round = typeof checkRounds.$inferSelect;

/**
 * Every change to a monitor's state happens while holding its row lock, so
 * results arriving at the same moment are applied one after another.
 */
async function lockMonitor(tx: Transaction, monitorId: string): Promise<Monitor | null> {
  const [monitor] = await tx.select().from(monitors).where(eq(monitors.id, monitorId)).for("update");
  return monitor ?? null;
}

async function openRound(tx: Transaction, roundId: string): Promise<Round | null> {
  const [round] = await tx
    .select()
    .from(checkRounds)
    .where(and(eq(checkRounds.id, roundId), isNull(checkRounds.finalizedAt)));
  return round ?? null;
}

export async function recordResult(ctx: DatabaseContext, result: ProbeResult, now = new Date()): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const monitor = await lockMonitor(tx, result.monitorId);
    if (!monitor) return; // Deleted while the check was in flight.

    const [round] = await tx
      .select()
      .from(checkRounds)
      .where(and(eq(checkRounds.id, result.roundId), eq(checkRounds.monitorId, monitor.id)));
    if (!round || !round.expectedRegions.includes(result.region)) return;

    const inserted = await tx
      .insert(checkResults)
      .values({
        roundId: round.id,
        monitorId: monitor.id,
        region: result.region,
        workerId: result.workerId,
        checkedAt: new Date(result.checkedAt),
        ok: result.ok,
        statusCode: result.statusCode,
        latencyMs: result.latencyMs,
        failureKind: result.failureKind,
        failureReason: result.failureReason,
        details: result.details,
      })
      .onConflictDoNothing()
      .returning({ id: checkResults.id });

    if (inserted.length === 0 || round.finalizedAt) return;

    const reported = await tx.$count(checkResults, eq(checkResults.roundId, round.id));
    if (reported >= round.expectedRegions.length) await finalize(tx, monitor, round, now);
  });
}

/** Used by the sweep when a round's deadline passes. */
export async function finalizeRound(ctx: DatabaseContext, roundId: string, now = new Date()): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const found = await openRound(tx, roundId);
    if (!found) return;
    const monitor = await lockMonitor(tx, found.monitorId);
    // Re-read under the lock: a result may have completed the round meanwhile.
    const round = await openRound(tx, roundId);
    if (monitor && round) await finalize(tx, monitor, round, now);
  });
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

async function finalize(tx: Transaction, monitor: Monitor, round: Round, now: Date): Promise<void> {
  const results = await tx.select().from(checkResults).where(eq(checkResults.roundId, round.id));
  const decision = decideRound(results, round.expectedRegions.length, monitor.degradedAfterMs);

  const planned =
    (await tx.$count(maintenanceWindows, covering(monitor.organizationId, monitor.id, round.scheduledFor))) > 0;

  const claimed = await tx
    .update(checkRounds)
    .set({
      finalizedAt: now,
      verdict: decision.verdict,
      cause: decision.cause,
      failures: decision.failures,
      reports: decision.reports,
      maintenance: planned,
    })
    .where(and(eq(checkRounds.id, round.id), isNull(checkRounds.finalizedAt)))
    .returning({ id: checkRounds.id });
  if (claimed.length === 0) return;

  await addToRollups(tx, monitor.id, round.scheduledFor, decision.verdict, results, { countsTowardUptime: !planned });

  // A round older than one already applied is history, not news.
  const stale = monitor.lastAppliedRoundAt !== null && round.scheduledFor <= monitor.lastAppliedRoundAt;
  if (stale || monitor.paused || decision.verdict === "inconclusive") return;

  await noteCertificate(tx, monitor, results, now);

  const incident = await findOpenIncident(tx, monitor.id);
  const latency = median(results.flatMap((r) => (r.ok && r.latencyMs !== null ? [r.latencyMs] : [])));

  // Planned work raises nothing. Streaks restart, so a failure that outlives the
  // window has to be confirmed again. An incident already open is left to run.
  if (planned && !incident) {
    await tx
      .update(monitors)
      .set({
        status: decision.verdict,
        consecutiveFailures: 0,
        consecutiveSuccesses: 0,
        failingSince: null,
        lastAppliedRoundAt: round.scheduledFor,
        lastCheckedAt: now,
        lastSuccessAt: decision.verdict === "down" ? monitor.lastSuccessAt : now,
        lastLatencyMs: latency,
      })
      .where(eq(monitors.id, monitor.id));
    return;
  }

  const transition = applyRound(
    {
      status: monitor.status,
      consecutiveFailures: monitor.consecutiveFailures,
      consecutiveSuccesses: monitor.consecutiveSuccesses,
      hasOpenIncident: incident !== null,
    },
    decision,
    monitor,
  );

  const failingSince =
    decision.verdict === "down" ? (monitor.consecutiveFailures > 0 ? monitor.failingSince : round.scheduledFor) : null;
  const evidence: Evidence[] = results.map((r) => ({
    region: r.region,
    ok: r.ok,
    statusCode: r.statusCode,
    failureKind: r.failureKind,
    failureReason: r.failureReason,
  }));

  if (transition.incident === "open") {
    await openIncident(tx, monitor, {
      roundId: round.id,
      startedAt: failingSince ?? round.scheduledFor,
      now,
      evidence,
    });
  } else if (transition.incident === "resolve" && incident) {
    await resolveIncident(tx, monitor, incident, { roundId: round.id, now, evidence });
  } else if (incident) {
    await noteProgress(tx, incident.id, round.id, now, evidence, transition.state.consecutiveSuccesses);
  }

  const succeeded = decision.verdict !== "down";
  await tx
    .update(monitors)
    .set({
      status: transition.state.status,
      consecutiveFailures: transition.state.consecutiveFailures,
      consecutiveSuccesses: transition.state.consecutiveSuccesses,
      failingSince,
      lastAppliedRoundAt: round.scheduledFor,
      lastCheckedAt: now,
      lastSuccessAt: succeeded ? now : monitor.lastSuccessAt,
      lastLatencyMs: latency,
      ...(transition.confirmSoon && {
        // Never later than the check already planned.
        nextCheckAt: new Date(
          Math.min(monitor.nextCheckAt.getTime(), confirmationSlot(now, monitor.intervalSeconds).getTime()),
        ),
      }),
    })
    .where(eq(monitors.id, monitor.id));
}

/** Timeline entries while an incident is open, written only when something changes. */
async function noteProgress(
  tx: Transaction,
  incidentId: string,
  roundId: string,
  now: Date,
  evidence: Evidence[],
  successes: number,
): Promise<void> {
  if (successes === 1) {
    await addEvent(tx, incidentId, "recovering", `recovering:${roundId}`, now, { regions: evidence });
    return;
  }
  if (successes > 1) return;

  const [last] = await tx
    .select({ data: incidentEvents.data })
    .from(incidentEvents)
    .where(eq(incidentEvents.incidentId, incidentId))
    .orderBy(desc(incidentEvents.id))
    .limit(1);
  const signature = (list: unknown) =>
    ((list as Evidence[] | undefined) ?? [])
      .map((e) => `${e.region}:${e.ok ? "ok" : e.failureKind}`)
      .sort()
      .join();
  if (last?.data.regions && signature(last.data.regions) !== signature(evidence)) {
    await addEvent(tx, incidentId, "regions_changed", `regions:${roundId}`, now, { regions: evidence });
  }
}
