import type { DisplayStatus } from "@/components/status/status";
import { compactSlots } from "@/lib/format";
import type { Actor } from "./actor";
import { availability, uptimeRatio } from "./analytics";
import { listMonitors } from "./monitors";

/** Monitors with their last 24 hours, as the overview and list screens show them. */
export async function monitorRows(actor: Actor) {
  const [monitors, history] = await Promise.all([listMonitors(actor), availability(actor, "24h")]);
  const rows = monitors.map((monitor) => ({
    id: monitor.id,
    name: monitor.name,
    url: monitor.url,
    status: (monitor.paused ? "paused" : monitor.status) as DisplayStatus,
    latencyMs: monitor.lastLatencyMs,
    slots: compactSlots(history.get(monitor.id) ?? [], 48),
  }));
  return { rows, uptime: uptimeRatio([...history.values()].flat()) };
}
