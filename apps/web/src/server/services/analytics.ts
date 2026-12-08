import { mergeHistograms, percentile } from "@kagewatch/core";
import { checkResults, checkRounds, incidents, monitors, regionRollups, roundRollups } from "@kagewatch/db";
import { and, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Actor } from "./actor";
import { RANGES, bucketsFor, type RangeKey } from "./ranges";

export type Availability = { bucket: number; rounds: number; downRounds: number; degradedRounds: number };

export type LatencyPoint = { bucket: number; byRegion: Record<string, number> };

export type RegionStats = {
  region: string;
  checks: number;
  failures: number;
  average: number | null;
  p50: number | null;
  p95: number | null;
};

const bucketExpression = (column: unknown, seconds: number) =>
  sql<number>`(floor(extract(epoch from ${column}) / ${sql.raw(String(seconds))}) * ${sql.raw(String(seconds))})::float8`;

async function ownedIds(actor: Actor, monitorIds?: string[]): Promise<string[]> {
  const rows = await actor.db
    .select({ id: monitors.id })
    .from(monitors)
    .where(
      and(
        eq(monitors.organizationId, actor.organizationId),
        monitorIds ? inArray(monitors.id, monitorIds) : undefined,
      ),
    );
  return rows.map((r) => r.id);
}

function fill(range: RangeKey, rows: Availability[]): Availability[] {
  const byBucket = new Map(rows.map((r) => [r.bucket, r]));
  return bucketsFor(range).map(
    (bucket) => byBucket.get(bucket) ?? { bucket, rounds: 0, downRounds: 0, degradedRounds: 0 },
  );
}

/** Round counts per monitor per bucket. Inconclusive rounds are not counted. */
export async function availability(
  actor: Actor,
  range: RangeKey,
  monitorIds?: string[],
): Promise<Map<string, Availability[]>> {
  const ids = await ownedIds(actor, monitorIds);
  const result = new Map<string, Availability[]>();
  if (ids.length === 0) return result;

  const { bucketSeconds, source } = RANGES[range];
  const since = new Date(bucketsFor(range)[0]!);

  const rows =
    source === "raw"
      ? await actor.db
          .select({
            monitorId: checkRounds.monitorId,
            bucket: bucketExpression(checkRounds.scheduledFor, bucketSeconds),
            rounds: sql<number>`count(*)::int`,
            downRounds: sql<number>`count(*) filter (where ${checkRounds.verdict} = 'down')::int`,
            degradedRounds: sql<number>`count(*) filter (where ${checkRounds.verdict} = 'degraded')::int`,
          })
          .from(checkRounds)
          .where(
            and(
              inArray(checkRounds.monitorId, ids),
              gte(checkRounds.scheduledFor, since),
              isNotNull(checkRounds.finalizedAt),
              eq(checkRounds.maintenance, false),
              sql`${checkRounds.verdict} <> 'inconclusive'`,
            ),
          )
          .groupBy(checkRounds.monitorId, sql`2`)
      : await actor.db
          .select({
            monitorId: roundRollups.monitorId,
            bucket: bucketExpression(roundRollups.bucket, bucketSeconds),
            rounds: sql<number>`sum(${roundRollups.rounds})::int`,
            downRounds: sql<number>`sum(${roundRollups.downRounds})::int`,
            degradedRounds: sql<number>`sum(${roundRollups.degradedRounds})::int`,
          })
          .from(roundRollups)
          .where(and(inArray(roundRollups.monitorId, ids), gte(roundRollups.bucket, since)))
          .groupBy(roundRollups.monitorId, sql`2`);

  for (const id of ids) {
    result.set(
      id,
      fill(
        range,
        rows
          .filter((r) => r.monitorId === id)
          .map(({ monitorId: _id, bucket, ...counts }) => ({ bucket: bucket * 1000, ...counts })),
      ),
    );
  }
  return result;
}

export function uptimeRatio(slots: Availability[]): number | null {
  const rounds = slots.reduce((n, s) => n + s.rounds, 0);
  if (rounds === 0) return null;
  return 1 - slots.reduce((n, s) => n + s.downRounds, 0) / rounds;
}

