import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StatusPageEditor } from "@/components/status-pages/editor";
import { PageHeader } from "@/components/ui/page";
import { server } from "@/server";
import { loadOr404 } from "@/server/load";
import { listMonitors } from "@/server/services/monitors";
import { getStatusPage } from "@/server/services/status-pages";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Edit status page" };

/** Handles both a new page (`/new`) and an existing one. */
export default async function StatusPageEditPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  if (viewer.role === "viewer") redirect("/app/status-pages");

  const { id } = await params;
  const existing = id === "new" ? null : await loadOr404(getStatusPage(viewer, id));
  const monitors = await listMonitors(viewer);

  return (
    <>
      <PageHeader title={existing ? existing.title : "New status page"} />
      <StatusPageEditor
        key={id}
        id={existing?.id ?? null}
        origin={server().env.appUrl}
        monitors={monitors.map((m) => ({ id: m.id, name: m.name }))}
        initial={
          existing
            ? {
                title: existing.title,
                slug: existing.slug,
                description: existing.description,
                published: existing.published,
                components: existing.components,
              }
            : { title: "", slug: "", description: null, published: false, components: [] }
        }
      />
    </>
  );
}
