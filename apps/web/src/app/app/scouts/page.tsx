import type { Metadata } from "next";
import { Relative } from "@/components/app/time";
import { Lantern, type DisplayStatus } from "@/components/status/status";
import { EmptyState, PageHeader, Panel, StatStrip } from "@/components/ui/page";
import { cn } from "@/lib/cn";
import { listScouts } from "@/server/services/scouts";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Scouts" };

const LIGHT: Record<"online" | "offline" | "stopped", DisplayStatus> = { online: "up", offline: "down", stopped: "paused" };

export default async function ScoutsPage() {
  const viewer = await requireViewer();
  const { regions, workers } = await listScouts(viewer);
  const online = workers.filter((w) => w.state === "online");

  const posts = regions.map((region) => {
    const serving = online.filter((w) => w.regions.includes(region.id));
    return {
      ...region,
      scouts: serving.length,
      remote: serving.some((w) => w.probeMode[region.id] === "remote"),
    };
  });
  const staffed = posts.filter((p) => p.scouts > 0);

  return (
    <>
      <PageHeader
        title="Scouts"
        description="The workers that carry out checks. Each reports a heartbeat every few seconds; one that goes silent for 20 seconds is marked offline and its unfinished work passes to another."
      />
      <StatStrip
        stats={[
          { label: "Workers online", value: online.length },
          { label: "Regions staffed", value: `${staffed.length} of ${posts.length}` },
          { label: "Checks completed by them", value: online.reduce((n, w) => n + w.jobsCompleted, 0).toLocaleString("en") },
        ]}
      />

      <ul className="mt-4 grid gap-px overflow-hidden rounded-panel border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
        {posts.map((post) => (
          <li key={post.id} className={cn("bg-night p-5", post.scouts === 0 && "opacity-55")}>
            <p className="flex items-center gap-2.5 font-display text-lg font-bold">
              <Lantern status={post.scouts ? "up" : "paused"} />
              {post.city}
            </p>
            <p className="mt-1 text-sm text-mist">
              {post.scouts === 0
                ? "No scout deployed"
                : `${post.scouts} ${post.scouts === 1 ? "scout" : "scouts"} on duty`}
            </p>
            {post.scouts > 0 && (
              <p className="mt-2 text-xs text-stone">
                {post.remote
                  ? "Requests leave from a probe function in this region."
                  : "Requests leave from the worker's own network, wherever it is hosted."}
              </p>
            )}
          </li>
        ))}
      </ul>

      <Panel title="Workers seen in the last day" flush className="mt-4">
        {workers.length ? (
          <div className="relative overflow-x-auto">
            <table className="tabular w-full min-w-[36rem] text-left text-sm">
              <thead className="text-xs text-stone">
                <tr className="border-b border-line">
                  <th className="px-5 py-2.5 font-medium">Worker</th>
                  <th className="px-3 py-2.5 font-medium">Duties</th>
                  <th className="px-3 py-2.5 text-right font-medium">Checks</th>
                  <th className="px-5 py-2.5 text-right font-medium">Heartbeat</th>
                </tr>
              </thead>
              <tbody>
                {workers.map((worker) => (
                  <tr key={worker.id} className="border-b border-line last:border-0">
                    <td className="px-5 py-3">
                      <span className="flex items-center gap-2.5">
                        <Lantern status={LIGHT[worker.state]} />
                        <span className="font-mono text-xs">{worker.id}</span>
                        <span className="text-xs text-stone">{worker.state}</span>
                      </span>
                    </td>
                    <td className="px-3 py-3 text-mist">
                      {worker.roles.join(", ")}
                      {worker.regions.length ? ` (${worker.regions.join(", ")})` : ""}
                    </td>
                    <td className="px-3 py-3 text-right">{worker.jobsCompleted.toLocaleString("en")}</td>
                    <td className="px-5 py-3 text-right text-mist">
                      <Relative date={worker.lastHeartbeatAt} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No scouts have reported in">Start the sentinel process to begin checking monitors.</EmptyState>
        )}
      </Panel>
    </>
  );
}
