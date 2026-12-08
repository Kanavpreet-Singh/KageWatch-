import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MonitorList } from "@/components/monitors/monitor-list";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { monitorRows } from "@/server/services/overview";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Monitors" };

export default async function MonitorsPage() {
  const viewer = await requireViewer();
  const { rows } = await monitorRows(viewer);
  const add = viewer.role !== "viewer" && (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline">
        <Link href="/app/monitors/heartbeat">Add a heartbeat</Link>
      </Button>
      <Button asChild>
        <Link href="/app/monitors/new">
          <Plus className="size-4" /> Add a monitor
        </Link>
      </Button>
    </div>
  );

  return (
    <>
      <PageHeader title="Monitors" description="Every website and API under watch, with its last 24 hours.">
        {add}
      </PageHeader>
      {rows.length ? (
        <MonitorList rows={rows} />
      ) : (
        <EmptyState className="panel" title="Nothing under watch yet" action={add}>
          Add a website or an API endpoint to start collecting results.
        </EmptyState>
      )}
    </>
  );
}
