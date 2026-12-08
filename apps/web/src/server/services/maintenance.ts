import { maintenanceWindows, monitors } from "@kagewatch/db";
import { and, asc, desc, eq, gt, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { ServiceError, assertCanWrite, enforceRateLimit, isUuid, notFound, type Actor } from "./actor";
import { record } from "./activity";

export const MAX_WINDOW_DAYS = 7;
export const MAX_SCHEDULED = 20;

const windowSchema = z
  .object({
    title: z.string().trim().min(1, "Describe the work").max(120),
    startsAt: z.iso.datetime("Choose a start time"),
    endsAt: z.iso.datetime("Choose an end time"),
    monitorIds: z.array(z.uuid()).max(100).nullable(),
  })
  .refine((w) => Date.parse(w.endsAt) > Date.parse(w.startsAt), { path: ["endsAt"], message: "End after the start" })
  .refine((w) => Date.parse(w.endsAt) > Date.now(), { path: ["endsAt"], message: "That time has already passed" })
  .refine((w) => Date.parse(w.endsAt) - Date.parse(w.startsAt) <= MAX_WINDOW_DAYS * 86_400_000, {
    path: ["endsAt"],
    message: `A window can last ${MAX_WINDOW_DAYS} days at most`,
  });

export type MaintenanceInput = z.input<typeof windowSchema>;

export async function listWindows(actor: Actor) {
  const mine = eq(maintenanceWindows.organizationId, actor.organizationId);
  const now = new Date();
  const [scheduled, past] = await Promise.all([
    actor.db.select().from(maintenanceWindows).where(and(mine, gt(maintenanceWindows.endsAt, now))).orderBy(asc(maintenanceWindows.startsAt)),
    actor.db.select().from(maintenanceWindows).where(and(mine, lte(maintenanceWindows.endsAt, now))).orderBy(desc(maintenanceWindows.endsAt)).limit(10),
  ]);
  return {
    active: scheduled.filter((w) => w.startsAt <= now),
    upcoming: scheduled.filter((w) => w.startsAt > now),
    past,
  };
}

export async function scheduleWindow(actor: Actor, input: unknown): Promise<void> {
  assertCanWrite(actor);
  const parsed = windowSchema.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[issue.path.join(".")] ??= issue.message;
    throw new ServiceError(parsed.error.issues[0]!.message, "invalid", fields);
  }
  const { monitorIds, title, startsAt, endsAt } = parsed.data;

  if (monitorIds?.length) {
    const owned = await actor.db.$count(
      monitors,
      and(eq(monitors.organizationId, actor.organizationId), inArray(monitors.id, monitorIds)),
    );
    if (owned !== new Set(monitorIds).size) notFound("Monitor");
  }
  await enforceRateLimit(actor, "maintenance.create", 30, 3600);

  const scheduled = await actor.db.$count(
    maintenanceWindows,
    and(eq(maintenanceWindows.organizationId, actor.organizationId), gt(maintenanceWindows.endsAt, new Date())),
  );
  if (scheduled >= MAX_SCHEDULED) throw new ServiceError(`Finish or cancel a window first (${MAX_SCHEDULED} at most)`, "conflict");

  await actor.db.insert(maintenanceWindows).values({
    organizationId: actor.organizationId,
    title,
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
    monitorIds: monitorIds?.length ? monitorIds : null,
  });
  await record(actor, "scheduled the maintenance", title);
}

/** A window that has not begun is removed. One in progress ends now, keeping the record. */
export async function endWindow(actor: Actor, id: string): Promise<void> {
  assertCanWrite(actor);
  if (!isUuid(id)) notFound("Maintenance window");
  const where = and(eq(maintenanceWindows.id, id), eq(maintenanceWindows.organizationId, actor.organizationId));
  const [window] = await actor.db.select().from(maintenanceWindows).where(where);
  if (!window) notFound("Maintenance window");

  const now = new Date();
  if (window.startsAt > now) await actor.db.delete(maintenanceWindows).where(where);
  else if (window.endsAt > now) await actor.db.update(maintenanceWindows).set({ endsAt: now }).where(where);
  else return;
  await record(actor, window.startsAt > now ? "cancelled the maintenance" : "ended the maintenance", window.title);
}
