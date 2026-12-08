import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LiveRefresh } from "@/components/app/live-refresh";
import { AppShell } from "@/components/app/shell";
import { activeIncidentCount } from "@/server/services/incidents";
import { monitorNames } from "@/server/services/monitors";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { robots: { index: false } };

export default async function AppLayout({ children }: { children: ReactNode }) {
  const viewer = await requireViewer();
  const [activeIncidents, monitors] = await Promise.all([activeIncidentCount(viewer), monitorNames(viewer)]);
  return (
    <AppShell
      user={viewer.user.name}
      workspace={viewer.organizationName}
      isDemo={viewer.isDemo}
      workspaces={{ current: viewer.organizationId, all: viewer.workspaces }}
      activeIncidents={activeIncidents}
      monitors={monitors}
      canWrite={viewer.role !== "viewer"}
    >
      <LiveRefresh />
      {children}
    </AppShell>
  );
}
