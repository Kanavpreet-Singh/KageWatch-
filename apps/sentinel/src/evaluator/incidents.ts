import type { NotificationPayload } from "@kagewatch/core";
import {
  incidentEvents,
  incidents,
  monitors,
  notificationChannels,
  notificationDeliveries,
  type IncidentEventType,
  type Transaction,
} from "@kagewatch/db";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";

type Monitor = typeof monitors.$inferSelect;
type Incident = typeof incidents.$inferSelect;

export type Evidence = {
  region: string;
  ok: boolean;
  statusCode: number | null;
  failureKind: string | null;
  failureReason: string | null;
};

export function summarizeFailure(evidence: Evidence[]): { kind: string; summary: string } {
  const failed = evidence.filter((e) => !e.ok);
  const counts = new Map<string, number>();
  for (const e of failed) counts.set(e.failureKind ?? "internal", (counts.get(e.failureKind ?? "internal") ?? 0) + 1);
  const kind = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "internal";
  const reason = failed.find((e) => (e.failureKind ?? "internal") === kind)?.failureReason ?? "Check failed";
  return { kind, summary: `${reason} (${failed.length} of ${evidence.length} regions failed)` };
}

export function addEvent(
  tx: Transaction,
  incidentId: string,
  type: IncidentEventType,
  dedupeKey: string,
  at: Date,
  data: Record<string, unknown>,
) {
  return tx.insert(incidentEvents).values({ incidentId, type, dedupeKey, at, data }).onConflictDoNothing();
}

export async function findOpenIncident(tx: Transaction, monitorId: string): Promise<Incident | null> {
  const [incident] = await tx
    .select()
    .from(incidents)
    .where(and(eq(incidents.monitorId, monitorId), isNull(incidents.resolvedAt)));
  return incident ?? null;
}

export function channelsFor(tx: Transaction, monitor: Monitor) {
  return tx
    .select()
    .from(notificationChannels)
    .where(
      and(
        eq(notificationChannels.organizationId, monitor.organizationId),
        eq(notificationChannels.enabled, true),
        or(isNull(notificationChannels.monitorIds), sql`${monitor.id} = any(${notificationChannels.monitorIds})`),
      ),
    );
}

function payload(event: "down" | "recovery", monitor: Monitor, incident: Incident): NotificationPayload {
  return {
    event,
    monitor: { id: monitor.id, name: monitor.name, url: monitor.url },
    incident: {
      id: incident.id,
      startedAt: incident.startedAt.toISOString(),
      resolvedAt: incident.resolvedAt?.toISOString() ?? null,
      summary: incident.causeSummary,
    },
  };
}

export async function openIncident(
  tx: Transaction,
  monitor: Monitor,
  input: { roundId: string; startedAt: Date; now: Date; evidence: Evidence[]; cause?: { kind: string; summary: string } },
): Promise<Incident | null> {
  const cause = input.cause ?? summarizeFailure(input.evidence);
  const missed = cause.kind === "heartbeat" ? { heartbeat: true } : {};
  const [incident] = await tx
    .insert(incidents)
    .values({
      organizationId: monitor.organizationId,
      monitorId: monitor.id,
      startedAt: input.startedAt,
      confirmedAt: input.now,
      causeKind: cause.kind,
      causeSummary: cause.summary,
      openingRoundId: input.roundId,
    })
    // The partial unique index guarantees one open incident per monitor.
    .onConflictDoNothing()
    .returning();
  if (!incident) return null;

  await addEvent(tx, incident.id, "suspected", "suspected", input.startedAt, missed);
  await addEvent(tx, incident.id, "opened", "opened", input.now, { regions: input.evidence, ...missed });

  for (const channel of await channelsFor(tx, monitor)) {
    if (!channel.notifyOnDown) continue;
    await tx
      .insert(notificationDeliveries)
      .values({
        channelId: channel.id,
        incidentId: incident.id,
        event: "down",
        payload: payload("down", monitor, incident),
        nextAttemptAt: new Date(input.now.getTime() + channel.delaySeconds * 1000),
      })
      .onConflictDoNothing();
  }
  return incident;
}

export async function resolveIncident(
  tx: Transaction,
  monitor: Monitor,
  incident: Incident,
  input: { roundId: string; now: Date; evidence: Evidence[] },
): Promise<void> {
  const [resolved] = await tx
    .update(incidents)
    .set({ resolvedAt: input.now, resolvingRoundId: input.roundId })
    .where(and(eq(incidents.id, incident.id), isNull(incidents.resolvedAt)))
    .returning();
  if (!resolved) return;

  await addEvent(tx, incident.id, "resolved", "resolved", input.now, { regions: input.evidence });

  // An alert still waiting when the outage ends is no longer worth sending.
  await tx
    .update(notificationDeliveries)
    .set({ status: "cancelled", lockedUntil: null })
    .where(
      and(
        eq(notificationDeliveries.incidentId, incident.id),
        eq(notificationDeliveries.event, "down"),
        eq(notificationDeliveries.status, "pending"),
      ),
    );

  for (const channel of await channelsFor(tx, monitor)) {
    if (!channel.notifyOnRecovery) continue;
    if (channel.notifyOnDown) {
      const [down] = await tx
        .select({ status: notificationDeliveries.status })
        .from(notificationDeliveries)
        .where(
          and(
            eq(notificationDeliveries.incidentId, incident.id),
            eq(notificationDeliveries.channelId, channel.id),
            eq(notificationDeliveries.event, "down"),
          ),
        )
        .orderBy(desc(notificationDeliveries.createdAt))
        .limit(1);
      // Do not announce a recovery to someone who never heard of the outage.
      if (down?.status !== "sent") continue;
    }
    await tx
      .insert(notificationDeliveries)
      .values({
        channelId: channel.id,
        incidentId: incident.id,
        event: "recovery",
        payload: payload("recovery", monitor, resolved),
        nextAttemptAt: input.now,
      })
      .onConflictDoNothing();
  }
}
