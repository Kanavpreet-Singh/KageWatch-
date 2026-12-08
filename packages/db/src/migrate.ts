import { fileURLToPath } from "node:url";
import { REGIONS } from "@kagewatch/core";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDatabase } from "./client";
import { regions } from "./schema";

const MIGRATIONS_FOLDER = fileURLToPath(new URL("../migrations", import.meta.url));

export async function migrateDatabase(connectionString: string): Promise<void> {
  const { db, close } = createDatabase(connectionString, { max: 1 });
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    await db
      .insert(regions)
      .values(REGIONS.map((r) => ({ ...r })))
      .onConflictDoUpdate({
        target: regions.id,
        set: { name: sql`excluded.name`, city: sql`excluded.city`, lat: sql`excluded.lat`, lon: sql`excluded.lon` },
      });
  } finally {
    await close();
  }
}
