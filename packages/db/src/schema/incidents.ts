import { sql } from "drizzle-orm";
import { bigserial, index, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { createdAt, timestamptz } from "./columns";
import { monitors } from "./monitoring";
import { organizations } from "./tenancy";

export const incidents = pgTable(
  "incidents",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    monitorId: uuid()
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    /** When the first failing round ran, which is earlier than confirmation. */
    startedAt: timestamptz().notNull(),
    confirmedAt: timestamptz().notNull(),
    resolvedAt: timestamptz(),
    causeKind: text().notNull(),
    causeSummary: text().notNull(),
    openingRoundId: uuid().notNull(),
    resolvingRoundId: uuid(),
    /** Someone has taken ownership of the response. */
    acknowledgedAt: timestamptz(),
    acknowledgedBy: text().references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    // Two workers cannot open two incidents for one outage, whatever the code does.
    uniqueIndex("incidents_one_open_idx").on(t.monitorId).where(sql`${t.resolvedAt} is null`),
    index().on(t.organizationId, t.startedAt.desc()),
    index().on(t.monitorId, t.startedAt.desc()),
  ],
);

export type IncidentEventType =
  | "suspected"
  | "opened"
  | "regions_changed"
  | "recovering"
  | "resolved"
  | "acknowledged"
  /** Written by a team member. Notes stay internal; updates appear on status pages. */
  | "note"
  | "update"
  | "notification_sent"
  | "notification_failed";

export const incidentEvents = pgTable(
  "incident_events",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    incidentId: uuid()
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    type: text().$type<IncidentEventType>().notNull(),
    at: createdAt(),
    data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    /** Makes replays of the same cause harmless. */
    dedupeKey: text().notNull(),
  },
  (t) => [uniqueIndex().on(t.incidentId, t.dedupeKey), index().on(t.incidentId, t.at)],
);
