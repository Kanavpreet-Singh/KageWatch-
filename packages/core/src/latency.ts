/**
 * Latency histograms for hourly rollups. Percentiles cannot be averaged, but
 * bucket counts can be added, so any time range can still report a p95.
 */

export const LATENCY_BOUNDS_MS = [25, 50, 100, 150, 200, 300, 400, 600, 800, 1200, 1600, 2400, 3200, 5000, 10_000, 30_000] as const;

export const HISTOGRAM_SIZE = LATENCY_BOUNDS_MS.length + 1;

export function latencyBucket(latencyMs: number): number {
  const index = LATENCY_BOUNDS_MS.findIndex((bound) => latencyMs <= bound);
  return index === -1 ? LATENCY_BOUNDS_MS.length : index;
}

export function mergeHistograms(histograms: readonly (readonly number[])[]): number[] {
  const total = new Array<number>(HISTOGRAM_SIZE).fill(0);
  for (const histogram of histograms) {
    for (let i = 0; i < HISTOGRAM_SIZE; i++) total[i]! += histogram[i] ?? 0;
  }
  return total;
}

/** Estimates a percentile by interpolating inside the bucket that holds it. */
export function percentile(histogram: readonly number[], p: number): number | null {
  const count = histogram.reduce((sum, n) => sum + n, 0);
  if (count === 0) return null;

  const rank = Math.max(1, Math.ceil((p / 100) * count));
  let seen = 0;
  for (let i = 0; i < histogram.length; i++) {
    const inBucket = histogram[i] ?? 0;
    if (seen + inBucket >= rank) {
      const lower = i === 0 ? 0 : LATENCY_BOUNDS_MS[i - 1]!;
      const upper = LATENCY_BOUNDS_MS[i] ?? lower;
      return Math.round(lower + ((rank - seen) / inBucket) * (upper - lower));
    }
    seen += inBucket;
  }
  return null;
}
