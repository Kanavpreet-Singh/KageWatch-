/** Days before expiry at which a warning is sent, once each. */
export const CERTIFICATE_WARNING_DAYS = [14, 7, 1] as const;

const DAY = 86_400_000;

export const daysUntil = (expiresAt: Date, now: Date) => Math.floor((expiresAt.getTime() - now.getTime()) / DAY);

/** The tightest warning level a certificate has reached, or null while it is still healthy. */
export function certificateWarningLevel(daysLeft: number): number | null {
  return [...CERTIFICATE_WARNING_DAYS].reverse().find((level) => daysLeft <= level) ?? null;
}
