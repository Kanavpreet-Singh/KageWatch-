import { describe, expect, it } from "vitest";
import { applyRound, type MonitorState, type Verdict, type VerdictCause } from "../src";

const thresholds = { failureThreshold: 2, recoveryThreshold: 2 };
const fresh: MonitorState = {
  status: "up",
  consecutiveFailures: 0,
  consecutiveSuccesses: 5,
  hasOpenIncident: false,
};

const causes: Record<Verdict, VerdictCause> = {
  up: "all_regions_passed",
  down: "quorum_failed",
  degraded: "partial_failure",
  inconclusive: "not_enough_reports",
};

function run(verdicts: Verdict[], start = fresh) {
  const actions: string[] = [];
  let state = start;
  for (const verdict of verdicts) {
    const next = applyRound(state, { verdict, cause: causes[verdict] }, thresholds);
    state = next.state;
    if (next.incident) actions.push(next.incident);
  }
  return { state, actions };
}

describe("applyRound", () => {
  it("asks for a quick confirmation after the first failure", () => {
    const next = applyRound(fresh, { verdict: "down", cause: "quorum_failed" }, thresholds);
    expect(next).toMatchObject({ incident: null, confirmSoon: true, state: { status: "degraded" } });
  });

  it("opens exactly one incident for a continuing outage", () => {
    const { actions, state } = run(["down", "down", "down", "down"]);
    expect(actions).toEqual(["open"]);
    expect(state.status).toBe("down");
  });

  it("resolves only after recovery is confirmed", () => {
    expect(run(["down", "down", "up"]).actions).toEqual(["open"]);
    expect(run(["down", "down", "up", "up"]).actions).toEqual(["open", "resolve"]);
  });

  it("restarts the recovery count when the target flaps", () => {
    const { actions } = run(["down", "down", "up", "down", "up"]);
    expect(actions).toEqual(["open"]);
  });

  it("records a later failure as a new incident", () => {
    const { actions } = run(["down", "down", "up", "up", "down", "down"]);
    expect(actions).toEqual(["open", "resolve", "open"]);
  });

  it("ignores inconclusive rounds", () => {
    const { actions } = run(["down", "inconclusive", "down"]);
    expect(actions).toEqual(["open"]);
  });

  it("lets slow responses count towards recovery", () => {
    const down = run(["down", "down"]).state;
    const slow = { verdict: "degraded", cause: "slow_response" } as const;
    const first = applyRound(down, slow, thresholds);
    const second = applyRound(first.state, slow, thresholds);
    expect(second).toMatchObject({ incident: "resolve", state: { status: "degraded" } });
  });
});
