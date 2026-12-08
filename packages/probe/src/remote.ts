import { createHmac, timingSafeEqual } from "node:crypto";
import { HTTP_METHODS, checkRequestHeader, probeOutcomeSchema, type ProbeOutcome } from "@kagewatch/core";
import { z } from "zod";
import { probe, type ProbeTarget } from "./probe";

/**
 * Lets a scout hand a probe to a small stateless function deployed in another
 * region. Requests are signed with a shared secret and expire quickly.
 */

const MAX_SKEW_MS = 60_000;

const targetSchema = z.object({
  url: z.string().max(2048),
  method: z.enum(HTTP_METHODS),
  headers: z
    .array(z.object({ name: z.string(), value: z.string() }))
    .max(20)
    .refine((headers) => headers.every((h) => checkRequestHeader(h.name, h.value) === null)),
  body: z.string().max(10_000).nullable(),
  timeoutMs: z.number().int().min(1000).max(30_000),
  expectedStatus: z.string().max(100),
  bodyContains: z.string().max(500).nullable(),
  followRedirects: z.boolean(),
});

const sign = (secret: string, timestamp: string, body: string) =>
  createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

export async function probeRemotely(endpoint: string, secret: string, target: ProbeTarget): Promise<ProbeOutcome> {
  const body = JSON.stringify(target);
  const timestamp = String(Date.now());
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-kagewatch-timestamp": timestamp,
      "x-kagewatch-signature": sign(secret, timestamp, body),
    },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(target.timeoutMs + 8000),
  });
  if (!response.ok) throw new Error(`Remote probe endpoint answered ${response.status}`);
  return probeOutcomeSchema.parse(await response.json());
}

export async function handleRemoteProbe(request: Request, secret: string): Promise<Response> {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const timestamp = request.headers.get("x-kagewatch-timestamp") ?? "";
  const given = Buffer.from(request.headers.get("x-kagewatch-signature") ?? "", "hex");
  const body = await request.text();
  const expected = Buffer.from(sign(secret, timestamp, body), "hex");

  const fresh = Math.abs(Date.now() - Number(timestamp)) <= MAX_SKEW_MS;
  if (!fresh || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const parsed = targetSchema.safeParse(JSON.parse(body));
  if (!parsed.success) return new Response("Invalid probe target", { status: 400 });
  return Response.json(await probe(parsed.data));
}
