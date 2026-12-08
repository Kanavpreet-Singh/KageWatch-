import type { DisplayStatus } from "@/components/status/status";
import { compactSlots, formatInterval } from "@/lib/format";
import type { Actor } from "./actor";
import { availability, uptimeRatio } from "./analytics";
import { listWindows } from "./maintenance";
import { listMonitors } from "./monitors";

/** Monitors with their last 24 hours, as the overview and list screens show them. */
export async function monitorRows(actor: Actor) {
  const [monitors, history, windows] = await Promise.all([
    listMonitors(actor),
    availability(actor, "24h"),
    listWindows(actor),
  ]);
  const covered = (id: string) => windows.active.some((w) => !w.monitorIds || w.monitorIds.includes(id));
  const rows = monitors.map((monitor) => ({
    id: monitor.id,
    name: monitor.name,
    url: monitor.kind === "heartbeat" ? `Heartbeat, every ${formatInterval(monitor.intervalSeconds)}` : monitor.url,
    status: (monitor.paused ? "paused" : covered(monitor.id) ? "maintenance" : monitor.status) as DisplayStatus,
    latencyMs: monitor.lastLatencyMs,
    slots: compactSlots(history.get(monitor.id) ?? [], 48),
  }));
  return { rows, uptime: uptimeRatio([...history.values()].flat()) };
}
