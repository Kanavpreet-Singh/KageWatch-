import type { Metadata } from "next";
import { IncidentList } from "@/components/incidents/incident-list";
import { EmptyState, PageHeader, Panel } from "@/components/ui/page";
import { listIncidents } from "@/server/services/incidents";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Incidents" };

export default async function IncidentsPage() {
  const viewer = await requireViewer();
  const [active, resolved] = await Promise.all([
    listIncidents(viewer, { state: "active" }),
    listIncidents(viewer, { state: "resolved", limit: 50 }),
  ]);

  return (
    <>
      <PageHeader
        title="Incidents"
        description="An incident opens when scouts agree, twice in a row, that something is down. It closes when recovery is confirmed the same way."
      />
      <div className="space-y-4">
        <Panel title={`Active (${active.length})`} flush className={active.length ? "border-shu/40" : undefined}>
          {active.length ? (
            <IncidentList incidents={active} />
          ) : (
            <EmptyState title="All quiet">No incident is open right now.</EmptyState>
          )}
        </Panel>
        <Panel title="Resolved" flush>
          {resolved.length ? (
            <IncidentList incidents={resolved} />
          ) : (
            <p className="px-5 py-8 text-center text-sm text-stone">Resolved incidents are kept here with their timelines.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
