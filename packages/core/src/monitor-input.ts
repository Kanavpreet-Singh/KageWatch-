import { z } from "zod";
import { parseExpectedStatus } from "./expected-status";
import { checkRequestHeader, checkTargetUrl } from "./net-policy";
import { REGION_IDS } from "./regions";

export const HTTP_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export const INTERVAL_OPTIONS = [30, 60, 120, 300, 600, 1800, 3600] as const;

const headerSchema = z
  .object({
    name: z.string().trim().min(1).max(128),
    value: z.string().max(4096),
  })
  .superRefine((header, ctx) => {
    const problem = checkRequestHeader(header.name, header.value);
    if (problem) ctx.addIssue({ code: "custom", message: problem, path: ["name"] });
  });

export type RequestHeader = z.infer<typeof headerSchema>;

/**
 * `allowPrivateHosts` exists for local development, where the demo target runs
 * on localhost. It is empty in production.
 */
export function monitorInputSchema(allowPrivateHosts: ReadonlySet<string> = new Set()) {
  return z
    .object({
      name: z.string().trim().min(1, "Give the monitor a name").max(80),
      url: z.string().trim().max(2048),
      method: z.enum(HTTP_METHODS),
      headers: z.array(headerSchema).max(20),
      body: z.string().max(10_000).nullable(),
      intervalSeconds: z.number().int().min(30, "The shortest interval is 30 seconds").max(3600),
      timeoutMs: z.number().int().min(1000).max(30_000, "The longest timeout is 30 seconds"),
      expectedStatus: z
        .string()
        .trim()
        .max(100)
        .refine((v) => parseExpectedStatus(v) !== null, "Use codes or ranges, such as 200-299, 301"),
      bodyContains: z.string().max(500).nullable(),
      followRedirects: z.boolean(),
      degradedAfterMs: z.number().int().min(50).max(30_000).nullable(),
      failureThreshold: z.number().int().min(1).max(10),
      recoveryThreshold: z.number().int().min(1).max(10),
      regions: z
        .array(z.enum(REGION_IDS))
        .min(1, "Choose at least one region")
        .refine((r) => new Set(r).size === r.length, "Regions must be unique"),
    })
    .superRefine((monitor, ctx) => {
      const target = checkTargetUrl(monitor.url, allowPrivateHosts);
      if (!target.ok) ctx.addIssue({ code: "custom", message: target.reason, path: ["url"] });
      if (monitor.timeoutMs >= monitor.intervalSeconds * 1000) {
        ctx.addIssue({ code: "custom", message: "Timeout must be shorter than the interval", path: ["timeoutMs"] });
      }
      if (monitor.bodyContains && monitor.method === "HEAD") {
        ctx.addIssue({ code: "custom", message: "HEAD responses have no body to check", path: ["bodyContains"] });
      }
    });
}

export type MonitorInput = z.infer<ReturnType<typeof monitorInputSchema>>;
