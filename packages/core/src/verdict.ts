export type RegionReport = {
  region: string;
  ok: boolean;
  latencyMs: number | null;
};

export type Verdict = "up" | "degraded" | "down" | "inconclusive";

export type VerdictCause =
  | "all_regions_passed"
  | "slow_response"
  | "partial_failure"
  | "quorum_failed"
  | "not_enough_reports";

export type RoundVerdict = {
  verdict: Verdict;
  cause: VerdictCause;
  failures: number;
  reports: number;
  expected: number;
};

/** Reports needed before a round says anything about the target at all. */
export function reportQuorum(expectedRegions: number): number {
  return Math.floor(expectedRegions / 2) + 1;
}

/**
 * Failing reports needed to call a round "down". A majority of those who
 * answered, and never fewer than two when the monitor has more than one region.
 */
export function failureQuorum(expectedRegions: number, reports: number): number {
  if (expectedRegions <= 1) return 1;
  return Math.max(2, Math.floor(reports / 2) + 1);
}

export function decideRound(
  reports: readonly RegionReport[],
  expectedRegions: number,
  degradedAfterMs: number | null = null,
): RoundVerdict {
  const failures = reports.filter((r) => !r.ok).length;
  const base = { failures, reports: reports.length, expected: expectedRegions };

  if (reports.length === 0 || reports.length < reportQuorum(expectedRegions)) {
    return { ...base, verdict: "inconclusive", cause: "not_enough_reports" };
  }
  if (failures >= failureQuorum(expectedRegions, reports.length)) {
    return { ...base, verdict: "down", cause: "quorum_failed" };
  }
  if (failures > 0) {
    return { ...base, verdict: "degraded", cause: "partial_failure" };
  }
  if (degradedAfterMs !== null) {
    const slow = reports.filter((r) => r.latencyMs !== null && r.latencyMs > degradedAfterMs).length;
    if (slow * 2 > reports.length) {
      return { ...base, verdict: "degraded", cause: "slow_response" };
    }
  }
  return { ...base, verdict: "up", cause: "all_regions_passed" };
}
