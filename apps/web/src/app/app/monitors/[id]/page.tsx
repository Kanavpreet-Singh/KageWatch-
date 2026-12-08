import { regionById, certificateWarningLevel, daysUntil } from "@kagewatch/core";
import { checkResults } from "@kagewatch/db";
import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { DateTime, Relative } from "@/components/app/time";
import { LatencyChart } from "@/components/charts/latency-chart";
import { RangePicker } from "@/components/charts/range-picker";
import { RegionTable } from "@/components/charts/region-table";
import { IncidentList } from "@/components/incidents/incident-list";
import { HeartbeatDetail } from "@/components/monitors/heartbeat-detail";
import { MonitorActions } from "@/components/monitors/monitor-actions";
import { ObjectivePanel } from "@/components/monitors/objective-panel";
import { Lantern, StatusLabel } from "@/components/status/status";
import { UptimeBars } from "@/components/status/uptime-bars";
import { EmptyState, Panel, StatStrip } from "@/components/ui/page";
import { compactSlots, formatInterval, formatLatency, formatPercent } from "@/lib/format";
import { server } from "@/server";
import { loadOr404 } from "@/server/load";
import { availability, latency, uptimeRatio } from "@/server/services/analytics";
import { pingToken } from "@/server/services/heartbeats";
import { listIncidents } from "@/server/services/incidents";
import { getMonitor } from "@/server/services/monitors";
import { objective } from "@/server/services/objectives";
import { RANGES, parseRange } from "@/server/services/ranges";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Monitor" };

function certificateStat(expiresAt: Date) {
  const days = Math.max(0, daysUntil(expiresAt, new Date()));
  return {
    label: "Certificate expires",
    value: `${days} ${days === 1 ? "day" : "days"}`,
    tone: certificateWarningLevel(days) === null ? undefined : "text-kin",
  };
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ range?: string }> };

