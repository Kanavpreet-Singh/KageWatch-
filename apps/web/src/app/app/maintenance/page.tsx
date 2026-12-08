import type { Metadata } from "next";
import { Maintenance } from "@/components/maintenance/maintenance";
import { PageHeader } from "@/components/ui/page";
import { listWindows } from "@/server/services/maintenance";
import { listMonitors } from "@/server/services/monitors";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Maintenance" };

export default async function MaintenancePage() {
  const viewer = await requireViewer();
  const [windows, monitors] = await Promise.all([listWindows(viewer), listMonitors(viewer)]);

  return (
    <>
      <PageHeader
        title="Maintenance"
        description="Announce planned work. Checks keep running, but failures open no incidents, send no alerts and do not count against uptime."
      />
      <Maintenance
        windows={windows}
        monitors={monitors.map((m) => ({ id: m.id, name: m.name }))}
        canWrite={viewer.role !== "viewer"}
      />
    </>
  );
}
