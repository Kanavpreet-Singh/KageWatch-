import type { MonitorInput } from "@kagewatch/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HeartbeatForm } from "@/components/monitors/heartbeat-form";
import { MonitorForm } from "@/components/monitors/monitor-form";
import { PageHeader } from "@/components/ui/page";
import { loadOr404 } from "@/server/load";
import { getMonitor, liveRegions } from "@/server/services/monitors";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Edit monitor" };

export default async function EditMonitorPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (viewer.role === "viewer") redirect(`/app/monitors/${id}`);
  const monitor = await loadOr404(getMonitor(viewer, id));

  if (monitor.kind === "heartbeat") {
    return (
      <>
        <PageHeader title={`Edit ${monitor.name}`} />
        <HeartbeatForm
          key={monitor.id}
          id={monitor.id}
          initial={{ name: monitor.name, periodSeconds: monitor.intervalSeconds, graceSeconds: monitor.graceSeconds ?? 300 }}
        />
      </>
    );
  }

  const initial: MonitorInput = {
    name: monitor.name,
    url: monitor.url,
    method: monitor.method as MonitorInput["method"],
    headers: monitor.headers,
    body: monitor.body,
    intervalSeconds: monitor.intervalSeconds,
    timeoutMs: monitor.timeoutMs,
    expectedStatus: monitor.expectedStatus,
    bodyContains: monitor.bodyContains,
    followRedirects: monitor.followRedirects,
    degradedAfterMs: monitor.degradedAfterMs,
    failureThreshold: monitor.failureThreshold,
    recoveryThreshold: monitor.recoveryThreshold,
    regions: monitor.regions as MonitorInput["regions"],
  };

  return (
    <>
      <PageHeader title={`Edit ${monitor.name}`} />
      <MonitorForm
        // The form keeps its own state, so a refresh must not rebuild it.
        key={monitor.id}
        monitor={{ id: monitor.id, version: monitor.version }}
        initial={initial}
        liveRegions={await liveRegions(viewer)}
        allowPrivateHosts={[...viewer.allowPrivateHosts]}
      />
    </>
  );
}
