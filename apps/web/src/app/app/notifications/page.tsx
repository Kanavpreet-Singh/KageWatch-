import type { Metadata } from "next";
import Link from "next/link";
import { Relative } from "@/components/app/time";
import { Channels } from "@/components/notifications/channels";
import { PageHeader, Panel } from "@/components/ui/page";
import { listChannels, listDeliveries } from "@/server/services/channels";
import { listMonitors } from "@/server/services/monitors";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Notifications" };

const TONE = { sent: "text-seiji", failed: "text-shu", pending: "text-kin", cancelled: "text-stone" };
const EVENT = { down: "Outage alert", recovery: "Recovery notice", test: "Test", certificate: "Certificate warning" };

export default async function NotificationsPage() {
  const viewer = await requireViewer();
  const [channels, deliveries, monitors] = await Promise.all([
    listChannels(viewer),
    listDeliveries(viewer),
    listMonitors(viewer),
  ]);

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Where word is sent. Failed deliveries are retried with increasing delays, six attempts in all."
      />
      <Channels
        channels={channels}
        monitors={monitors.map((m) => ({ id: m.id, name: m.name }))}
        canWrite={viewer.role !== "viewer"}
      />

      <Panel title="Recent deliveries" flush className="mt-4">
        {deliveries.length ? (
          <ul className="divide-y divide-line">
            {deliveries.map((d) => (
              <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <span className="min-w-0">
                  {d.incidentId ? (
                    <Link href={`/app/incidents/${d.incidentId}`} className="underline-offset-4 hover:underline">
                      {EVENT[d.event]}
                    </Link>
                  ) : (
                    EVENT[d.event]
                  )}{" "}
                  <span className="text-stone">to {d.channelName}</span>
                  {d.lastError && <span className="block text-xs text-shu">{d.lastError}</span>}
                </span>
                <span className="tabular text-xs text-stone">
                  <span className={TONE[d.status]}>{d.status}</span>
                  {d.attempts > 1 ? `, ${d.attempts} attempts` : ""}, <Relative date={d.createdAt} />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-stone">Nothing has been sent yet.</p>
        )}
      </Panel>
    </>
  );
}
