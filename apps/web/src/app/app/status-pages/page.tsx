import { ExternalLink, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { listStatusPages } from "@/server/services/status-pages";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Status pages" };

export default async function StatusPagesPage() {
  const viewer = await requireViewer();
  const pages = await listStatusPages(viewer);
  const canWrite = viewer.role !== "viewer";
  const add = canWrite && (
    <Button asChild>
      <Link href="/app/status-pages/new">
        <Plus className="size-4" /> New status page
      </Link>
    </Button>
  );

  return (
    <>
      <PageHeader title="Status pages" description="Public pages that tell your users how your services are doing.">
        {add}
      </PageHeader>
      {pages.length === 0 ? (
        <EmptyState className="panel" title="No public pages" action={add}>
          Choose which monitors to show and give them names your users will recognise.
        </EmptyState>
      ) : (
        <ul className="panel divide-y divide-line">
          {pages.map((page) => (
            <li key={page.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div>
                <p className="font-medium">{page.title}</p>
                <p className="text-xs text-stone">
                  /s/{page.slug}, {page.components} components, {page.published ? "published" : "draft"}
                </p>
              </div>
              <div className="flex gap-2">
                {page.published && (
                  <Button asChild variant="outline" size="sm">
                    <a href={`/s/${page.slug}`} target="_blank" rel="noreferrer">
                      <ExternalLink className="size-3.5" /> Open
                    </a>
                  </Button>
                )}
                {canWrite && (
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`/app/status-pages/${page.id}`}>Edit</Link>
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
