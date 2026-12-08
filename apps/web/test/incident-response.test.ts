import { randomUUID } from "node:crypto";
import {
  createDatabase,
  incidents,
  monitors,
  notificationChannels,
  notificationDeliveries,
  organizations,
  statusPageComponents,
  statusPages,
  user,
} from "@kagewatch/db";
import { createTestDatabase } from "@kagewatch/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Actor } from "../src/server/services/actor";
import { acknowledgeIncident, addIncidentNote, getIncident } from "../src/server/services/incidents";
import { endWindow, listWindows, scheduleWindow } from "../src/server/services/maintenance";
import { getPublicStatus } from "../src/server/services/status-pages";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let connection: ReturnType<typeof createDatabase>;

beforeAll(async () => {
  database = await createTestDatabase();
  connection = createDatabase(database.url);
});

afterAll(async () => {
  await connection.close();
  await database.drop();
});

async function scenario() {
  const { db } = connection;
  const [organization] = await db.insert(organizations).values({ name: "Acme" }).returning();
  const organizationId = organization!.id;
  const userId = randomUUID();
  await db.insert(user).values({ id: userId, name: "Mei Tanaka", email: `${userId}@acme.dev` });
  const actor: Actor = { db, organizationId, userId, role: "owner", encryptionKey: "", allowPrivateHosts: new Set() };

  const [monitor] = await db
    .insert(monitors)
    .values({ organizationId, name: "api", url: "https://api.acme.dev", regions: ["iad"] })
    .returning();
  const [incident] = await db
    .insert(incidents)
    .values({
      organizationId,
      monitorId: monitor!.id,
      startedAt: new Date(),
      confirmedAt: new Date(),
      causeKind: "status",
      causeSummary: "503",
      openingRoundId: randomUUID(),
    })
    .returning();
  return { actor, monitorId: monitor!.id, incidentId: incident!.id };
}

it("acknowledging cancels alerts that have not escalated yet, and nothing else", async () => {
  const { actor, incidentId } = await scenario();
  const channel = async (name: string) =>
    (
      await actor.db
        .insert(notificationChannels)
        .values({ organizationId: actor.organizationId, type: "webhook", name, configEncrypted: "x" })
        .returning()
    )[0]!.id;
  const later = new Date(Date.now() + 600_000);
  await actor.db.insert(notificationDeliveries).values([
    { channelId: await channel("delayed"), incidentId, event: "down", payload: {}, nextAttemptAt: later },
    { channelId: await channel("retrying"), incidentId, event: "down", payload: {}, nextAttemptAt: later, attempts: 2 },
    { channelId: await channel("done"), incidentId, event: "down", payload: {}, status: "sent", attempts: 1 },
  ]);

  await acknowledgeIncident(actor, incidentId);

  const rows = await actor.db.select().from(notificationDeliveries).where(eq(notificationDeliveries.incidentId, incidentId));
  expect(rows.map((r) => r.status).sort()).toEqual(["cancelled", "pending", "sent"]);
  const { incident, events } = await getIncident(actor, incidentId);
  expect(incident.acknowledgedAt).not.toBeNull();
  expect(events).toContainEqual(expect.objectContaining({ type: "acknowledged", data: { by: "Mei Tanaka" } }));
  await expect(acknowledgeIncident(actor, incidentId)).rejects.toMatchObject({ code: "conflict" });
});

it("publishes updates to the status page but never internal notes or authors", async () => {
  const { actor, monitorId, incidentId } = await scenario();
  const [page] = await actor.db
    .insert(statusPages)
    .values({ organizationId: actor.organizationId, slug: "acme-updates", title: "Acme", published: true })
    .returning();
  await actor.db.insert(statusPageComponents).values({ statusPageId: page!.id, monitorId, displayName: "API" });

  await addIncidentNote(actor, incidentId, { message: "db-primary-7 ran out of disk", public: false });
  await addIncidentNote(actor, incidentId, { message: "We are restoring service.", public: true });

  const published = JSON.stringify(await getPublicStatus(actor.db, "acme-updates"));
  expect(published).toContain("We are restoring service.");
  expect(published).not.toContain("db-primary-7");
  expect(published).not.toContain("Mei");
});

it("keeps other workspaces and viewers out", async () => {
  const { actor, incidentId } = await scenario();
  const { actor: outsider } = await scenario();
  const note = { message: "hello", public: true };

  await expect(acknowledgeIncident(outsider, incidentId)).rejects.toMatchObject({ code: "not_found" });
  await expect(addIncidentNote(outsider, incidentId, note)).rejects.toMatchObject({ code: "not_found" });
  const viewer: Actor = { ...actor, role: "viewer" };
  await expect(acknowledgeIncident(viewer, incidentId)).rejects.toMatchObject({ code: "forbidden" });
  await expect(addIncidentNote(viewer, incidentId, note)).rejects.toMatchObject({ code: "forbidden" });
});

it("schedules maintenance for your own monitors only, and announces it on the status page", async () => {
  const { actor, monitorId } = await scenario();
  const { actor: outsider, monitorId: theirs } = await scenario();
  const [page] = await actor.db
    .insert(statusPages)
    .values({ organizationId: actor.organizationId, slug: "acme-maintenance", title: "Acme", published: true })
    .returning();
  await actor.db.insert(statusPageComponents).values({ statusPageId: page!.id, monitorId, displayName: "API" });
  const window = {
    title: "Database upgrade",
    startsAt: new Date(Date.now() - 60_000).toISOString(),
    endsAt: new Date(Date.now() + 3_600_000).toISOString(),
    monitorIds: [monitorId],
  };

  await expect(scheduleWindow(actor, { ...window, monitorIds: [theirs] })).rejects.toMatchObject({ code: "not_found" });
  await expect(scheduleWindow({ ...actor, role: "viewer" }, window)).rejects.toMatchObject({ code: "forbidden" });
  await expect(scheduleWindow(actor, { ...window, endsAt: window.startsAt })).rejects.toMatchObject({ code: "invalid" });

  await scheduleWindow(actor, window);
  const published = await getPublicStatus(actor.db, "acme-maintenance");
  expect(published!.maintenance).toMatchObject([{ title: "Database upgrade", components: ["API"] }]);
  expect(published!.components[0]!.status).toBe("maintenance");

  const [active] = (await listWindows(actor)).active;
  await expect(endWindow(outsider, active!.id)).rejects.toMatchObject({ code: "not_found" });
  await endWindow(actor, active!.id);
  expect((await listWindows(actor)).active).toEqual([]);
  expect((await listWindows(actor)).past).toHaveLength(1);
});
