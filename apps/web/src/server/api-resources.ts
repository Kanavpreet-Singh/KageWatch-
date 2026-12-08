import { z } from "zod";
import { ServiceError, type Actor } from "./services/actor";
import { listIncidents } from "./services/incidents";
import * as monitors from "./services/monitors";

/** What the API says about a monitor. Listed field by field, so nothing leaks by accident. */
function monitorResource(m: monitors.MonitorView) {
  return {
    id: m.id,
    kind: m.kind,
    name: m.name,
    url: m.url,
    method: m.method,
    status: m.paused ? "paused" : m.status,
    intervalSeconds: m.intervalSeconds,
    regions: m.regions,
    lastCheckedAt: m.lastCheckedAt,
    lastSuccessAt: m.lastSuccessAt,
    lastLatencyMs: m.lastLatencyMs,
    certificateExpiresAt: m.certificateExpiresAt,
    createdAt: m.createdAt,
  };
}

const defaults = {
  method: "GET",
  headers: [],
  body: null,
  expectedStatus: "200-299",
  bodyContains: null,
  followRedirects: true,
  intervalSeconds: 60,
  timeoutMs: 10_000,
  degradedAfterMs: null,
  regions: ["iad", "fra", "sin"],
  failureThreshold: 2,
  recoveryThreshold: 2,
};

export const api = {
  async listMonitors(actor: Actor) {
    return { data: (await monitors.listMonitors(actor)).map(monitorResource) };
  },

  async getMonitor(actor: Actor, id: string) {
    return { data: monitorResource(await monitors.getMonitor(actor, id)) };
  },

  /** Only `name` and `url` are required; the rest take the same defaults as the form. */
  async createMonitor(actor: Actor, body: unknown) {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      throw new ServiceError("The body must be a JSON object", "invalid");
    }
    const { id } = await monitors.createMonitor(actor, { ...defaults, ...body });
    return api.getMonitor(actor, id);
  },

  async updateMonitor(actor: Actor, id: string, body: unknown) {
    const parsed = z.strictObject({ paused: z.boolean() }).safeParse(body);
    if (!parsed.success) throw new ServiceError("Send { \"paused\": true } or { \"paused\": false }", "invalid");
    await monitors.setPaused(actor, id, parsed.data.paused);
    return api.getMonitor(actor, id);
  },

  deleteMonitor(actor: Actor, id: string) {
    return monitors.deleteMonitor(actor, id);
  },

  async listIncidents(actor: Actor, state: string | null) {
    const rows = await listIncidents(actor, { state: state === "active" || state === "resolved" ? state : undefined });
    return {
      data: rows.map((i) => ({
        id: i.id,
        monitorId: i.monitorId,
        monitorName: i.monitorName,
        cause: i.causeSummary,
        startedAt: i.startedAt,
        confirmedAt: i.confirmedAt,
        acknowledgedAt: i.acknowledgedAt,
        resolvedAt: i.resolvedAt,
      })),
    };
  },
};
