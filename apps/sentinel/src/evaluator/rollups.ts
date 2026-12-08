import { HISTOGRAM_SIZE, latencyBucket, type Verdict } from "@kagewatch/core";
import { regionRollups, roundRollups, type Transaction } from "@kagewatch/db";
import { sql } from "drizzle-orm";

export function hourBucket(date: Date): Date {
  const bucket = new Date(date);
  bucket.setUTCMinutes(0, 0, 0);
  return bucket;
}

/** Called once per round, inside the transaction that finalizes it. */
export async function addToRollups(
  tx: Transaction,
  monitorId: string,
  scheduledFor: Date,
  verdict: Verdict,
  results: { region: string; ok: boolean; latencyMs: number | null }[],
  { countsTowardUptime = true }: { countsTowardUptime?: boolean } = {},
): Promise<void> {
  const bucket = hourBucket(scheduledFor);

  if (verdict !== "inconclusive" && countsTowardUptime) {
    await tx
      .insert(roundRollups)
      .values({
        monitorId,
        bucket,
        rounds: 1,
        downRounds: verdict === "down" ? 1 : 0,
        degradedRounds: verdict === "degraded" ? 1 : 0,
      })
      .onConflictDoUpdate({
        target: [roundRollups.monitorId, roundRollups.bucket],
        set: {
          rounds: sql`${roundRollups.rounds} + excluded.rounds`,
          downRounds: sql`${roundRollups.downRounds} + excluded.down_rounds`,
          degradedRounds: sql`${roundRollups.degradedRounds} + excluded.degraded_rounds`,
        },
      });
  }

  for (const result of results) {
    const histogram = new Array<number>(HISTOGRAM_SIZE).fill(0);
    const latency = result.ok ? result.latencyMs : null;
    if (latency !== null) histogram[latencyBucket(latency)] = 1;

    await tx
      .insert(regionRollups)
      .values({
        monitorId,
        region: result.region,
        bucket,
        checks: 1,
        failures: result.ok ? 0 : 1,
        latencySum: latency ?? 0,
        latencyCount: latency === null ? 0 : 1,
        histogram,
      })
      .onConflictDoUpdate({
        target: [regionRollups.monitorId, regionRollups.region, regionRollups.bucket],
        set: {
          checks: sql`${regionRollups.checks} + excluded.checks`,
          failures: sql`${regionRollups.failures} + excluded.failures`,
          latencySum: sql`${regionRollups.latencySum} + excluded.latency_sum`,
          latencyCount: sql`${regionRollups.latencyCount} + excluded.latency_count`,
          histogram: sql`(select array_agg(a + b order by i) from unnest(${regionRollups.histogram}, excluded.histogram) with ordinality as t(a, b, i))`,
        },
      });
  }
}
