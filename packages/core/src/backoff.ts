export const MAX_DELIVERY_ATTEMPTS = 6;

/** 5s, 20s, 80s, 5m 20s, 21m 20s, with up to 20% jitter to spread retries. */
export function retryDelayMs(attempt: number, random: () => number = Math.random): number {
  const base = 5000 * 4 ** Math.max(0, attempt - 1);
  return Math.round(base * (1 + random() * 0.2));
}
