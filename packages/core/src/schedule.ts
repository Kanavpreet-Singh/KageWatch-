/** Delay used to confirm a suspected failure or recovery. */
export const CONFIRMATION_DELAY_MS = 10_000;

/** Time a round may stay open beyond the request timeout before it is closed. */
export const ROUND_GRACE_MS = 15_000;

/**
 * The next slot after `now`, keeping the monitor's phase. Missed slots are
 * skipped rather than replayed, so an outage of ours never becomes a backlog.
 */
export function nextSlot(previousSlot: Date, intervalSeconds: number, now: Date): Date {
  const interval = intervalSeconds * 1000;
  const elapsed = now.getTime() - previousSlot.getTime();
  const steps = Math.max(1, Math.floor(elapsed / interval) + 1);
  return new Date(previousSlot.getTime() + steps * interval);
}

export function confirmationSlot(now: Date, intervalSeconds: number): Date {
  return new Date(now.getTime() + Math.min(CONFIRMATION_DELAY_MS, intervalSeconds * 1000));
}

export function roundDeadline(now: Date, timeoutMs: number): Date {
  return new Date(now.getTime() + timeoutMs + ROUND_GRACE_MS);
}
