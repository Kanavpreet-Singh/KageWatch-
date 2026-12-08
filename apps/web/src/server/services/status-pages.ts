import {
  incidentEvents,
  incidents,
  maintenanceWindows,
  monitors,
  roundRollups,
  statusPageComponents,
  statusPages,
  type Database,
} from "@kagewatch/db";
import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { ServiceError, assertCanWrite, isUuid, notFound, type Actor } from "./actor";
import { record } from "./activity";

export const PUBLIC_HISTORY_DAYS = 90;

const pageSchema = z.object({
  title: z.string().trim().min(1, "Give the page a title").max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, "Use 3 to 40 letters, numbers and hyphens"),
  description: z.string().trim().max(300).nullable(),
  published: z.boolean(),
  components: z
    .array(z.object({ monitorId: z.uuid(), displayName: z.string().trim().min(1, "Name every component").max(80) }))
    .max(30)
    .refine((list) => new Set(list.map((c) => c.monitorId)).size === list.length, "Add each monitor only once"),
});

export type StatusPageInput = z.infer<typeof pageSchema>;

export async function listStatusPages(actor: Actor) {
  return actor.db
    .select({
      id: statusPages.id,
      slug: statusPages.slug,
      title: statusPages.title,
      published: statusPages.published,
      components: sql<number>`(select count(*)::int from ${statusPageComponents} where ${statusPageComponents.statusPageId} = ${statusPages.id})`,
    })
    .from(statusPages)
    .where(eq(statusPages.organizationId, actor.organizationId))
    .orderBy(asc(statusPages.createdAt));
}

const owned = (actor: Actor, id: string) => {
  if (!isUuid(id)) notFound("Status page");
  return and(eq(statusPages.id, id), eq(statusPages.organizationId, actor.organizationId));
};

export async function getStatusPage(actor: Actor, id: string) {
  const [page] = await actor.db.select().from(statusPages).where(owned(actor, id));
  if (!page) notFound("Status page");
  const components = await actor.db
    .select({ monitorId: statusPageComponents.monitorId, displayName: statusPageComponents.displayName })
    .from(statusPageComponents)
    .where(eq(statusPageComponents.statusPageId, page.id))
    .orderBy(asc(statusPageComponents.position));
  return { ...page, components };
}

export async function saveStatusPage(actor: Actor, id: string | null, input: unknown): Promise<{ id: string }> {
  assertCanWrite(actor);
  const parsed = pageSchema.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[issue.path.join(".")] ??= issue.message;
    throw new ServiceError(parsed.error.issues[0]!.message, "invalid", fields);
  }
  const { components, ...page } = parsed.data;

  const ids = components.map((c) => c.monitorId);
  if (ids.length) {
    const found = await actor.db.$count(
      monitors,
      and(eq(monitors.organizationId, actor.organizationId), inArray(monitors.id, ids)),
    );
    if (found !== new Set(ids).size) notFound("Monitor");
  }

  const taken = await actor.db.select({ id: statusPages.id }).from(statusPages).where(eq(statusPages.slug, page.slug));
  if (taken.some((t) => t.id !== id)) {
    throw new ServiceError("That address is already taken", "conflict", { slug: "That address is already taken" });
  }

  const saved = await actor.db.transaction(async (tx) => {
    let pageId: string;
    if (id) {
      const [updated] = await tx.update(statusPages).set(page).where(owned(actor, id)).returning();
      if (!updated) notFound("Status page");
      pageId = updated.id;
      await tx.delete(statusPageComponents).where(eq(statusPageComponents.statusPageId, pageId));
    } else {
      const [created] = await tx
        .insert(statusPages)
        .values({ ...page, organizationId: actor.organizationId })
        .returning();
      pageId = created!.id;
    }
    if (components.length) {
      await tx
        .insert(statusPageComponents)
        .values(components.map((c, position) => ({ ...c, position, statusPageId: pageId })));
    }
    return { id: pageId };
  });
  await record(actor, id ? "edited the status page" : "created the status page", page.title);
  return saved;
}

export async function deleteStatusPage(actor: Actor, id: string) {
  assertCanWrite(actor);
  const deleted = await actor.db.delete(statusPages).where(owned(actor, id)).returning();
  if (deleted.length === 0) notFound("Status page");
  await record(actor, "deleted the status page", deleted[0]!.title);
}

/**
 * Everything a public visitor may see. Columns are listed one by one: URLs,
 * headers, internal names and failure details must never reach this response.
 */
