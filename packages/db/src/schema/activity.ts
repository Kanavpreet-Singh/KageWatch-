import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt } from "./columns";
import { organizations } from "./tenancy";

/** Who changed what. Names are copied in, so entries outlive what they describe. */
export const activity = pgTable(
  "activity",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    actorName: text().notNull(),
    /** A verb phrase that reads after the name, e.g. "paused the monitor". */
    action: text().notNull(),
    /** Display names only: never URLs, headers or secrets. */
    subject: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.organizationId, t.createdAt)],
);
