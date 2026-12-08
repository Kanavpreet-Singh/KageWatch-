import { z } from "zod";
import { HTTP_METHODS } from "./monitor-input";

/** Messages exchanged between the scheduler, scouts and the evaluator. */

export const FAILURE_KINDS = [
  "timeout",
  "dns",
  "connection",
  "tls",
  "status",
  "content",
  "redirect",
  "blocked",
  "internal",
] as const;

export type FailureKind = (typeof FAILURE_KINDS)[number];

export const probeRequestSchema = z.object({
  url: z.string(),
  method: z.enum(HTTP_METHODS),
  timeoutMs: z.number().int().positive(),
  expectedStatus: z.string(),
  bodyContains: z.string().nullable(),
  followRedirects: z.boolean(),
  body: z.string().nullable(),
  /** AES-GCM ciphertext of the header list, so secrets never sit in Redis in the clear. */
  headersEncrypted: z.string().nullable(),
});

export type ProbeRequest = z.infer<typeof probeRequestSchema>;

export const probeJobSchema = z.object({
  roundId: z.uuid(),
  monitorId: z.uuid(),
  region: z.string(),
  deadlineAt: z.iso.datetime(),
  request: probeRequestSchema,
});

export type ProbeJob = z.infer<typeof probeJobSchema>;

export const probeOutcomeSchema = z.object({
  ok: z.boolean(),
  checkedAt: z.iso.datetime(),
  statusCode: z.number().int().nullable(),
  latencyMs: z.number().int().nullable(),
  failureKind: z.enum(FAILURE_KINDS).nullable(),
  failureReason: z.string().max(500).nullable(),
  details: z.object({
    resolvedAddress: z.string().nullable(),
    redirects: z.number().int(),
    bytesRead: z.number().int(),
    /** Absent for plain HTTP, and from probe functions deployed before it existed. */
    certificateExpiresAt: z.iso.datetime().nullable().optional(),
  }),
});

export type ProbeOutcome = z.infer<typeof probeOutcomeSchema>;

export const probeResultSchema = probeOutcomeSchema.extend({
  roundId: z.uuid(),
  monitorId: z.uuid(),
  region: z.string(),
  workerId: z.string(),
});

export type ProbeResult = z.infer<typeof probeResultSchema>;
