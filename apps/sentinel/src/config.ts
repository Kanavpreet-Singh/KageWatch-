import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { REGION_IDS, type RegionId } from "@kagewatch/core";
import { z } from "zod";

export const ROLES = ["scheduler", "scout", "evaluator", "notifier"] as const;
export type Role = (typeof ROLES)[number];

const list = z
  .string()
  .default("")
  .transform((value) => value.split(",").map((v) => v.trim()).filter(Boolean));

const envSchema = z.object({
  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().min(1),
  ENCRYPTION_KEY: z.string().min(1),
  SENTINEL_ROLES: list.pipe(z.array(z.enum(ROLES))),
  SCOUT_REGIONS: list.pipe(z.array(z.enum(REGION_IDS))),
  /** Comma separated `region=url` pairs for probes executed by a remote function. */
  REMOTE_PROBE_URLS: list,
  PROBE_SHARED_SECRET: z.string().optional(),
  PROBE_ALLOW_PRIVATE_HOSTS: list,
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default("KageWatch <alerts@kagewatch.local>"),
  APP_URL: z.string().optional(),
  BETTER_AUTH_URL: z.string().optional(),
  WORKER_ID: z.string().optional(),
  QUEUE_PREFIX: z.string().default("kw"),
  HEALTH_PORT: z.coerce.number().optional(),
  PORT: z.coerce.number().optional(),
  NODE_ENV: z.string().optional(),
});

export type Config = {
  workerId: string;
  roles: Set<Role>;
  databaseUrl: string | null;
  redisUrl: string;
  encryptionKey: string;
  scoutRegions: RegionId[];
  remoteProbes: Map<string, string>;
  probeSecret: string | null;
  allowPrivateHosts: Set<string>;
  smtpUrl: string | null;
  mailFrom: string;
  appUrl: string;
  healthPort: number | null;
  /** Namespace for Redis keys, so tests never share queues. */
  prefix: string;
  schedulerIntervalMs: number;
  heartbeatIntervalMs: number;
};

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const env = envSchema.parse(source);
  const roles = new Set<Role>(env.SENTINEL_ROLES.length ? env.SENTINEL_ROLES : ROLES);
  const needsDatabase = roles.has("scheduler") || roles.has("evaluator") || roles.has("notifier");

  if (needsDatabase && !env.DATABASE_URL) throw new Error("DATABASE_URL is required for this role");
  if (env.NODE_ENV === "production" && env.PROBE_ALLOW_PRIVATE_HOSTS.length > 0) {
    throw new Error("PROBE_ALLOW_PRIVATE_HOSTS must be empty in production");
  }

  const remoteProbes = new Map(
    env.REMOTE_PROBE_URLS.map((pair) => {
      const at = pair.indexOf("=");
      return [pair.slice(0, at), z.url().parse(pair.slice(at + 1))] as const;
    }),
  );
  if (remoteProbes.size > 0 && !env.PROBE_SHARED_SECRET) {
    throw new Error("PROBE_SHARED_SECRET is required with REMOTE_PROBE_URLS");
  }

  return {
    workerId: env.WORKER_ID ?? `${hostname().slice(0, 24)}-${randomUUID().slice(0, 8)}`,
    roles,
    databaseUrl: needsDatabase ? env.DATABASE_URL! : null,
    redisUrl: env.REDIS_URL,
    encryptionKey: env.ENCRYPTION_KEY,
    scoutRegions: roles.has("scout") ? (env.SCOUT_REGIONS.length ? env.SCOUT_REGIONS : ["iad"]) : [],
    remoteProbes,
    probeSecret: env.PROBE_SHARED_SECRET ?? null,
    allowPrivateHosts: new Set(env.PROBE_ALLOW_PRIVATE_HOSTS),
    smtpUrl: env.SMTP_URL || null,
    mailFrom: env.MAIL_FROM,
    appUrl: env.APP_URL ?? env.BETTER_AUTH_URL ?? "http://localhost:3000",
    healthPort: env.HEALTH_PORT ?? env.PORT ?? null,
    prefix: env.QUEUE_PREFIX,
    schedulerIntervalMs: 1000,
    heartbeatIntervalMs: 5000,
  };
}
