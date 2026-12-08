import { channelConfigSchema, type ChannelConfig, type NotificationPayload } from "@kagewatch/core";
import { decrypt, encrypt } from "@kagewatch/core/crypto";
import { monitors, notificationChannels, notificationDeliveries } from "@kagewatch/db";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { ServiceError, assertCanWrite, enforceRateLimit, isUuid, notFound, type Actor } from "./actor";
import { record } from "./activity";

export const MAX_CHANNELS = 10;

const preferences = z.object({
  name: z.string().trim().min(1, "Name the channel").max(60),
  enabled: z.boolean(),
  notifyOnDown: z.boolean(),
  notifyOnRecovery: z.boolean(),
  delaySeconds: z.number().int().min(0).max(3600),
  monitorIds: z.array(z.uuid()).max(100).nullable(),
});

export type ChannelPreferences = z.infer<typeof preferences>;

/** Enough to recognise a destination, never enough to use it. */
function describe(config: ChannelConfig): string {
  if (config.type === "email") return config.to;
  const url = new URL(config.url);
  return `${url.host}${url.pathname.length > 1 ? "/…" : ""}`;
}

export async function listChannels(actor: Actor) {
  const rows = await actor.db
    .select()
    .from(notificationChannels)
    .where(eq(notificationChannels.organizationId, actor.organizationId))
    .orderBy(asc(notificationChannels.createdAt));
  return rows.map(({ configEncrypted, organizationId: _org, ...row }) => ({
    ...row,
    destination:
      actor.role === "viewer"
        ? "Hidden for viewers"
        : describe(JSON.parse(decrypt(configEncrypted, actor.encryptionKey)) as ChannelConfig),
  }));
}

export type ChannelView = Awaited<ReturnType<typeof listChannels>>[number];

export function listDeliveries(actor: Actor, limit = 30) {
  return actor.db
    .select({
      id: notificationDeliveries.id,
      event: notificationDeliveries.event,
      status: notificationDeliveries.status,
      attempts: notificationDeliveries.attempts,
      lastError: notificationDeliveries.lastError,
      createdAt: notificationDeliveries.createdAt,
      incidentId: notificationDeliveries.incidentId,
      channelName: notificationChannels.name,
      channelType: notificationChannels.type,
    })
    .from(notificationDeliveries)
    .innerJoin(notificationChannels, eq(notificationChannels.id, notificationDeliveries.channelId))
    .where(eq(notificationChannels.organizationId, actor.organizationId))
    .orderBy(desc(notificationDeliveries.createdAt))
    .limit(limit);
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) fields[issue.path.join(".")] ??= issue.message;
  throw new ServiceError(parsed.error.issues[0]!.message, "invalid", fields);
}

async function ownMonitorIds(actor: Actor, ids: string[] | null) {
  if (!ids || ids.length === 0) return null;
  const found = await actor.db
    .select({ id: monitors.id })
    .from(monitors)
    .where(and(eq(monitors.organizationId, actor.organizationId), inArray(monitors.id, ids)));
  if (found.length !== ids.length) notFound("Monitor");
  return ids;
}

export async function createChannel(actor: Actor, input: { config: unknown; preferences: unknown }) {
  assertCanWrite(actor);
  const config = parse(channelConfigSchema(actor.allowPrivateHosts), input.config) as ChannelConfig;
  const prefs = parse(preferences, input.preferences);
  await enforceRateLimit(actor, "channel.create", 20, 3600);

  const count = await actor.db.$count(notificationChannels, eq(notificationChannels.organizationId, actor.organizationId));
  if (count >= MAX_CHANNELS) throw new ServiceError(`A workspace can hold ${MAX_CHANNELS} channels`, "conflict");

  await actor.db.insert(notificationChannels).values({
    ...prefs,
    monitorIds: await ownMonitorIds(actor, prefs.monitorIds),
    organizationId: actor.organizationId,
    type: config.type,
    configEncrypted: encrypt(JSON.stringify(config), actor.encryptionKey),
  });
  await record(actor, `added a ${config.type} notification channel`);
}

const owned = (actor: Actor, id: string) => {
  if (!isUuid(id)) notFound("Channel");
  return and(eq(notificationChannels.id, id), eq(notificationChannels.organizationId, actor.organizationId));
};

export async function updateChannel(actor: Actor, id: string, input: unknown) {
  assertCanWrite(actor);
  const prefs = parse(preferences, input);
  const updated = await actor.db
    .update(notificationChannels)
    .set({ ...prefs, monitorIds: await ownMonitorIds(actor, prefs.monitorIds) })
    .where(owned(actor, id))
    .returning({ type: notificationChannels.type });
  if (updated.length === 0) notFound("Channel");
  await record(actor, `changed the alerts of a ${updated[0]!.type} notification channel`);
}

export async function deleteChannel(actor: Actor, id: string) {
  assertCanWrite(actor);
  const deleted = await actor.db.delete(notificationChannels).where(owned(actor, id)).returning();
  if (deleted.length === 0) notFound("Channel");
  await record(actor, `deleted a ${deleted[0]!.type} notification channel`);
}

/** Queues a real delivery, so the test exercises the same path as an alert. */
export async function sendTest(actor: Actor, id: string) {
  assertCanWrite(actor);
  const [channel] = await actor.db.select().from(notificationChannels).where(owned(actor, id));
  if (!channel) notFound("Channel");
  await enforceRateLimit(actor, "channel.test", 5, 300);

  const payload: NotificationPayload = {
    event: "test",
    monitor: { id: "test", name: "Test monitor", url: "https://example.com" },
    incident: null,
  };
  await actor.db.insert(notificationDeliveries).values({ channelId: channel.id, event: "test", payload });
}
