import { monitorInputSchema, type RequestHeader } from "@kagewatch/core";
import { decrypt, encrypt } from "@kagewatch/core/crypto";
import { incidentEvents, incidents, monitors, workers } from "@kagewatch/db";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { ServiceError, assertCanWrite, enforceRateLimit, isUuid, notFound, type Actor } from "./actor";
import { record } from "./activity";

export const MAX_MONITORS_PER_WORKSPACE = 20;

/** Header values are write-only: once saved they are never sent to a browser. */
export const KEPT_SECRET = "••••••••";

type Row = typeof monitors.$inferSelect;

export type MonitorView = Omit<Row, "headersEncrypted" | "organizationId" | "pingTokenHash" | "pingTokenEncrypted"> & {
  headers: RequestHeader[];
};

function storedHeaders(actor: Actor, row: Row): RequestHeader[] {
  return row.headersEncrypted ? JSON.parse(decrypt(row.headersEncrypted, actor.encryptionKey)) : [];
}

function toView(actor: Actor, row: Row): MonitorView {
  const { headersEncrypted: _secret, organizationId: _org, pingTokenHash: _hash, pingTokenEncrypted: _token, ...rest } = row;
  return { ...rest, headers: storedHeaders(actor, row).map((h) => ({ name: h.name, value: KEPT_SECRET })) };
}

const owned = (actor: Actor, id: string) => and(eq(monitors.id, id), eq(monitors.organizationId, actor.organizationId));

async function findRow(actor: Actor, id: string): Promise<Row> {
  if (!isUuid(id)) notFound("Monitor");
  const [row] = await actor.db.select().from(monitors).where(owned(actor, id));
  return row ?? notFound("Monitor");
}

/** Just enough to find a monitor by name, without reading its configuration. */
export async function monitorNames(actor: Actor) {
  return actor.db
    .select({ id: monitors.id, name: monitors.name })
    .from(monitors)
    .where(eq(monitors.organizationId, actor.organizationId))
    .orderBy(monitors.name);
}

export async function listMonitors(actor: Actor): Promise<MonitorView[]> {
  const rows = await actor.db
    .select()
    .from(monitors)
    .where(eq(monitors.organizationId, actor.organizationId))
    .orderBy(asc(monitors.createdAt));
  return rows.map((row) => toView(actor, row));
}

export async function getMonitor(actor: Actor, id: string): Promise<MonitorView> {
  return toView(actor, await findRow(actor, id));
}

function validate(actor: Actor, input: unknown) {
  const parsed = monitorInputSchema(actor.allowPrivateHosts).safeParse(input);
  if (parsed.success) return parsed.data;
  throw invalid(parsed.error);
}

function invalid(error: z.ZodError): ServiceError {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[issue.path.join(".")] ??= issue.message;
  return new ServiceError(error.issues[0]?.message ?? "Check the form", "invalid", fields);
}

function columns(actor: Actor, input: ReturnType<typeof validate>, existing: RequestHeader[]) {
  const { headers, ...rest } = input;
  const resolved = headers.map((header) => {
    if (header.value !== KEPT_SECRET) return header;
    const kept = existing.find((h) => h.name.toLowerCase() === header.name.toLowerCase());
    if (!kept) {
      throw new ServiceError(`Enter a value for the ${header.name} header`, "invalid", { headers: "Missing value" });
    }
    return { name: header.name, value: kept.value };
  });
  return {
    ...rest,
    body: rest.body || null,
    bodyContains: rest.bodyContains || null,
    headersEncrypted: resolved.length ? encrypt(JSON.stringify(resolved), actor.encryptionKey) : null,
  };
}

