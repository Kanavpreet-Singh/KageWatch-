import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { IncidentList } from "@/components/incidents/incident-list";
import { Horizon } from "@/components/monitors/horizon";
import { MonitorRows } from "@/components/monitors/monitor-rows";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel, StatStrip } from "@/components/ui/page";
import { formatPercent } from "@/lib/format";
import { listIncidents } from "@/server/services/incidents";
import { monitorRows } from "@/server/services/overview";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Overview" };

function headline(total: number, down: number, degraded: number, pending: number) {
  if (down) return down === 1 ? "One gate is down" : `${down} gates are down`;
  if (degraded) return degraded === 1 ? "One gate is struggling" : `${degraded} gates are struggling`;
  if (pending === total) return "The watch is beginning";
  return "All quiet on every horizon";
}

export default async function OverviewPage() {
  const viewer = await requireViewer();
  const [{ rows, uptime }, incidents] = await Promise.all([monitorRows(viewer), listIncidents(viewer, { limit: 6 })]);

  if (rows.length === 0) {
    return (
      <>
        <h1 className="mb-6 font-display text-3xl font-bold sm:text-4xl">The watch has not begun</h1>
        <EmptyState
          className="panel"
          title="Post your first sentinel"
          action={
            <Button asChild>
              <Link href="/app/monitors/new">
                <Plus className="size-4" /> Add a monitor
              </Link>
            </Button>
          }
        >
          Give KageWatch a URL. Scouts in several regions will check it, and you will see their reports here within a
          minute.
        </EmptyState>
      </>
    );
  }

  const count = (status: string) => rows.filter((r) => r.status === status).length;
  const down = count("down");
  const degraded = count("degraded");
  const active = incidents.filter((i) => !i.resolvedAt).length;

  return (
    <>
      <section className="panel relative mb-4 overflow-hidden bg-[linear-gradient(to_bottom,#0f1624,#1a2744)]">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4 px-5 pt-6 sm:px-7">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              {headline(rows.length, down, degraded, count("pending"))}
            </h1>
            <p className="mt-2 text-sm text-mist">
              {rows.length} {rows.length === 1 ? "monitor" : "monitors"} under watch. Select a lantern to inspect it.
            </p>
          </div>
          {viewer.role !== "viewer" && (
            <Button asChild variant="outline" size="sm">
              <Link href="/app/monitors/new">
                <Plus className="size-4" /> Add a monitor
              </Link>
            </Button>
          )}
        </div>
        <Horizon posts={rows} />
      </section>

      <StatStrip
        stats={[
          { label: "Monitors", value: rows.length },
          { label: "Operational", value: count("up"), tone: count("up") ? "text-seiji" : undefined },
          { label: "Degraded", value: degraded, tone: degraded ? "text-kin" : undefined },
          { label: "Down", value: down, tone: down ? "text-shu" : undefined },
          { label: "Active incidents", value: active, tone: active ? "text-shu" : undefined },
          { label: "Uptime, 24 hours", value: formatPercent(uptime) },
        ]}
      />

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel
          title="Monitors, last 24 hours"
          flush
          action={
            <Link href="/app/monitors" className="text-sm text-mist underline-offset-4 hover:text-washi hover:underline">
              View all
            </Link>
          }
        >
          <MonitorRows rows={rows.slice(0, 8)} />
        </Panel>
        <Panel title="Recent incidents" flush>
          {incidents.length ? (
            <IncidentList incidents={incidents} />
          ) : (
            <EmptyState title="No incidents">When scouts agree that something is down, it will be recorded here.</EmptyState>
          )}
        </Panel>
      </div>
    </>
  );
}
