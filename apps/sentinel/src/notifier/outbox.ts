import { MAX_DELIVERY_ATTEMPTS, retryDelayMs, type ChannelConfig, type NotificationPayload } from "@kagewatch/core";
import { decrypt } from "@kagewatch/core/crypto";
import { notificationChannels, notificationDeliveries } from "@kagewatch/db";
import { and, asc, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { DatabaseContext } from "../context";
import { addEvent } from "../evaluator/incidents";
import { PermanentDeliveryError, type Sender } from "./send";

const BATCH = 20;
const LOCK_MS = 60_000;

type Delivery = typeof notificationDeliveries.$inferSelect;

/**
 * Takes due deliveries. The lock expires, so work held by a notifier that died
 * is picked up again.
 */
async function claim(ctx: DatabaseContext, now: Date): Promise<Delivery[]> {
  return ctx.db.transaction(async (tx) => {
    const due = await tx
      .select({ id: notificationDeliveries.id })
      .from(notificationDeliveries)
      .where(
        and(
          eq(notificationDeliveries.status, "pending"),
          lte(notificationDeliveries.nextAttemptAt, now),
          or(isNull(notificationDeliveries.lockedUntil), lt(notificationDeliveries.lockedUntil, now)),
        ),
      )
      .orderBy(asc(notificationDeliveries.nextAttemptAt))
      .limit(BATCH)
      .for("update", { skipLocked: true });
    if (due.length === 0) return [];

    return tx
      .update(notificationDeliveries)
      .set({
        attempts: sql`${notificationDeliveries.attempts} + 1`,
        lockedUntil: new Date(now.getTime() + LOCK_MS),
      })
      .where(
        inArray(
          notificationDeliveries.id,
          due.map((d) => d.id),
        ),
      )
      .returning();
  });
}

async function deliver(ctx: DatabaseContext, delivery: Delivery, send: Sender, now: Date): Promise<void> {
  const [channel] = await ctx.db
    .select()
    .from(notificationChannels)
    .where(eq(notificationChannels.id, delivery.channelId));
  if (!channel) return;

  // Only the attempt that still holds the delivery may record its outcome.
  const mine = and(
    eq(notificationDeliveries.id, delivery.id),
    eq(notificationDeliveries.status, "pending"),
    eq(notificationDeliveries.attempts, delivery.attempts),
  );

  try {
    const config = JSON.parse(decrypt(channel.configEncrypted, ctx.config.encryptionKey)) as ChannelConfig;
    await send(config, delivery.payload as unknown as NotificationPayload, delivery.id);

    await ctx.db.transaction(async (tx) => {
      const updated = await tx
        .update(notificationDeliveries)
        .set({ status: "sent", sentAt: now, lockedUntil: null, lastError: null })
        .where(mine)
        .returning({ id: notificationDeliveries.id });
      if (updated.length && delivery.incidentId) {
        await addEvent(tx, delivery.incidentId, "notification_sent", `sent:${delivery.id}`, now, {
          channel: channel.name,
          type: channel.type,
          event: delivery.event,
          attempts: delivery.attempts,
        });
      }
    });
  } catch (error) {
    const reason = (error as Error).message.slice(0, 300);
    const exhausted = error instanceof PermanentDeliveryError || delivery.attempts >= MAX_DELIVERY_ATTEMPTS;
    ctx.log.warn({ delivery: delivery.id, attempt: delivery.attempts, reason }, "notification delivery failed");

    await ctx.db.transaction(async (tx) => {
      const updated = await tx
        .update(notificationDeliveries)
        .set({
          status: exhausted ? "failed" : "pending",
          lastError: reason,
          lockedUntil: null,
          nextAttemptAt: new Date(now.getTime() + retryDelayMs(delivery.attempts)),
        })
        .where(mine)
        .returning({ id: notificationDeliveries.id });
      if (exhausted && updated.length && delivery.incidentId) {
        await addEvent(tx, delivery.incidentId, "notification_failed", `failed:${delivery.id}`, now, {
          channel: channel.name,
          type: channel.type,
          event: delivery.event,
          attempts: delivery.attempts,
          error: reason,
        });
      }
    });
  }
}

export async function deliverDueNotifications(ctx: DatabaseContext, send: Sender, now = new Date()): Promise<number> {
  const claimed = await claim(ctx, now);
  await Promise.all(claimed.map((delivery) => deliver(ctx, delivery, send, now)));
  return claimed.length;
}
