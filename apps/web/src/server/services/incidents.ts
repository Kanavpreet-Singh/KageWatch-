import { checkResults, incidentEvents, incidents, monitors, notificationChannels, notificationDeliveries } from "@kagewatch/db";
import { and, asc, desc, eq, gte, isNotNull, isNull, lte } from "drizzle-orm";
import { isUuid, notFound, type Actor } from "./actor";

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
