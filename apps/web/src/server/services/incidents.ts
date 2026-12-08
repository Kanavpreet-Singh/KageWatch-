import {
  checkResults,
  incidentEvents,
  incidents,
  monitors,
  notificationChannels,
  notificationDeliveries,
} from "@kagewatch/db";
import { and, asc, desc, eq, gt, gte, isNotNull, isNull, lte } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ServiceError, assertCanWrite, enforceRateLimit, isUuid, notFound, type Actor } from "./actor";
import { record, userName } from "./activity";

const columns = {
  id: incidents.id,
  monitorId: incidents.monitorId,
  monitorName: monitors.name,
  monitorUrl: monitors.url,
  startedAt: incidents.startedAt,
  confirmedAt: incidents.confirmedAt,
  resolvedAt: incidents.resolvedAt,
  causeKind: incidents.causeKind,
  causeSummary: incidents.causeSummary,
  acknowledgedAt: incidents.acknowledgedAt,
};

export type IncidentSummary = Awaited<ReturnType<typeof listIncidents>>[number];

export function listIncidents(
  actor: Actor,
  filter: { state?: "active" | "resolved"; monitorId?: string; limit?: number } = {},
) {
  return actor.db
    .select(columns)
    .from(incidents)
    .innerJoin(monitors, eq(monitors.id, incidents.monitorId))
    .where(
      and(
        eq(incidents.organizationId, actor.organizationId),
        filter.monitorId ? eq(incidents.monitorId, filter.monitorId) : undefined,
        filter.state === "active" ? isNull(incidents.resolvedAt) : undefined,
        filter.state === "resolved" ? isNotNull(incidents.resolvedAt) : undefined,
      ),
    )
    .orderBy(desc(incidents.startedAt))
    .limit(filter.limit ?? 100);
}

export async function activeIncidentCount(actor: Actor): Promise<number> {
  return actor.db.$count(
    incidents,
    and(eq(incidents.organizationId, actor.organizationId), isNull(incidents.resolvedAt)),
  );
}

export async function getIncident(actor: Actor, id: string) {
  if (!isUuid(id)) notFound("Incident");
  const [incident] = await actor.db
    .select(columns)
    .from(incidents)
    .innerJoin(monitors, eq(monitors.id, incidents.monitorId))
    .where(and(eq(incidents.id, id), eq(incidents.organizationId, actor.organizationId)));
  if (!incident) notFound("Incident");

  // The evidence: every check from just before the outage to just after it.
  const from = new Date(incident.startedAt.getTime() - 5 * 60_000);
  const to = new Date((incident.resolvedAt?.getTime() ?? Date.now()) + 2 * 60_000);

  const [events, results, deliveries] = await Promise.all([
    actor.db.select().from(incidentEvents).where(eq(incidentEvents.incidentId, id)).orderBy(asc(incidentEvents.at), asc(incidentEvents.id)),
    actor.db
      .select()
      .from(checkResults)
      .where(
        and(eq(checkResults.monitorId, incident.monitorId), gte(checkResults.checkedAt, from), lte(checkResults.checkedAt, to)),
      )
      .orderBy(desc(checkResults.checkedAt))
      .limit(300),
    actor.db
      .select({
        id: notificationDeliveries.id,
        event: notificationDeliveries.event,
        status: notificationDeliveries.status,
        attempts: notificationDeliveries.attempts,
        lastError: notificationDeliveries.lastError,
        sentAt: notificationDeliveries.sentAt,
        channelName: notificationChannels.name,
        channelType: notificationChannels.type,
      })
      .from(notificationDeliveries)
      .innerJoin(notificationChannels, eq(notificationChannels.id, notificationDeliveries.channelId))
      .where(eq(notificationDeliveries.incidentId, id))
      .orderBy(asc(notificationDeliveries.createdAt)),
  ]);

  return { incident, events, results: results.reverse(), deliveries };
}

const owned = (actor: Actor, id: string) => {
  if (!isUuid(id)) notFound("Incident");
  return and(eq(incidents.id, id), eq(incidents.organizationId, actor.organizationId));
};

async function monitorName(actor: Actor, incidentId: string): Promise<string | null> {
  const [row] = await actor.db
    .select({ name: monitors.name })
    .from(incidents)
    .innerJoin(monitors, eq(monitors.id, incidents.monitorId))
    .where(eq(incidents.id, incidentId));
  return row?.name ?? null;
}

/**
 * Says "someone is on it". Alerts still waiting out a channel's delay have not
 * escalated yet, so they are cancelled.
 */
export async function acknowledgeIncident(actor: Actor, id: string): Promise<void> {
  assertCanWrite(actor);
  const where = owned(actor, id);
  const by = await userName(actor.db, actor.userId);

  await actor.db.transaction(async (tx) => {
    const now = new Date();
    const [acknowledged] = await tx
      .update(incidents)
      .set({ acknowledgedAt: now, acknowledgedBy: actor.userId })
      .where(and(where, isNull(incidents.acknowledgedAt), isNull(incidents.resolvedAt)))
      .returning({ id: incidents.id });
    if (!acknowledged) {
      const [existing] = await tx.select().from(incidents).where(where);
      if (!existing) notFound("Incident");
      throw new ServiceError(
        existing.resolvedAt ? "This incident is already resolved" : "Someone has already acknowledged it",
        "conflict",
      );
    }

    await tx
      .update(notificationDeliveries)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(notificationDeliveries.incidentId, id),
          eq(notificationDeliveries.event, "down"),
          eq(notificationDeliveries.status, "pending"),
          eq(notificationDeliveries.attempts, 0),
          gt(notificationDeliveries.nextAttemptAt, now),
        ),
      );
    await tx.insert(incidentEvents).values({ incidentId: id, type: "acknowledged", at: now, dedupeKey: "acknowledged", data: { by } });
  });
  await record(actor, "acknowledged an incident on", await monitorName(actor, id));
}

const noteSchema = z.object({
  message: z.string().trim().min(1, "Write something first").max(1000, "Keep it under 1000 characters"),
  public: z.boolean(),
});

export async function addIncidentNote(actor: Actor, id: string, input: unknown): Promise<void> {
  assertCanWrite(actor);
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) throw new ServiceError(parsed.error.issues[0]!.message, "invalid");

  const [incident] = await actor.db.select({ id: incidents.id }).from(incidents).where(owned(actor, id));
  if (!incident) notFound("Incident");
  await enforceRateLimit(actor, "incident.note", 30, 600);

  await actor.db.insert(incidentEvents).values({
    incidentId: id,
    type: parsed.data.public ? "update" : "note",
    at: new Date(),
    dedupeKey: `note:${randomUUID()}`,
    data: { message: parsed.data.message, by: await userName(actor.db, actor.userId) },
  });
  await record(actor, parsed.data.public ? "published an update on" : "added a note on", await monitorName(actor, id));
}
