import type { Verdict, VerdictCause } from "./verdict";

export type MonitorStatus = "pending" | "up" | "degraded" | "down";

export type MonitorState = {
  status: MonitorStatus;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  hasOpenIncident: boolean;
};

export type Thresholds = {
  failureThreshold: number;
  recoveryThreshold: number;
};

export type Transition = {
  state: MonitorState;
  incident: "open" | "resolve" | null;
  /** Bring the next check forward to confirm what was just observed. */
  confirmSoon: boolean;
};

export function applyRound(
  state: MonitorState,
  round: { verdict: Verdict; cause: VerdictCause },
  thresholds: Thresholds,
): Transition {
  if (round.verdict === "inconclusive") {
    return { state, incident: null, confirmSoon: false };
  }
  if (round.verdict === "down") return applyFailure(state, thresholds);

  // A slow answer is still an answer, so it counts towards recovery. A region
  // that is still failing does not.
  if (round.cause === "partial_failure") {
    return {
      state: {
        ...state,
        status: state.hasOpenIncident ? "down" : "degraded",
        consecutiveFailures: 0,
        consecutiveSuccesses: 0,
      },
      incident: null,
      confirmSoon: false,
    };
  }
  return applySuccess(state, round.verdict === "degraded" ? "degraded" : "up", thresholds);
}

function applyFailure(state: MonitorState, { failureThreshold }: Thresholds): Transition {
  const consecutiveFailures = state.consecutiveFailures + 1;
  const next = { ...state, consecutiveFailures, consecutiveSuccesses: 0 };

  if (state.hasOpenIncident) {
    return { state: { ...next, status: "down" }, incident: null, confirmSoon: false };
  }
  if (consecutiveFailures >= failureThreshold) {
    return {
      state: { ...next, status: "down", hasOpenIncident: true },
      incident: "open",
      confirmSoon: false,
    };
  }
  return { state: { ...next, status: "degraded" }, incident: null, confirmSoon: true };
}

function applySuccess(
  state: MonitorState,
  healthy: "up" | "degraded",
  { recoveryThreshold }: Thresholds,
): Transition {
  const consecutiveSuccesses = state.consecutiveSuccesses + 1;
  const next = { ...state, consecutiveSuccesses, consecutiveFailures: 0 };

  if (!state.hasOpenIncident) {
    return { state: { ...next, status: healthy }, incident: null, confirmSoon: false };
  }
  if (consecutiveSuccesses >= recoveryThreshold) {
    return {
      state: { ...next, status: healthy, hasOpenIncident: false },
      incident: "resolve",
      confirmSoon: false,
    };
  }
  return { state: { ...next, status: "down" }, incident: null, confirmSoon: true };
}
