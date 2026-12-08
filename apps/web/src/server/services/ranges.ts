const HOUR = 3600;
const DAY = 24 * HOUR;

/**
 * Short ranges read raw results; long ones read hourly rollups, so a 90 day
 * chart costs a few thousand rows instead of hundreds of thousands.
 */
export const RANGES = {
  "1h": { label: "1 hour", seconds: HOUR, bucketSeconds: 60, source: "raw" },
  "24h": { label: "24 hours", seconds: DAY, bucketSeconds: 15 * 60, source: "raw" },
  "7d": { label: "7 days", seconds: 7 * DAY, bucketSeconds: 6 * HOUR, source: "rollup" },
  "30d": { label: "30 days", seconds: 30 * DAY, bucketSeconds: DAY, source: "rollup" },
  "90d": { label: "90 days", seconds: 90 * DAY, bucketSeconds: DAY, source: "rollup" },
} as const;

export type RangeKey = keyof typeof RANGES;

export const RANGE_KEYS = Object.keys(RANGES) as RangeKey[];

export function parseRange(value: unknown, fallback: RangeKey = "24h"): RangeKey {
  return typeof value === "string" && value in RANGES ? (value as RangeKey) : fallback;
}

/** Bucket start times covering the range, oldest first. */
export function bucketsFor(range: RangeKey, now = Date.now()): number[] {
  const { seconds, bucketSeconds } = RANGES[range];
  const size = bucketSeconds * 1000;
  const last = Math.floor(now / size) * size;
  const count = Math.round(seconds / bucketSeconds);
  return Array.from({ length: count }, (_, i) => last - (count - 1 - i) * size);
}
