import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LiveRefresh } from "@/components/app/live-refresh";
import { AppShell } from "@/components/app/shell";
import { activeIncidentCount } from "@/server/services/incidents";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { robots: { index: false } };

export default async function AppLayout({ children }: { children: ReactNode }) {
  const viewer = await requireViewer();
  return (
    <AppShell
      user={viewer.user.name}
      workspace={viewer.organizationName}
      isDemo={viewer.isDemo}
      workspaces={{ current: viewer.organizationId, all: viewer.workspaces }}
      activeIncidents={await activeIncidentCount(viewer)}
    >
      <LiveRefresh />
      {children}
    </AppShell>
  );
}
