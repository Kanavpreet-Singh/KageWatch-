import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MonitorForm } from "@/components/monitors/monitor-form";
import { NEW_MONITOR } from "@/components/monitors/defaults";
import { PageHeader } from "@/components/ui/page";
import { liveRegions } from "@/server/services/monitors";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Add a monitor" };

export default async function NewMonitorPage() {
  const viewer = await requireViewer();
  if (viewer.role === "viewer") redirect("/app/monitors");
  const live = await liveRegions(viewer);

  return (
    <>
      <PageHeader title="Add a monitor" />
      <MonitorForm
        initial={{ ...NEW_MONITOR, regions: live.length ? (live.slice(0, 3) as never) : ["iad"] }}
        liveRegions={live}
        allowPrivateHosts={[...viewer.allowPrivateHosts]}
      />
    </>
  );
}
