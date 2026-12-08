import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, timestamptz } from "./columns";
import { organizations } from "./tenancy";

export const monitorStatus = pgEnum("monitor_status", ["pending", "up", "degraded", "down"]);
export const roundVerdict = pgEnum("round_verdict", ["up", "degraded", "down", "inconclusive"]);

export const regions = pgTable("regions", {
  id: text().primaryKey(),
  name: text().notNull(),
  city: text().notNull(),
  lat: doublePrecision().notNull(),
  lon: doublePrecision().notNull(),
});

export const workers = pgTable("workers", {
  id: text().primaryKey(),
  roles: text().array().notNull(),
  regions: text().array().notNull(),
  /** "local" probes from this process; "remote" delegates to a probe endpoint in the region. */
  probeMode: jsonb().$type<Record<string, "local" | "remote">>().notNull().default({}),
  jobsCompleted: integer().notNull().default(0),
  startedAt: timestamptz().notNull(),
  lastHeartbeatAt: timestamptz().notNull(),
  stoppedAt: timestamptz(),
});

export const monitors = pgTable(
  "monitors",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),

    // Configuration, written by the web application.
    /** "http" monitors are probed by scouts; "heartbeat" monitors call us. */
    kind: text().$type<"http" | "heartbeat">().notNull().default("http"),
    name: text().notNull(),
    url: text().notNull(),
    method: text().notNull().default("GET"),
    headersEncrypted: text(),
    body: text(),
    intervalSeconds: integer().notNull().default(60),
    timeoutMs: integer().notNull().default(10_000),
    expectedStatus: text().notNull().default("200-299"),
    bodyContains: text(),
    followRedirects: boolean().notNull().default(true),
    degradedAfterMs: integer(),
    failureThreshold: integer().notNull().default(2),
    recoveryThreshold: integer().notNull().default(2),
    regions: text().array().notNull(),
    paused: boolean().notNull().default(false),
    /** Optimistic concurrency token for edits. */
    version: integer().notNull().default(1),

    // State, written by the scheduler and evaluator.
    status: monitorStatus().notNull().default("pending"),
    consecutiveFailures: integer().notNull().default(0),
    consecutiveSuccesses: integer().notNull().default(0),
    /** Scheduled time of the first round in the current run of failures. */
    failingSince: timestamptz(),
    nextCheckAt: timestamptz().notNull().defaultNow(),
    lastCheckedAt: timestamptz(),
    lastSuccessAt: timestamptz(),
    lastLatencyMs: integer(),
    /** Uptime objective as a percentage, or null for none. */
    sloTarget: doublePrecision(),

    // Heartbeat monitors only.
    pingTokenHash: text().unique(),
    pingTokenEncrypted: text(),
    graceSeconds: integer(),
    /** Pings are due from this moment: creation, resume or a changed timetable. */
    expectSince: timestamptz(),
    lastPingAt: timestamptz(),

    certificateExpiresAt: timestamptz(),
    /** The warning level already announced, so each is sent once. */
    certificateWarnedDays: integer(),
    /** Newest round applied to the state above; older rounds are ignored. */
    lastAppliedRoundAt: timestamptz(),

    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    index("monitors_due_idx").on(t.nextCheckAt).where(sql`not ${t.paused}`),
    index().on(t.organizationId, t.createdAt),
    check("monitors_interval_check", sql`${t.intervalSeconds} between 30 and 604800`),
  ],
);

export const checkRounds = pgTable(
  "check_rounds",
  {
    id: uuid().primaryKey().defaultRandom(),
    monitorId: uuid()
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    scheduledFor: timestamptz().notNull(),
    deadlineAt: timestamptz().notNull(),
    expectedRegions: text().array().notNull(),
    dispatchedAt: timestamptz(),
    finalizedAt: timestamptz(),
    verdict: roundVerdict(),
    cause: text(),
    failures: integer(),
    reports: integer(),
    /** Ran during planned work, so it is left out of uptime. */
    maintenance: boolean().notNull().default(false),
  },
  (t) => [
    uniqueIndex().on(t.monitorId, t.scheduledFor),
    // At most one round in flight per monitor: this is the backpressure.
    uniqueIndex("check_rounds_one_open_idx").on(t.monitorId).where(sql`${t.finalizedAt} is null`),
    index("check_rounds_open_deadline_idx").on(t.deadlineAt).where(sql`${t.finalizedAt} is null`),
    index().on(t.scheduledFor),
  ],
);

export const checkResults = pgTable(
  "check_results",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    roundId: uuid()
      .notNull()
      .references(() => checkRounds.id, { onDelete: "cascade" }),
    monitorId: uuid()
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    region: text()
      .notNull()
      .references(() => regions.id),
    workerId: text().notNull(),
    checkedAt: timestamptz().notNull(),
    ok: boolean().notNull(),
    statusCode: integer(),
    latencyMs: integer(),
    failureKind: text(),
    failureReason: text(),
    details: jsonb().$type<Record<string, unknown>>(),
  },
  (t) => [uniqueIndex().on(t.roundId, t.region), index().on(t.monitorId, t.checkedAt.desc())],
);

/** Hourly availability, counted per round so that one noisy region does not skew uptime. */
export const roundRollups = pgTable(
  "round_rollups",
  {
    monitorId: uuid()
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    bucket: timestamptz().notNull(),
    rounds: integer().notNull().default(0),
    downRounds: integer().notNull().default(0),
    degradedRounds: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.monitorId, t.bucket] })],
);

/** Hourly latency and failure counts per region. */
export const regionRollups = pgTable(
  "region_rollups",
  {
    monitorId: uuid()
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    region: text()
      .notNull()
      .references(() => regions.id),
    bucket: timestamptz().notNull(),
    checks: integer().notNull().default(0),
    failures: integer().notNull().default(0),
    latencySum: bigint({ mode: "number" }).notNull().default(0),
    latencyCount: integer().notNull().default(0),
    histogram: integer().array().notNull(),
  },
  (t) => [primaryKey({ columns: [t.monitorId, t.region, t.bucket] })],
);