export async function createMonitor(actor: Actor, input: unknown): Promise<{ id: string }> {
  assertCanWrite(actor);
  const data = validate(actor, input);
  await enforceRateLimit(actor, "monitor.create", 20, 3600);

  const count = await actor.db.$count(monitors, eq(monitors.organizationId, actor.organizationId));
  if (count >= MAX_MONITORS_PER_WORKSPACE) {
    throw new ServiceError(`A workspace can hold ${MAX_MONITORS_PER_WORKSPACE} monitors`, "conflict");
  }

  const [row] = await actor.db
    .insert(monitors)
    .values({ ...columns(actor, data, []), organizationId: actor.organizationId })
    .returning({ id: monitors.id });
  await record(actor, "added the monitor", data.name);
  return row!;
}

export async function updateMonitor(actor: Actor, id: string, version: number, input: unknown): Promise<void> {
  assertCanWrite(actor);
  const current = await findRow(actor, id);
  if (current.kind !== "http") notFound("Monitor");
  const data = validate(actor, input);

  const updated = await actor.db
    .update(monitors)
    .set({
      ...columns(actor, data, storedHeaders(actor, current)),
      version: sql`${monitors.version} + 1`,
      updatedAt: new Date(),
      // The target changed, so earlier streaks no longer mean anything.
      consecutiveFailures: 0,
      consecutiveSuccesses: 0,
      failingSince: null,
      certificateExpiresAt: null,
      certificateWarnedDays: null,
      nextCheckAt: new Date(),
    })
    // Refuses to overwrite an edit made since this form was opened.
    .where(and(owned(actor, id), eq(monitors.version, version)))
    .returning({ id: monitors.id });

  if (updated.length === 0) {
    throw new ServiceError("This monitor was changed elsewhere. Reload and apply your edit again.", "conflict");
  }
  await record(actor, "edited the monitor", data.name);
}

export async function setPaused(actor: Actor, id: string, paused: boolean): Promise<void> {
  assertCanWrite(actor);
  const row = await findRow(actor, id);

  await actor.db.transaction(async (tx) => {
    // Takes the same row lock as the evaluator, so the two cannot interleave.
    await tx
      .update(monitors)
      .set({
        paused,
        status: "pending",
        consecutiveFailures: 0,
        consecutiveSuccesses: 0,
        failingSince: null,
        updatedAt: new Date(),
        ...(!paused && { nextCheckAt: new Date(), expectSince: new Date() }),
      })
      .where(owned(actor, id));

    if (!paused) return;
    // Nothing is being watched, so an open incident cannot stay open.
    const now = new Date();
    const closed = await tx
      .update(incidents)
      .set({ resolvedAt: now })
      .where(and(eq(incidents.monitorId, id), isNull(incidents.resolvedAt)))
      .returning({ id: incidents.id });
    for (const incident of closed) {
      await tx
        .insert(incidentEvents)
        .values({ incidentId: incident.id, type: "resolved", at: now, dedupeKey: "resolved", data: { paused: true } })
        .onConflictDoNothing();
    }
  });
  await record(actor, paused ? "paused the monitor" : "resumed the monitor", row.name);
}

export async function checkNow(actor: Actor, id: string): Promise<void> {
  assertCanWrite(actor);
  const row = await findRow(actor, id);
  if (row.paused) throw new ServiceError("Resume the monitor first", "conflict");
  if (row.kind !== "http") throw new ServiceError("A heartbeat is checked when it pings", "conflict");
  await enforceRateLimit(actor, "monitor.check", 10, 60);
  await actor.db.update(monitors).set({ nextCheckAt: new Date() }).where(owned(actor, id));
}

export async function deleteMonitor(actor: Actor, id: string): Promise<void> {
  assertCanWrite(actor);
  const row = await findRow(actor, id);
  await actor.db.delete(monitors).where(owned(actor, id));
  await record(actor, "deleted the monitor", row.name);
}

/** Regions that have a scout reporting now. */
export async function liveRegions(actor: Actor): Promise<string[]> {
  const rows = await actor.db
    .select({ regions: workers.regions })
    .from(workers)
    .where(and(isNull(workers.stoppedAt), gt(workers.lastHeartbeatAt, new Date(Date.now() - 30_000))));
  return [...new Set(rows.flatMap((r) => r.regions))];
}
