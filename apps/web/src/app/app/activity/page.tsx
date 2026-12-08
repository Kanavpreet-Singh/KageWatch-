import type { Metadata } from "next";
import { DateTime } from "@/components/app/time";
import { EmptyState, PageHeader, Panel } from "@/components/ui/page";
import { ACTIVITY_LIMIT, listActivity } from "@/server/services/activity";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Activity" };

export default async function ActivityPage() {
  const viewer = await requireViewer();
  const entries = await listActivity(viewer);

  return (
    <>
      <PageHeader
        title="Activity"
        description={`Changes people and API keys have made in this workspace. The latest ${ACTIVITY_LIMIT} are shown, and entries are kept for 90 days.`}
      />
      <Panel flush>
        {entries.length ? (
          <ul className="divide-y divide-line">
            {entries.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-3 text-sm">
                <p className="min-w-0 break-words text-mist">
                  <span className="font-semibold text-washi">{entry.actorName}</span> {entry.action}
                  {entry.subject && <span className="text-washi"> {entry.subject}</span>}
                </p>
                <span className="tabular text-xs text-stone">
                  <DateTime date={entry.createdAt} />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="Nothing has changed yet">Adding a monitor, inviting someone or editing a setting appears here.</EmptyState>
        )}
      </Panel>
    </>
  );
}
