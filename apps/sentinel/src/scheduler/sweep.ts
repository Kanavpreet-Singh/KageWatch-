import { activity, checkRounds, monitors, rateLimit, regionRollups, roundRollups, session, verification, workers } from "@kagewatch/db";
import { and, eq, isNull, lt } from "drizzle-orm";
import { probeQueueName, type DatabaseContext } from "../context";
import { finalizeRound } from "../evaluator/finalize";
import { dispatchRounds, probeJobId } from "./dispatch";

const REDISPATCH_AFTER_MS = 5000;
const RAW_RETENTION_DAYS = 7;
const ROLLUP_RETENTION_DAYS = 90;
const DAY = 86_400_000;

/** Repairs what a crash may have left behind. */
export async function sweep(ctx: DatabaseContext, now = new Date()): Promise<{ redispatched: number; expired: number }> {
  // Committed but never enqueued: a scheduler died between the two steps.
  const lost = await ctx.db
    .select({ monitor: monitors, round: checkRounds })
    .from(checkRounds)
    .innerJoin(monitors, eq(monitors.id, checkRounds.monitorId))
    .where(
      and(
        isNull(checkRounds.finalizedAt),
        isNull(checkRounds.dispatchedAt),
        lt(checkRounds.scheduledFor, new Date(now.getTime() - REDISPATCH_AFTER_MS)),
      ),
    )
    .limit(100);
  await dispatchRounds(
    ctx,
    lost.filter((l) => l.round.deadlineAt > now),
  );

  // Past the deadline: decide with whatever arrived.
  const expired = await ctx.db
    .select({ id: checkRounds.id, regions: checkRounds.expectedRegions })
    .from(checkRounds)
    .where(and(isNull(checkRounds.finalizedAt), lt(checkRounds.deadlineAt, now)))
    .limit(200);

  for (const round of expired) {
    await finalizeRound(ctx, round.id, now);
    // Drop jobs nobody took, so a region without scouts cannot grow a queue.
    for (const region of round.regions) {
      await ctx
        .queue(probeQueueName(region))
        .remove(probeJobId(round.id, region))
        .catch(() => {});
    }
  }

  return { redispatched: lost.length, expired: expired.length };
}

export async function applyRetention(ctx: DatabaseContext, now = new Date()): Promise<void> {
  const raw = new Date(now.getTime() - RAW_RETENTION_DAYS * DAY);
  const rolled = new Date(now.getTime() - ROLLUP_RETENTION_DAYS * DAY);
  // Results are removed with their rounds.
  await ctx.db.delete(checkRounds).where(lt(checkRounds.scheduledFor, raw));
  await ctx.db.delete(roundRollups).where(lt(roundRollups.bucket, rolled));
  await ctx.db.delete(regionRollups).where(lt(regionRollups.bucket, rolled));
  await ctx.db.delete(workers).where(lt(workers.lastHeartbeatAt, new Date(now.getTime() - DAY)));
  // The auth library only removes an expired session when someone presents it.
  await ctx.db.delete(session).where(lt(session.expiresAt, now));
  await ctx.db.delete(verification).where(lt(verification.expiresAt, now));
  await ctx.db.delete(activity).where(lt(activity.createdAt, rolled));
  await ctx.db.delete(rateLimit).where(lt(rateLimit.lastRequest, now.getTime() - DAY));
}