export async function getPublicStatus(db: Database, slug: string) {
  const [page] = await db
    .select({
      id: statusPages.id,
      organizationId: statusPages.organizationId,
      title: statusPages.title,
      description: statusPages.description,
    })
    .from(statusPages)
    .where(and(eq(statusPages.slug, slug), eq(statusPages.published, true)));
  if (!page) return null;

  const components = await db
    .select({
      monitorId: statusPageComponents.monitorId,
      name: statusPageComponents.displayName,
      status: monitors.status,
      paused: monitors.paused,
    })
    .from(statusPageComponents)
    .innerJoin(monitors, eq(monitors.id, statusPageComponents.monitorId))
    .where(eq(statusPageComponents.statusPageId, page.id))
    .orderBy(asc(statusPageComponents.position));

  const ids = components.map((c) => c.monitorId);
  const dayMs = 86_400_000;
  const firstDay = Math.floor(Date.now() / dayMs) * dayMs - (PUBLIC_HISTORY_DAYS - 1) * dayMs;

  const history = ids.length
    ? await db
        .select({
          monitorId: roundRollups.monitorId,
          day: sql<number>`(floor(extract(epoch from ${roundRollups.bucket}) / 86400) * 86400)::float8`,
          rounds: sql<number>`sum(${roundRollups.rounds})::int`,
          downRounds: sql<number>`sum(${roundRollups.downRounds})::int`,
          degradedRounds: sql<number>`sum(${roundRollups.degradedRounds})::int`,
        })
        .from(roundRollups)
        .where(and(inArray(roundRollups.monitorId, ids), gte(roundRollups.bucket, new Date(firstDay))))
        .groupBy(roundRollups.monitorId, sql`2`)
    : [];

  const outages = ids.length
    ? await db
        .select({ id: incidents.id, monitorId: incidents.monitorId, startedAt: incidents.startedAt, resolvedAt: incidents.resolvedAt })
        .from(incidents)
        .where(
          and(
            inArray(incidents.monitorId, ids),
            or(isNull(incidents.resolvedAt), gte(incidents.resolvedAt, new Date(Date.now() - 14 * dayMs))),
          ),
        )
        .orderBy(desc(incidents.startedAt))
        .limit(50)
    : [];

  // Work in progress or starting within a week, if it touches anything listed here.
  const now = new Date();
  const windows = (
    await db
      .select()
      .from(maintenanceWindows)
      .where(
        and(
          eq(maintenanceWindows.organizationId, page.organizationId),
          gt(maintenanceWindows.endsAt, now),
          lte(maintenanceWindows.startsAt, new Date(now.getTime() + 7 * dayMs)),
        ),
      )
      .orderBy(asc(maintenanceWindows.startsAt))
  )
    .map((window) => ({
      ...window,
      affected: components.filter((c) => !window.monitorIds || window.monitorIds.includes(c.monitorId)),
    }))
    .filter((window) => window.affected.length > 0);

  // Only entries written for the public. Authors are not named.
  const updates = outages.length
    ? await db
        .select({ incidentId: incidentEvents.incidentId, at: incidentEvents.at, data: incidentEvents.data })
        .from(incidentEvents)
        .where(
          and(
            inArray(
              incidentEvents.incidentId,
              outages.map((o) => o.id),
            ),
            eq(incidentEvents.type, "update"),
          ),
        )
        .orderBy(desc(incidentEvents.at))
    : [];

  return {
    title: page.title,
    description: page.description,
    components: components.map((component, key) => ({
      key,
      name: component.name,
      status: component.paused
        ? ("paused" as const)
        : windows.some((w) => w.startsAt <= now && w.affected.includes(component))
          ? ("maintenance" as const)
          : component.status,
      days: Array.from({ length: PUBLIC_HISTORY_DAYS }, (_, i) => {
        const day = firstDay + i * dayMs;
        const found = history.find((h) => h.monitorId === component.monitorId && h.day * 1000 === day);
        return {
          day,
          rounds: found?.rounds ?? 0,
          downRounds: found?.downRounds ?? 0,
          degradedRounds: found?.degradedRounds ?? 0,
        };
      }),
    })),
    maintenance: windows.map((w) => ({
      title: w.title,
      startsAt: w.startsAt,
      endsAt: w.endsAt,
      components: w.affected.map((c) => c.name),
    })),
    incidents: outages.map((o) => ({
      id: o.id,
      component: components.find((c) => c.monitorId === o.monitorId)!.name,
      startedAt: o.startedAt,
      resolvedAt: o.resolvedAt,
      updates: updates
        .filter((u) => u.incidentId === o.id)
        .map((u) => ({ at: u.at, message: String(u.data.message) })),
    })),
  };
}
