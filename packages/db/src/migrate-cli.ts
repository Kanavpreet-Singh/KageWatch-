import { migrateDatabase } from "./migrate";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

await migrateDatabase(url);
console.log("Database is up to date.");
