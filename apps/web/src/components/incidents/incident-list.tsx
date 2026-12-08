import Link from "next/link";
import { DateTime, Duration } from "@/components/app/time";
import { Lantern } from "@/components/status/status";
import type { IncidentSummary } from "@/server/services/incidents";

export function IncidentList({ incidents }: { incidents: IncidentSummary[] }) {
  return (
    <ul className="divide-y divide-line">
      {incidents.map((incident) => {
        const active = !incident.resolvedAt;
        return (
          <li key={incident.id}>
            <Link href={`/app/incidents/${incident.id}`} className="flex gap-3 px-5 py-4 transition-colors hover:bg-night-2">
              <Lantern status={active ? "down" : "paused"} className="mt-1.5" />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="truncate font-medium">{incident.monitorName}</span>
                  <span className={active ? "text-sm text-shu" : "text-sm text-stone"}>
                    {active ? "Ongoing for " : "Lasted "}
                    <Duration from={incident.startedAt} to={incident.resolvedAt} />
                  </span>
                </span>
                <span className="mt-0.5 block text-sm text-mist">{incident.causeSummary}</span>
                <span className="mt-0.5 block text-xs text-stone">
                  Started <DateTime date={incident.startedAt} />
                  {active && incident.acknowledgedAt && <span className="text-kin">, acknowledged</span>}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
