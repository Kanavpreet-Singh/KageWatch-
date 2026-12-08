import { decrypt, encrypt } from "@kagewatch/core/crypto";
import { monitors, type Database } from "@kagewatch/db";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { ServiceError, assertCanWrite, enforceRateLimit, isUuid, notFound, type Actor } from "./actor";
import { record } from "./activity";
import { MAX_MONITORS_PER_WORKSPACE } from "./monitors";

export const HEARTBEAT_PERIODS = [60, 300, 600, 900, 1800, 3600, 21_600, 43_200, 86_400, 604_800] as const;

const heartbeatSchema = z.object({
  name: z.string().trim().min(1, "Name the job").max(80),
  periodSeconds: z.number().int().min(60, "At least a minute").max(604_800, "A week at most"),
  graceSeconds: z.number().int().min(30, "At least 30 seconds").max(86_400, "A day at most"),
});

export type HeartbeatInput = z.infer<typeof heartbeatSchema>;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function parse(input: unknown): HeartbeatInput {
  const parsed = heartbeatSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) fields[issue.path.join(".")] ??= issue.message;
  throw new ServiceError(parsed.error.issues[0]!.message, "invalid", fields);
}

const owned = (actor: Actor, id: string) => {
  if (!isUuid(id)) notFound("Monitor");
  return and(eq(monitors.id, id), eq(monitors.organizationId, actor.organizationId), eq(monitors.kind, "heartbeat"));
};

export async function createHeartbeat(actor: Actor, input: unknown): Promise<{ id: string }> {
  assertCanWrite(actor);
  const data = parse(input);
  await enforceRateLimit(actor, "monitor.create", 20, 3600);
  const count = await actor.db.$count(monitors, eq(monitors.organizationId, actor.organizationId));
  if (count >= MAX_MONITORS_PER_WORKSPACE) {
    throw new ServiceError(`A workspace can hold ${MAX_MONITORS_PER_WORKSPACE} monitors`, "conflict");
  }

  const token = randomBytes(24).toString("base64url");
  const [row] = await actor.db
    .insert(monitors)
    .values({
      organizationId: actor.organizationId,
      kind: "heartbeat",
      name: data.name,
      url: "",
      regions: [],
      intervalSeconds: data.periodSeconds,
      graceSeconds: data.graceSeconds,
      expectSince: new Date(),
      // Looked up by hash; the encrypted copy lets members see the URL again.
      pingTokenHash: hashToken(token),
      pingTokenEncrypted: encrypt(token, actor.encryptionKey),
    })
    .returning({ id: monitors.id });
  await record(actor, "added the heartbeat", data.name);
  return row!;
}

export async function updateHeartbeat(actor: Actor, id: string, input: unknown): Promise<void> {
  assertCanWrite(actor);
  const data = parse(input);
  const updated = await actor.db
    .update(monitors)
    .set({
      name: data.name,
      intervalSeconds: data.periodSeconds,
      graceSeconds: data.graceSeconds,
      // A new timetable is measured from now, not against the old one.
      expectSince: new Date(),
      version: sql`${monitors.version} + 1`,
      updatedAt: new Date(),
    })
    .where(owned(actor, id))
    .returning({ id: monitors.id });
  if (updated.length === 0) notFound("Monitor");
  await record(actor, "edited the heartbeat", data.name);
}

/** The secret address a job calls. Hidden from viewers, since calling it fakes health. */
export async function pingToken(actor: Actor, id: string): Promise<string | null> {
  const [row] = await actor.db.select({ token: monitors.pingTokenEncrypted }).from(monitors).where(owned(actor, id));
  if (!row) notFound("Monitor");
  return actor.role === "viewer" || !row.token ? null : decrypt(row.token, actor.encryptionKey);
}

/** Records a ping. Returns false for a token that belongs to nothing. */
export async function recordPing(db: Database, token: string, now = new Date()): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return false;
  const mine = eq(monitors.pingTokenHash, hashToken(token));
  const [found] = await db.select({ id: monitors.id }).from(monitors).where(mine);
  if (!found) return false;

  // A job stuck in a loop must not turn into a stream of writes.
  await db
    .update(monitors)
    .set({ lastPingAt: now, lastSuccessAt: now, lastCheckedAt: now })
    .where(and(mine, or(isNull(monitors.lastPingAt), lt(monitors.lastPingAt, new Date(now.getTime() - 5000)))));
  return true;
}
