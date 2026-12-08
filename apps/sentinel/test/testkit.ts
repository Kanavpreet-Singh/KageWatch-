import { randomBytes, randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { ChannelConfig, ProbeResult } from "@kagewatch/core";
import { encrypt } from "@kagewatch/core/crypto";
import { monitors, notificationChannels, organizations } from "@kagewatch/db";
import { eq } from "drizzle-orm";
import { pino } from "pino";
import type { Config } from "../src/config";
import { createContext, type DatabaseContext } from "../src/context";

export { createTestDatabase } from "@kagewatch/db/testing";
export const REDIS_URL = process.env.TEST_REDIS_URL ?? "redis://localhost:63799";
export const ENCRYPTION_KEY = randomBytes(32).toString("base64");

export function testConfig(databaseUrl: string, patch: Partial<Config> = {}): Config {
  return {
    workerId: `test-${randomUUID().slice(0, 8)}`,
    roles: new Set(["scheduler", "evaluator", "notifier"]),
    databaseUrl,
    redisUrl: REDIS_URL,
    encryptionKey: ENCRYPTION_KEY,
    scoutRegions: [],
    remoteProbes: new Map(),
    probeSecret: null,
    allowPrivateHosts: new Set(["127.0.0.1"]),
    smtpUrl: null,
    mailFrom: "test@kagewatch.local",
    appUrl: "http://localhost:3000",
    healthPort: null,
    prefix: `kwt-${randomUUID().slice(0, 8)}`,
    schedulerIntervalMs: 200,
    heartbeatIntervalMs: 500,
    ...patch,
  };
}

export function testContext(databaseUrl: string, patch: Partial<Config> = {}): DatabaseContext {
  return createContext(testConfig(databaseUrl, patch), pino({ level: "silent" })) as DatabaseContext;
}

export async function seedOrganization(ctx: DatabaseContext): Promise<string> {
  const [organization] = await ctx.db.insert(organizations).values({ name: "Test" }).returning();
  return organization!.id;
}

export async function createMonitor(
  ctx: DatabaseContext,
  organizationId: string,
  patch: Partial<typeof monitors.$inferInsert> = {},
) {
  const [monitor] = await ctx.db
    .insert(monitors)
    .values({
      organizationId,
      name: "Checkout API",
      url: "https://example.com/health",
      regions: ["iad", "fra", "sin"],
      // Clearly due. The database's own now() can be a fraction ahead of ours.
      nextCheckAt: new Date(Date.now() - 1000),
      ...patch,
    })
    .returning();
  return monitor!;
}

export async function getMonitor(ctx: DatabaseContext, id: string) {
  const [monitor] = await ctx.db.select().from(monitors).where(eq(monitors.id, id));
  return monitor!;
}

export async function createChannel(
  ctx: DatabaseContext,
  organizationId: string,
  config: ChannelConfig,
  patch: Partial<typeof notificationChannels.$inferInsert> = {},
) {
  const [channel] = await ctx.db
    .insert(notificationChannels)
    .values({
      organizationId,
      type: config.type,
      name: `${config.type} channel`,
      configEncrypted: encrypt(JSON.stringify(config), ENCRYPTION_KEY),
      ...patch,
    })
    .returning();
  return channel!;
}

export function result(roundId: string, monitorId: string, region: string, ok: boolean): ProbeResult {
  return {
    roundId,
    monitorId,
    region,
    workerId: "scout-test",
    ok,
    checkedAt: new Date().toISOString(),
    statusCode: ok ? 200 : 503,
    latencyMs: 120,
    failureKind: ok ? null : "status",
    failureReason: ok ? null : "Expected 200-299, received 503",
    details: { resolvedAddress: "93.184.216.34", redirects: 0, bytesRead: 10 },
  };
}

export async function listen(handler: http.RequestListener) {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}

export async function until<T>(
  check: () => Promise<T | false | null | undefined>,
  { timeoutMs = 20_000, intervalMs = 100, what = "condition" } = {},
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
