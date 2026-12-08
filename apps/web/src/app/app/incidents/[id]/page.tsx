import { regionById } from "@kagewatch/core";
import type { Metadata } from "next";
import Link from "next/link";
import { DateTime, Duration } from "@/components/app/time";
import { AcknowledgeButton, NoteForm } from "@/components/incidents/response";
import { Timeline } from "@/components/incidents/timeline";
import { Lantern, StatusLabel } from "@/components/status/status";
import { Panel, StatStrip } from "@/components/ui/page";
import { diagnose } from "@/lib/diagnosis";
import { formatLatency } from "@/lib/format";
import { loadOr404 } from "@/server/load";
import { getIncident } from "@/server/services/incidents";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Incident" };

export default async function IncidentPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { incident, events, results, deliveries } = await loadOr404(getIncident(viewer, (await params).id));

  const opened = events.find((e) => e.type === "opened")?.data.regions as { ok: boolean }[] | undefined;
  const diagnosis = diagnose(incident.causeKind, opened?.filter((r) => !r.ok).length ?? 0, opened?.length ?? 0);
  const active = !incident.resolvedAt;

  return (
    <>
      <header className="mb-6">
        <Link href="/app/incidents" className="text-sm text-stone hover:text-washi">
          Incidents
        </Link>
        <h1 className="mt-1 font-display text-3xl font-bold break-words sm:text-4xl">
          {incident.monitorName} {active ? "is down" : "was down"}
        </h1>
        <p className="mt-2 text-sm text-mist">{incident.causeSummary}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          {active ? <StatusLabel status="down" /> : <StatusLabel status="up" className="[&]:text-seiji" />}
          <Link href={`/app/monitors/${incident.monitorId}`} className="font-mono text-sm text-stone underline-offset-4 hover:underline">
            {incident.monitorUrl}
          </Link>
          {active && incident.acknowledgedAt && <span className="text-sm text-kin">Acknowledged</span>}
          {active && !incident.acknowledgedAt && viewer.role !== "viewer" && <AcknowledgeButton id={incident.id} />}
        </div>
      </header>

      <StatStrip
        stats={[
          { label: "Started", value: <DateTime date={incident.startedAt} /> },
          { label: "Confirmed", value: <DateTime date={incident.confirmedAt} /> },
          { label: "Resolved", value: active ? "Ongoing" : <DateTime date={incident.resolvedAt!} />, tone: active ? "text-shu" : undefined },
          { label: "Duration", value: <Duration from={incident.startedAt} to={incident.resolvedAt} /> },
        ]}
      />

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Timeline">
          <Timeline events={events} />
          {viewer.role !== "viewer" && <NoteForm id={incident.id} />}
        </Panel>

        <div className="space-y-4">
          <Panel title="What the evidence suggests">
            <p className="text-sm leading-relaxed">{diagnosis.indicator}</p>
            <p className="mt-3 text-sm leading-relaxed text-mist">{diagnosis.scope}</p>
          </Panel>
          <Panel title="Notifications" flush>
            {deliveries.length ? (
              <ul className="divide-y divide-line">
                {deliveries.map((d) => (
                  <li key={d.id} className="px-5 py-3 text-sm">
                    <p className="flex justify-between gap-3">
                      <span className="truncate">{d.channelName}</span>
                      <span className={d.status === "sent" ? "text-seiji" : d.status === "failed" ? "text-shu" : "text-stone"}>
                        {d.status}
                      </span>
                    </p>
                    <p className="text-xs text-stone">
                      {d.event === "down" ? "Outage alert" : "Recovery notice"}, {d.attempts}{" "}
                      {d.attempts === 1 ? "attempt" : "attempts"}
                      {d.lastError ? `. ${d.lastError}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-6 text-sm text-stone">No channel was set to be notified.</p>
            )}
          </Panel>
        </div>
      </div>

      {incident.causeKind !== "heartbeat" && (
      <Panel title="Check results around the incident" flush className="mt-4">
        {results.length ? (
          <div className="max-h-[30rem] overflow-auto">
            <table className="tabular w-full min-w-[34rem] text-left text-sm">
              <thead className="sticky top-0 bg-night text-xs text-stone">
                <tr className="border-b border-line">
                  <th className="px-5 py-2 font-medium">Time</th>
                  <th className="px-3 py-2 font-medium">Region</th>
                  <th className="px-3 py-2 font-medium">Result</th>
                  <th className="px-5 py-2 text-right font-medium">Latency</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="px-5 py-2 text-mist">
                      <DateTime date={r.checkedAt} seconds />
                    </td>
                    <td className="px-3 py-2">{regionById(r.region)?.city ?? r.region}</td>
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-2">
                        <Lantern status={r.ok ? "up" : "down"} className="size-2 [&>span]:animate-none" />
                        {r.ok ? `HTTP ${r.statusCode}` : r.failureReason}
                      </span>
                    </td>
                    <td className="px-5 py-2 text-right">{r.latencyMs === null ? "" : formatLatency(r.latencyMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-stone">
            Raw results are kept for seven days. The timeline above is permanent.
          </p>
        )}
      </Panel>
      )}
    </>
  );
}
