import { certificateWarningLevel, daysUntil, type NotificationPayload } from "@kagewatch/core";
import { monitors, notificationDeliveries, type Transaction } from "@kagewatch/db";
import { eq } from "drizzle-orm";
import { channelsFor } from "./incidents";

type Monitor = typeof monitors.$inferSelect;

/**
 * Records the certificate seen by this round and warns as expiry approaches.
 * The caller holds the monitor's row lock, which is what makes each warning
 * level fire only once.
 */
export async function noteCertificate(
  tx: Transaction,
  monitor: Monitor,
  results: { details: Record<string, unknown> | null }[],
  now: Date,
): Promise<void> {
  const seen = results.flatMap((r) => {
    const value = r.details?.certificateExpiresAt;
    return typeof value === "string" ? [Date.parse(value)] : [];
  });
  if (seen.length === 0) return;

  // Regions behind different edges can present different certificates: warn about the soonest.
  const expiresAt = new Date(Math.min(...seen));
  const changed = monitor.certificateExpiresAt?.getTime() !== expiresAt.getTime();
  const daysLeft = daysUntil(expiresAt, now);
  const level = certificateWarningLevel(daysLeft);
  // A renewed certificate starts over.
  const warned = level === null ? null : monitor.certificateWarnedDays;
  const due = level !== null && (warned === null || level < warned);

  if (!changed && !due) return;
  await tx
    .update(monitors)
    .set({ certificateExpiresAt: expiresAt, certificateWarnedDays: due ? level : warned })
    .where(eq(monitors.id, monitor.id));
  if (!due) return;

  const payload: NotificationPayload = {
    event: "certificate",
    monitor: { id: monitor.id, name: monitor.name, url: monitor.url },
    incident: null,
    certificate: { expiresAt: expiresAt.toISOString(), daysLeft },
  };
  for (const channel of await channelsFor(tx, monitor)) {
    if (!channel.notifyOnDown) continue;
    await tx
      .insert(notificationDeliveries)
      .values({ channelId: channel.id, event: "certificate", payload, nextAttemptAt: now });
  }
}
