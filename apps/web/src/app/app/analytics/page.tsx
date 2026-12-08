import type { Metadata } from "next";
import Link from "next/link";
import { IncidentFrequency } from "@/components/charts/incident-frequency";
import { LatencyChart } from "@/components/charts/latency-chart";
import { RangePicker } from "@/components/charts/range-picker";
import { RegionTable } from "@/components/charts/region-table";
import { UptimeBars } from "@/components/status/uptime-bars";
import { EmptyState, PageHeader, Panel, StatStrip } from "@/components/ui/page";
import { compactSlots, formatDuration, formatPercent } from "@/lib/format";
import { availability, incidentStats, latency, uptimeRatio } from "@/server/services/analytics";
import { listMonitors } from "@/server/services/monitors";
import { RANGES, parseRange } from "@/server/services/ranges";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const viewer = await requireViewer();
  const range = parseRange((await searchParams).range);
  const [monitors, history, timing, incidents] = await Promise.all([
    listMonitors(viewer),
    availability(viewer, range),
    latency(viewer, range),
    incidentStats(viewer, range),
  ]);

  if (monitors.length === 0) {
    return (
      <>
        <PageHeader title="Analytics" />
        <EmptyState className="panel" title="Nothing to chart yet">
          Add a monitor and its availability and response times will build up here.
        </EmptyState>
      </>
    );
  }

  const daily = RANGES[range].bucketSeconds >= 21_600;
  const regions = timing.regions.map((r) => r.region);
  const ranked = monitors
    .map((m) => ({ monitor: m, slots: history.get(m.id) ?? [] }))
    .map((m) => ({ ...m, ratio: uptimeRatio(m.slots) }))
    // Worst first: that is where attention is needed.
    .sort((a, b) => (a.ratio ?? 2) - (b.ratio ?? 2));

  return (
    <>
      <PageHeader title="Analytics" description="Availability, response times and outages across the whole workspace.">
        <RangePicker value={range} />
      </PageHeader>

      <StatStrip
        stats={[
          { label: "Uptime", value: formatPercent(uptimeRatio([...history.values()].flat())) },
          { label: "Incidents", value: incidents.total, note: incidents.active ? `${incidents.active} still open` : undefined },
          { label: "Time in outage", value: formatDuration(incidents.downtimeMs) },
          {
            label: "Mean time to recover",
            value: incidents.meanResolutionMs === null ? "No data" : formatDuration(incidents.meanResolutionMs),
          },
          { label: "Longest outage", value: incidents.longestMs === null ? "None" : formatDuration(incidents.longestMs) },
        ]}
      />

      <div className="mt-4 space-y-4">
        <Panel title="Response time by region, all monitors">
          <LatencyChart points={timing.points} regions={regions} daily={daily} />
        </Panel>
        <Panel title="Regional performance" flush>
          <RegionTable regions={timing.regions} />
        </Panel>
        <Panel title="Availability by monitor" flush>
          <ul className="divide-y divide-line">
            {ranked.map(({ monitor, slots, ratio }) => (
              <li key={monitor.id} className="grid items-center gap-x-6 gap-y-2 px-5 py-4 md:grid-cols-[14rem_minmax(0,1fr)_5rem]">
                <Link href={`/app/monitors/${monitor.id}?range=${range}`} className="truncate font-medium underline-offset-4 hover:underline">
                  {monitor.name}
                </Link>
                <UptimeBars slots={compactSlots(slots, 60)} />
                <span className="tabular text-sm md:text-right">{formatPercent(ratio)}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Incident frequency">
          {incidents.total ? (
            <IncidentFrequency data={incidents.perBucket} daily={daily} />
          ) : (
            <p className="py-10 text-center text-sm text-stone">No incidents in this period.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
