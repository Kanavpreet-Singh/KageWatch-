import Link from "next/link";
import { Relative } from "@/components/app/time";
import { IncidentList } from "@/components/incidents/incident-list";
import { MonitorActions } from "@/components/monitors/monitor-actions";
import { StatusLabel } from "@/components/status/status";
import { Panel, StatStrip } from "@/components/ui/page";
import { formatInterval } from "@/lib/format";
import type { IncidentSummary } from "@/server/services/incidents";
import type { MonitorView } from "@/server/services/monitors";

export function HeartbeatDetail({
  monitor,
  pingUrl,
  incidents,
  canWrite,
}: {
  monitor: MonitorView;
  /** Null for viewers. */
  pingUrl: string | null;
  incidents: IncidentSummary[];
  canWrite: boolean;
}) {
  return (
    <>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/app/monitors" className="text-sm text-stone hover:text-washi">
            Monitors
          </Link>
          <h1 className="mt-1 font-display text-3xl font-bold break-words sm:text-4xl">{monitor.name}</h1>
          <StatusLabel status={monitor.paused ? "paused" : monitor.status} className="mt-3" />
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <MonitorActions id={monitor.id} name={monitor.name} paused={monitor.paused} checkable={false} />
          </div>
        )}
      </header>

      <StatStrip
        stats={[
          { label: "Last ping", value: <Relative date={monitor.lastPingAt} /> },
          { label: "Expected every", value: formatInterval(monitor.intervalSeconds) },
          { label: "Grace period", value: formatInterval(monitor.graceSeconds ?? 0) },
        ]}
      />

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel title="Call this when the job succeeds">
          {pingUrl ? (
            <>
              <pre className="overflow-x-auto rounded-control border border-line bg-sumi p-4 font-mono text-xs">{pingUrl}</pre>
              <p className="mt-4 text-sm text-mist">Add it to the end of a cron line, so it runs only if the job worked:</p>
              <pre className="mt-2 overflow-x-auto rounded-control border border-line bg-sumi p-4 font-mono text-xs">{`0 * * * * /usr/local/bin/backup.sh && curl -fsS ${pingUrl}`}</pre>
              <p className="mt-4 text-xs text-stone">Keep the address private. Anyone who has it can report the job as healthy.</p>
            </>
          ) : (
            <p className="text-sm text-mist">The ping address is shown to owners and editors only.</p>
          )}
        </Panel>
        <Panel title="Incidents" flush>
          {incidents.length ? (
            <IncidentList incidents={incidents} />
          ) : (
            <p className="px-5 py-8 text-center text-sm text-stone">No ping has been missed.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
