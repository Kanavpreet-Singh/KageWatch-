/** Uptime objectives a monitor can be held to, as percentages. */
export const OBJECTIVE_TARGETS = [99, 99.5, 99.9, 99.95, 99.99] as const;

export const OBJECTIVE_WINDOW_DAYS = 30;

export type ErrorBudget = {
  /** Downtime the objective permits over the whole window. */
  budgetMs: number;
  /** Estimated from failed checks, each standing for one interval. */
  spentMs: number;
  /** 1 is untouched, 0 is used up, negative is overspent. */
  remaining: number;
};

export function errorBudget(input: { target: number; downRounds: number; intervalSeconds: number }): ErrorBudget {
  const budgetMs = Math.round(OBJECTIVE_WINDOW_DAYS * 86_400_000 * (1 - input.target / 100));
  const spentMs = input.downRounds * input.intervalSeconds * 1000;
  return { budgetMs, spentMs, remaining: 1 - spentMs / budgetMs };
}
