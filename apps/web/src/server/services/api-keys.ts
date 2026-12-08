import { apiKeys, type Database } from "@kagewatch/db";
import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { ServiceError, assertOwner, enforceRateLimit, isUuid, notFound, type Actor } from "./actor";
import { record } from "./activity";

export const MAX_API_KEYS = 10;
const KEY_PATTERN = /^kw_[A-Za-z0-9_-]{32}$/;

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

const keySchema = z.object({
  name: z.string().trim().min(1, "Name the key").max(60),
  scope: z.enum(["read", "write"], "Choose what the key may do"),
});

export function listApiKeys(actor: Actor) {
  assertOwner(actor);
  return actor.db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      prefix: apiKeys.prefix,
      scope: apiKeys.scope,
      createdAt: apiKeys.createdAt,
      lastUsedAt: apiKeys.lastUsedAt,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.organizationId, actor.organizationId), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt));
}

export async function createApiKey(actor: Actor, input: unknown): Promise<{ key: string }> {
  assertOwner(actor);
  const parsed = keySchema.safeParse(input);
  if (!parsed.success) throw new ServiceError(parsed.error.issues[0]!.message, "invalid");
  await enforceRateLimit(actor, "apikey.create", 20, 3600);
  if ((await listApiKeys(actor)).length >= MAX_API_KEYS) {
    throw new ServiceError(`Revoke a key first (${MAX_API_KEYS} at most)`, "conflict");
  }

  const key = `kw_${randomBytes(24).toString("base64url")}`;
  await actor.db.insert(apiKeys).values({
    ...parsed.data,
    organizationId: actor.organizationId,
    keyHash: hashKey(key),
    // Enough to tell keys apart in a list, far too little to guess one.
    prefix: key.slice(0, 7),
  });
  await record(actor, "created the API key", parsed.data.name);
  return { key };
}

export async function revokeApiKey(actor: Actor, id: string): Promise<void> {
  assertOwner(actor);
  if (!isUuid(id)) notFound("Key");
  const revoked = await actor.db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.organizationId, actor.organizationId), isNull(apiKeys.revokedAt)))
    .returning({ name: apiKeys.name });
  if (revoked.length === 0) notFound("Key");
  await record(actor, "revoked the API key", revoked[0]!.name);
}

/** The actor a presented key stands for, or null if it is unknown or revoked. */
export async function authenticateApiKey(
  db: Database,
  key: string,
  config: Pick<Actor, "encryptionKey" | "allowPrivateHosts">,
): Promise<Actor | null> {
  if (!KEY_PATTERN.test(key)) return null;
  const [found] = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.keyHash, hashKey(key)), isNull(apiKeys.revokedAt)));
  if (!found) return null;

  // Recorded at most once a minute, so busy keys do not write on every request.
  const stale = new Date(Date.now() - 60_000);
  await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(apiKeys.id, found.id), or(isNull(apiKeys.lastUsedAt), lt(apiKeys.lastUsedAt, stale))));

  return {
    db,
    ...config,
    organizationId: found.organizationId,
    userId: `key:${found.id}`,
    // A key can never manage people or other keys.
    role: found.scope === "write" ? "editor" : "viewer",
  };
}
