import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, timestamptz } from "./columns";
import { incidents } from "./incidents";
import { organizations } from "./tenancy";

export const channelType = pgEnum("channel_type", ["email", "slack", "webhook"]);
export const deliveryStatus = pgEnum("delivery_status", ["pending", "sent", "failed", "cancelled"]);
export type DeliveryEvent = "down" | "recovery" | "test" | "certificate";

export const notificationChannels = pgTable(
  "notification_channels",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    type: channelType().notNull(),
    name: text().notNull(),
    /** AES-GCM ciphertext of the destination and any secret. */
    configEncrypted: text().notNull(),
    enabled: boolean().notNull().default(true),
    notifyOnDown: boolean().notNull().default(true),
    notifyOnRecovery: boolean().notNull().default(true),
    /** Stay quiet unless the outage lasts at least this long. */
    delaySeconds: integer().notNull().default(0),
    /** Null means every monitor in the workspace. */
    monitorIds: uuid().array(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.organizationId)],
);

/** The outbox: written in the same transaction as the incident change that caused it. */
export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid().primaryKey().defaultRandom(),
    channelId: uuid()
      .notNull()
      .references(() => notificationChannels.id, { onDelete: "cascade" }),
    incidentId: uuid().references(() => incidents.id, { onDelete: "cascade" }),
    event: text().$type<DeliveryEvent>().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    status: deliveryStatus().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamptz().notNull().defaultNow(),
    /** Set while a notifier holds the delivery; expires if it dies. */
    lockedUntil: timestamptz(),
    lastError: text(),
    sentAt: timestamptz(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("notification_deliveries_once_idx").on(t.incidentId, t.channelId, t.event),
    index("notification_deliveries_due_idx").on(t.nextAttemptAt).where(sql`${t.status} = 'pending'`),
    index().on(t.channelId, t.createdAt.desc()),
  ],
);
