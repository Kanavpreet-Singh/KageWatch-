import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { LiveRefresh } from "@/components/app/live-refresh";
import { DateTime, Duration } from "@/components/app/time";
import { Crest } from "@/components/brand/logo";
import { StatusLabel } from "@/components/status/status";
import { UptimeBars } from "@/components/status/uptime-bars";
import { cn } from "@/lib/cn";
import { server } from "@/server";
import { PUBLIC_HISTORY_DAYS, getPublicStatus } from "@/server/services/status-pages";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

const load = cache((slug: string) => getPublicStatus(server().db, slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await load((await params).slug);
  return page ? { title: page.title, description: page.description ?? undefined } : { title: "Status page" };
}

const day = (time: number) => new Date(time).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });

export default async function PublicStatusPage({ params }: Props) {
  const page = await load((await params).slug);
  if (!page) notFound();

  const down = page.components.filter((c) => c.status === "down").length;
  const degraded = page.components.filter((c) => c.status === "degraded").length;
  const overall = down
    ? { text: down === page.components.length ? "Major outage" : "Partial outage", tone: "border-shu/50 bg-shu/10 text-shu" }
    : degraded
      ? { text: "Some systems are degraded", tone: "border-kin/50 bg-kin/10 text-kin" }
      : { text: "All systems operational", tone: "border-seiji/40 bg-seiji/10 text-seiji" };

  return (
    <div className="min-h-svh">
      <LiveRefresh seconds={30} />
      <header className="relative overflow-hidden border-b border-line bg-[linear-gradient(to_bottom,#0b1120,#1b2947)]">
        <div className="absolute top-8 right-[12%] size-20 rounded-full bg-[linear-gradient(#f6efdc,#c9c4b6)] opacity-80 shadow-[0_0_80px_20px_rgba(238,232,218,0.12)] max-sm:size-12" />
        <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-16 w-full" aria-hidden>
          <path d="M0 20V12L12 6l9 7 14-10 11 11 13-6 12 8 15-12 14 9v7Z" fill="var(--color-sumi)" />
        </svg>
        <div className="relative mx-auto max-w-3xl px-5 pt-14 pb-24">
          <h1 className="font-display text-4xl font-bold sm:text-5xl">{page.title}</h1>
          {page.description && <p className="mt-3 max-w-xl text-mist">{page.description}</p>}
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-8">
        <p role="status" className={cn("rounded-panel border px-5 py-4 text-lg font-medium", overall.tone)}>
          {overall.text}
        </p>

        {page.maintenance.map((window) => (
          <section key={`${window.title}${window.startsAt.getTime()}`} className="panel mt-4 px-5 py-4">
            <h2 className="font-medium break-words">Planned maintenance: {window.title}</h2>
            <p className="mt-1 text-sm text-mist">
              <DateTime date={window.startsAt} /> to <DateTime date={window.endsAt} />
            </p>
            <p className="mt-0.5 text-xs text-stone">{window.components.join(", ")}</p>
          </section>
        ))}

        <ul className="panel mt-6 divide-y divide-line">
          {page.components.map((component) => (
            <li key={component.key} className="px-5 py-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-medium">{component.name}</h2>
                <StatusLabel status={component.status} />
              </div>
              <UptimeBars slots={component.days.map((d) => ({ ...d, label: day(d.day), bucket: d.day }))} />
              <p className="flex justify-between text-xs text-stone">
                <span>{PUBLIC_HISTORY_DAYS} days ago</span>
                <span>Today</span>
              </p>
            </li>
          ))}
          {page.components.length === 0 && <li className="px-5 py-8 text-center text-sm text-stone">No components listed.</li>}
        </ul>

        <h2 className="mt-12 mb-4 font-display text-2xl font-bold">Incidents in the last 14 days</h2>
        {page.incidents.length === 0 ? (
          <p className="text-sm text-mist">None to report.</p>
        ) : (
          <ul className="space-y-3">
            {page.incidents.map((incident) => (
              <li key={incident.id} className={cn("panel px-5 py-4", !incident.resolvedAt && "border-shu/40")}>
                <p className="font-medium">
                  {incident.component} {incident.resolvedAt ? "was unavailable" : "is unavailable"}
                </p>
                <p className="mt-1 text-sm text-mist">
                  <DateTime date={incident.startedAt} />
                  {incident.resolvedAt ? ", resolved after " : ", ongoing for "}
                  <Duration from={incident.startedAt} to={incident.resolvedAt} />
                </p>
                {incident.updates.length > 0 && (
                  <ul className="mt-3 space-y-2 border-l border-line-strong pl-4">
                    {incident.updates.map((update) => (
                      <li key={update.at.getTime()} className="text-sm">
                        <p className="break-words whitespace-pre-line">{update.message}</p>
                        <p className="text-xs text-stone">
                          <DateTime date={update.at} />
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>

      <footer className="border-t border-line py-8 text-center">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-stone hover:text-washi">
          <Crest className="size-5" /> Watched by KageWatch
        </Link>
      </footer>
    </div>
  );
}