export default async function MonitorPage({ params, searchParams }: Props) {
  const viewer = await requireViewer();
  const monitor = await loadOr404(getMonitor(viewer, (await params).id));
  const range = parseRange((await searchParams).range);

  if (monitor.kind === "heartbeat") {
    const token = await pingToken(viewer, monitor.id);
    return (
      <HeartbeatDetail
        monitor={monitor}
        pingUrl={token && `${server().env.appUrl}/api/ping/${token}`}
        incidents={await listIncidents(viewer, { monitorId: monitor.id, limit: 10 })}
        canWrite={viewer.role !== "viewer"}
      />
    );
  }

  const [history, timing, incidents, recent, goal] = await Promise.all([
    availability(viewer, range, [monitor.id]),
    latency(viewer, range, [monitor.id]),
    listIncidents(viewer, { monitorId: monitor.id, limit: 5 }),
    viewer.db
      .select()
      .from(checkResults)
      .where(eq(checkResults.monitorId, monitor.id))
      .orderBy(desc(checkResults.checkedAt))
      .limit(24),
    objective(viewer, monitor.id),
  ]);

  const slots = history.get(monitor.id) ?? [];
  const status = monitor.paused ? "paused" : monitor.status;
  const successful = timing.regions.reduce((n, r) => n + r.checks - r.failures, 0);
  const average = successful
    ? timing.regions.reduce((n, r) => n + (r.average ?? 0) * (r.checks - r.failures), 0) / successful
    : null;

  const configuration: [string, string][] = [
    ["Request", `${monitor.method} ${monitor.url}`],
    ["Expected status", monitor.expectedStatus],
    ["Must contain", monitor.bodyContains ?? "Not checked"],
    ["Interval", formatInterval(monitor.intervalSeconds)],
    ["Timeout", formatLatency(monitor.timeoutMs)],
    ["Redirects", monitor.followRedirects ? "Followed" : "Not followed"],
    ["Slow after", monitor.degradedAfterMs ? formatLatency(monitor.degradedAfterMs) : "Not set"],
    ["Headers", monitor.headers.length ? monitor.headers.map((h) => h.name).join(", ") : "None"],
    ["Regions", monitor.regions.map((r) => regionById(r)?.city ?? r).join(", ")],
    ["Incident after", `${monitor.failureThreshold} failed checks`],
    ["Resolved after", `${monitor.recoveryThreshold} healthy checks`],
  ];

  return (
    <>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/app/monitors" className="text-sm text-stone hover:text-washi">
            Monitors
          </Link>
          <h1 className="mt-1 font-display text-3xl font-bold break-words sm:text-4xl">{monitor.name}</h1>
          <p className="mt-1 font-mono text-sm break-all text-stone">{monitor.url}</p>
          <StatusLabel status={status} className="mt-3" />
        </div>
        {viewer.role !== "viewer" && (
          <div className="flex flex-wrap gap-2">
            <MonitorActions id={monitor.id} name={monitor.name} paused={monitor.paused} />
          </div>
        )}
      </header>

      <StatStrip
        stats={[
          { label: "Last check", value: <Relative date={monitor.lastCheckedAt} /> },
          { label: "Next check", value: monitor.paused ? "Paused" : <Relative date={monitor.nextCheckAt} /> },
          { label: "Last success", value: <Relative date={monitor.lastSuccessAt} /> },
          { label: `Uptime, ${RANGES[range].label}`, value: formatPercent(uptimeRatio(slots)) },
          { label: "Average response", value: formatLatency(average) },
          ...(monitor.certificateExpiresAt
            ? [certificateStat(monitor.certificateExpiresAt)]
            : []),
        ]}
      />

      <div className="mt-6 mb-3 flex flex-wrap items-center justify-end gap-3">
        <a href={`/app/monitors/${monitor.id}/export`} download className="text-sm text-stone hover:text-washi">
          Export CSV
        </a>
        <RangePicker value={range} />
      </div>

      <div className="space-y-4">
        <Panel title="Availability">
          <UptimeBars slots={compactSlots(slots, 90)} />
        </Panel>
        <ObjectivePanel id={monitor.id} objective={goal} canWrite={viewer.role !== "viewer"} />
        <Panel title="Response time by region">
          <LatencyChart points={timing.points} regions={monitor.regions} daily={RANGES[range].bucketSeconds >= 21_600} />
        </Panel>
        <Panel title="Regional comparison" flush>
          <RegionTable regions={timing.regions} />
        </Panel>

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel title="Latest check results" flush>
            {recent.length ? (
              <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto">
                {recent.map((result) => (
                  <li key={result.id} className="flex items-start gap-3 px-5 py-2.5 text-sm">
                    <Lantern status={result.ok ? "up" : "down"} className="mt-1.5" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap justify-between gap-x-3">
                        <span>{regionById(result.region)?.city ?? result.region}</span>
                        <span className="tabular text-stone">
                          <DateTime date={result.checkedAt} seconds />
                        </span>
                      </span>
                      <span className="tabular flex flex-wrap justify-between gap-x-3 text-xs text-stone">
                        <span className={result.ok ? undefined : "text-shu"}>
                          {result.ok ? `HTTP ${result.statusCode}` : result.failureReason}
                        </span>
                        <span>{result.latencyMs === null ? "" : formatLatency(result.latencyMs)}</span>
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Waiting for the first report">
                The scouts check this monitor shortly after it is added or resumed.
              </EmptyState>
            )}
          </Panel>

          <div className="space-y-4">
            <Panel title="Incidents" flush>
              {incidents.length ? (
                <IncidentList incidents={incidents} />
              ) : (
                <p className="px-5 py-8 text-center text-sm text-stone">No incidents recorded.</p>
              )}
            </Panel>
            <Panel title="Configuration">
              <dl className="space-y-2.5 text-sm">
                {configuration.map(([term, value]) => (
                  <div key={term} className="flex justify-between gap-4">
                    <dt className="shrink-0 text-stone">{term}</dt>
                    <dd className="min-w-0 text-right break-words">{value}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          </div>
        </div>
      </div>
    </>
  );
}