/** Response times of successful checks, per region, plus summary statistics. */
export async function latency(
  actor: Actor,
  range: RangeKey,
  monitorIds?: string[],
): Promise<{ points: LatencyPoint[]; regions: RegionStats[] }> {
  const ids = await ownedIds(actor, monitorIds);
  const { bucketSeconds, source } = RANGES[range];
  const since = new Date(bucketsFor(range)[0]!);
  if (ids.length === 0) return { points: [], regions: [] };

  let series: { region: string; bucket: number; average: number | null }[];
  let regions: RegionStats[];

  if (source === "raw") {
    const where = and(inArray(checkResults.monitorId, ids), gte(checkResults.checkedAt, since));
    series = await actor.db
      .select({
        region: checkResults.region,
        bucket: bucketExpression(checkResults.checkedAt, bucketSeconds),
        average: sql<number | null>`round(avg(${checkResults.latencyMs}) filter (where ${checkResults.ok}))::int`,
      })
      .from(checkResults)
      .where(where)
      .groupBy(checkResults.region, sql`2`);

    const quantile = (q: number) =>
      sql<number | null>`round(percentile_cont(${sql.raw(String(q))}) within group (order by ${checkResults.latencyMs}) filter (where ${checkResults.ok}))::int`;
    regions = await actor.db
      .select({
        region: checkResults.region,
        checks: sql<number>`count(*)::int`,
        failures: sql<number>`count(*) filter (where not ${checkResults.ok})::int`,
        average: sql<number | null>`round(avg(${checkResults.latencyMs}) filter (where ${checkResults.ok}))::int`,
        p50: quantile(0.5),
        p95: quantile(0.95),
      })
      .from(checkResults)
      .where(where)
      .groupBy(checkResults.region);
  } else {
    const where = and(inArray(regionRollups.monitorId, ids), gte(regionRollups.bucket, since));
    series = await actor.db
      .select({
        region: regionRollups.region,
        bucket: bucketExpression(regionRollups.bucket, bucketSeconds),
        average: sql<number | null>`(sum(${regionRollups.latencySum}) / nullif(sum(${regionRollups.latencyCount}), 0))::int`,
      })
      .from(regionRollups)
      .where(where)
      .groupBy(regionRollups.region, sql`2`);

    const rows = await actor.db.select().from(regionRollups).where(where);
    regions = [...Map.groupBy(rows, (r) => r.region)].map(([region, group]) => {
      const histogram = mergeHistograms(group.map((g) => g.histogram));
      const count = group.reduce((n, g) => n + g.latencyCount, 0);
      return {
        region,
        checks: group.reduce((n, g) => n + g.checks, 0),
        failures: group.reduce((n, g) => n + g.failures, 0),
        average: count ? Math.round(group.reduce((n, g) => n + g.latencySum, 0) / count) : null,
        p50: percentile(histogram, 50),
        p95: percentile(histogram, 95),
      };
    });
  }

  const points: LatencyPoint[] = bucketsFor(range).map((bucket) => ({ bucket, byRegion: {} }));
  const index = new Map(points.map((p) => [p.bucket, p]));
  for (const row of series) {
    const point = index.get(row.bucket * 1000);
    if (point && row.average !== null) point.byRegion[row.region] = row.average;
  }

  return { points, regions: regions.sort((a, b) => a.region.localeCompare(b.region)) };
}

export type IncidentStats = {
  total: number;
  active: number;
  downtimeMs: number;
  meanResolutionMs: number | null;
  longestMs: number | null;
  perBucket: { bucket: number; count: number }[];
};

export async function incidentStats(actor: Actor, range: RangeKey, monitorId?: string): Promise<IncidentStats> {
  const buckets = bucketsFor(range);
  const since = buckets[0]!;
  const now = Date.now();
  const rows = await actor.db
    .select({ startedAt: incidents.startedAt, resolvedAt: incidents.resolvedAt })
    .from(incidents)
    .where(
      and(
        eq(incidents.organizationId, actor.organizationId),
        monitorId ? eq(incidents.monitorId, monitorId) : undefined,
        or(isNull(incidents.resolvedAt), gte(incidents.resolvedAt, new Date(since))),
      ),
    );

  const resolved = rows.filter((r) => r.resolvedAt);
  const lengths = resolved.map((r) => r.resolvedAt!.getTime() - r.startedAt.getTime());
  const size = RANGES[range].bucketSeconds * 1000;

  return {
    total: rows.length,
    active: rows.length - resolved.length,
    // Only the part of each outage that falls inside the range.
    downtimeMs: rows.reduce(
      (n, r) => n + (r.resolvedAt?.getTime() ?? now) - Math.max(since, r.startedAt.getTime()),
      0,
    ),
    meanResolutionMs: lengths.length ? Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length) : null,
    longestMs: rows.length
      ? Math.max(...rows.map((r) => (r.resolvedAt?.getTime() ?? now) - r.startedAt.getTime()))
      : null,
    perBucket: buckets.map((bucket) => ({
      bucket,
      count: rows.filter((r) => r.startedAt.getTime() >= bucket && r.startedAt.getTime() < bucket + size).length,
    })),
  };
}
