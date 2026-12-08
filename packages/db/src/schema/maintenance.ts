import { check, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { and, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { createdAt, timestamptz } from "./columns";
import { organizations } from "./tenancy";

/** Planned work. Checks continue, but failures raise nothing and do not count against uptime. */
export const maintenanceWindows = pgTable(
  "maintenance_windows",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title: text().notNull(),
    startsAt: timestamptz().notNull(),
    endsAt: timestamptz().notNull(),
    /** Null means every monitor in the workspace. */
    monitorIds: uuid().array(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.organizationId, t.endsAt),
    check("maintenance_windows_order_check", sql`${t.endsAt} >= ${t.startsAt}`),
  ],
);

/** Windows covering a monitor at a moment. */
export function covering(organizationId: string, monitorId: string, at: Date) {
  return and(
    eq(maintenanceWindows.organizationId, organizationId),
    lte(maintenanceWindows.startsAt, at),
    gt(maintenanceWindows.endsAt, at),
    or(isNull(maintenanceWindows.monitorIds), sql`${monitorId} = any(${maintenanceWindows.monitorIds})`),
  );
}
