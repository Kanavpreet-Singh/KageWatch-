import { rateLimit, type Database } from "@kagewatch/db";
import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";

/** Who is acting, and in which workspace. Every service call is scoped by it. */
export type Actor = {
  db: Database;
  organizationId: string;
  userId: string;
  role: "owner" | "editor" | "viewer";
  encryptionKey: string;
  allowPrivateHosts: ReadonlySet<string>;
};

/** An expected failure whose message is safe to show to the user. */
export class ServiceError extends Error {
  constructor(
    message: string,
    readonly code: "forbidden" | "not_found" | "conflict" | "invalid" | "rate_limited" = "invalid",
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export function assertCanWrite(actor: Actor): void {
  if (actor.role === "viewer") {
    throw new ServiceError("This workspace is read only for you", "forbidden");
  }
}

export function assertOwner(actor: Actor): void {
  if (actor.role !== "owner") throw new ServiceError("Only a workspace owner can do that", "forbidden");
}

export function notFound(what: string): never {
  // The same answer whether it is missing or belongs to another workspace.
  throw new ServiceError(`${what} not found`, "not_found");
}

/** Fixed-window limit kept in PostgreSQL, shared by every web instance. */
export async function enforceRateLimit(actor: Actor, action: string, max: number, windowSeconds: number) {
  const key = `app:${action}:${actor.userId}`;
  const now = Date.now();
  const windowStart = now - windowSeconds * 1000;
  const [row] = await actor.db
    .insert(rateLimit)
    .values({ id: randomUUID(), key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${rateLimit.lastRequest} < ${windowStart} then 1 else ${rateLimit.count} + 1 end`,
        lastRequest: sql`case when ${rateLimit.lastRequest} < ${windowStart} then ${now}::bigint else ${rateLimit.lastRequest} end`,
      },
    })
    .returning({ count: rateLimit.count });
  if (row!.count > max) throw new ServiceError("Too many requests. Wait a moment and try again.", "rate_limited");
}

export const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
