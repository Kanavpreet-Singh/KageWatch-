import { covering, incidents, maintenanceWindows, monitors } from "@kagewatch/db";
import { and, eq, gt, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { DatabaseContext } from "../context";
import { openIncident, resolveIncident } from "../evaluator/incidents";

/**
 * Heartbeat monitors turn the usual arrangement around: the job calls us, and
 * silence is the failure. The web app only records pings; every state change
 * happens here, under the monitor's row lock.
 */

const heartbeat = and(eq(monitors.kind, "heartbeat"), eq(monitors.paused, false));

/** The latest moment by which the next ping had to arrive. */
const deadline = sql`greatest(${monitors.lastPingAt}, ${monitors.expectSince}) + make_interval(secs => ${monitors.intervalSeconds} + ${monitors.graceSeconds})`;

export async function checkHeartbeats(ctx: DatabaseContext, now = new Date()): Promise<{ missed: number; seen: number }> {
  const missed = await ctx.db.transaction(async (tx) => {
    const overdue = await tx
      .select()
      .from(monitors)
      .where(and(heartbeat, ne(monitors.status, "down"), sql`${deadline} < ${now}`))
      .limit(100)
      .for("update", { skipLocked: true });

    let raised = 0;
    for (const monitor of overdue) {
      const planned = await tx.$count(maintenanceWindows, covering(monitor.organizationId, monitor.id, now));
      if (planned > 0) continue;

      const from = Math.max(monitor.lastPingAt?.getTime() ?? 0, monitor.expectSince!.getTime());
      const due = new Date(from + (monitor.intervalSeconds + monitor.graceSeconds!) * 1000);
      await openIncident(tx, monitor, {
        roundId: randomUUID(),
        startedAt: due,
        now,
        evidence: [],
        cause: { kind: "heartbeat", summary: monitor.lastPingAt ? "The expected ping did not arrive" : "No ping has ever arrived" },
      });
      await tx.update(monitors).set({ status: "down" }).where(eq(monitors.id, monitor.id));
      raised++;
    }
    return raised;
  });

  const seen = await ctx.db.transaction(async (tx) => {
    // Pinged and not yet marked healthy: either the first ping, or a recovery.
    const answered = await tx
      .select()
      .from(monitors)
      .where(and(heartbeat, ne(monitors.status, "up"), isNotNull(monitors.lastPingAt), gt(monitors.lastPingAt, monitors.expectSince)))
      .limit(100)
      .for("update", { skipLocked: true });

    let healthy = 0;
    for (const monitor of answered) {
      const [open] = await tx
        .select()
        .from(incidents)
        .where(and(eq(incidents.monitorId, monitor.id), isNull(incidents.resolvedAt)));
      // A ping from before the outage began says nothing about recovery.
      if (open && monitor.lastPingAt! <= open.startedAt) continue;
      if (open) await resolveIncident(tx, monitor, open, { roundId: randomUUID(), now, evidence: [] });
      await tx.update(monitors).set({ status: "up" }).where(eq(monitors.id, monitor.id));
      healthy++;
    }
    return healthy;
  });

  return { missed, seen };
}
