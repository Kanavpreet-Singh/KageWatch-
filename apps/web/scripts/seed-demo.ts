/**
 * Creates (or repairs) the read-only demo workspace. Safe to run repeatedly.
 * It adds configuration only: all history comes from real checks.
 */
import { randomBytes } from "node:crypto";
import { encrypt } from "@kagewatch/core/crypto";
import {
  createDatabase,
  memberships,
  monitors,
  notificationChannels,
  organizations,
  statusPageComponents,
  statusPages,
  user,
} from "@kagewatch/db";
import { eq } from "drizzle-orm";
import { createAuth } from "../src/server/auth-config";
import { parseEnv } from "../src/server/env";

const env = parseEnv();
if (!env.demoPassword) throw new Error("Set DEMO_PASSWORD before seeding the demo");

const { db, close } = createDatabase(env.databaseUrl, { max: 2 });
const auth = createAuth(db, env);

let [demo] = await db.select().from(user).where(eq(user.email, env.demoEmail));
if (!demo) {
  await auth.api.signUpEmail({ body: { name: "Demo visitor", email: env.demoEmail, password: env.demoPassword } });
  [demo] = await db.select().from(user).where(eq(user.email, env.demoEmail));
}

const [membership] = await db.select().from(memberships).where(eq(memberships.userId, demo!.id));

if (membership) {
  console.log("Demo workspace already exists.");
} else {
  const drill = (kind: string) => `${env.appUrl}/api/drill/${kind}`;
  // Only regions a sentinel actually serves; a round waits for every region it names.
  const regions = process.env.SCOUT_REGIONS?.split(",").map((r) => r.trim()).filter(Boolean);
  const base = { regions: regions?.length ? regions : ["iad", "fra", "sin"], intervalSeconds: 60, timeoutMs: 10_000 };

  await db.transaction(async (tx) => {
    const [organization] = await tx.insert(organizations).values({ name: "Demo watchtower" }).returning();
    const organizationId = organization!.id;
    await tx.insert(memberships).values({ organizationId, userId: demo!.id, role: "viewer" });

    const created = await tx
      .insert(monitors)
      .values([
        { ...base, organizationId, name: "Storefront", url: drill("steady"), bodyContains: "healthy" },
        { ...base, organizationId, name: "Payments API (drill)", url: drill("outage") },
        { ...base, organizationId, name: "Search service", url: drill("slow"), degradedAfterMs: 1000 },
        { ...base, organizationId, name: "example.com", url: "https://example.com", intervalSeconds: 120 },
      ])
      .returning();

    await tx.insert(notificationChannels).values({
      organizationId,
      type: "webhook",
      name: "On-call webhook (drill sink)",
      configEncrypted: encrypt(
        JSON.stringify({ type: "webhook", url: drill("hook"), secret: randomBytes(24).toString("base64url") }),
        env.encryptionKey,
      ),
    });

    const [page] = await tx
      .insert(statusPages)
      .values({
        organizationId,
        slug: "demo",
        title: "Demo shop status",
        description: "Live status of the demo workspace. The payments drill fails on purpose every half hour.",
        published: true,
      })
      .returning();
    await tx.insert(statusPageComponents).values(
      ["Storefront", "Payments", "Search"].map((displayName, position) => ({
        statusPageId: page!.id,
        monitorId: created[position]!.id,
        displayName,
        position,
      })),
    );
  });
  console.log("Demo workspace created.");
}

await close();
