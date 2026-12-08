import { nextSlot, roundDeadline, type HttpMethod, type ProbeJob } from "@kagewatch/core";
import { checkRounds, monitors } from "@kagewatch/db";
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { probeQueueName, type DatabaseContext } from "../context";

type Monitor = typeof monitors.$inferSelect;
type Round = typeof checkRounds.$inferSelect;

export type DueRound = { monitor: Monitor; round: Round };

const BATCH_SIZE = 200;

/**
 * Claims due monitors and records a round for each. `SKIP LOCKED` lets any
 * number of schedulers run side by side without coordinating.
 */
export async function claimDueRounds(ctx: DatabaseContext, now = new Date()): Promise<DueRound[]> {
  return ctx.db.transaction(async (tx) => {
    const due = await tx
      .select()
      .from(monitors)
      .where(
        and(
          eq(monitors.kind, "http"),
          eq(monitors.paused, false),
          lte(monitors.nextCheckAt, now),
          // A monitor whose last round is still open waits: no backlog builds up.
          sql`not exists (select 1 from ${checkRounds} where ${checkRounds.monitorId} = ${monitors.id} and ${checkRounds.finalizedAt} is null)`,
        ),
      )
      .orderBy(asc(monitors.nextCheckAt))
      .limit(BATCH_SIZE)
      .for("update", { skipLocked: true });

    const claimed: DueRound[] = [];
    for (const monitor of due) {
      const [round] = await tx
        .insert(checkRounds)
        .values({
          monitorId: monitor.id,
          scheduledFor: monitor.nextCheckAt,
          deadlineAt: roundDeadline(now, monitor.timeoutMs),
          expectedRegions: monitor.regions,
        })
        .onConflictDoNothing()
        .returning();

      await tx
        .update(monitors)
        .set({ nextCheckAt: nextSlot(monitor.nextCheckAt, monitor.intervalSeconds, now) })
        .where(eq(monitors.id, monitor.id));

      if (round) claimed.push({ monitor, round });
    }
    return claimed;
  });
}

export const probeJobId = (roundId: string, region: string) => `${roundId}.${region}`;

/** Runs after the claim commits. Job ids make repeating it harmless. */
export async function dispatchRounds(ctx: DatabaseContext, due: DueRound[]): Promise<void> {
  if (due.length === 0) return;

  for (const { monitor, round } of due) {
    for (const region of round.expectedRegions) {
      const job: ProbeJob = {
        roundId: round.id,
        monitorId: monitor.id,
        region,
        deadlineAt: round.deadlineAt.toISOString(),
        request: {
          url: monitor.url,
          method: monitor.method as HttpMethod,
          timeoutMs: monitor.timeoutMs,
          expectedStatus: monitor.expectedStatus,
          bodyContains: monitor.bodyContains,
          followRedirects: monitor.followRedirects,
          body: monitor.body,
          headersEncrypted: monitor.headersEncrypted,
        },
      };
      await ctx.queue(probeQueueName(region)).add("probe", job, {
        jobId: probeJobId(round.id, region),
        removeOnComplete: true,
        removeOnFail: true,
      });
    }
  }

  await ctx.db
    .update(checkRounds)
    .set({ dispatchedAt: new Date() })
    .where(
      inArray(
        checkRounds.id,
        due.map((d) => d.round.id),
      ),
    );
}

export async function scheduleDueChecks(ctx: DatabaseContext, now = new Date()): Promise<number> {
  const due = await claimDueRounds(ctx, now);
  await dispatchRounds(ctx, due);
  return due.length;
}
