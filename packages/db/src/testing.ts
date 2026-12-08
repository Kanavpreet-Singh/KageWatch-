import { randomUUID } from "node:crypto";
import pg from "pg";
import { migrateDatabase } from "./migrate";

const DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://kagewatch:kagewatch@localhost:54329/kagewatch";

async function admin(statement: string) {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

/** A fresh, migrated database for one test file. */
export async function createTestDatabase() {
  const name = `kw_test_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  await admin(`create database ${name}`);
  const url = new URL(DATABASE_URL);
  url.pathname = `/${name}`;
  await migrateDatabase(url.href);
  return { url: url.href, drop: () => admin(`drop database ${name} with (force)`) };
}
