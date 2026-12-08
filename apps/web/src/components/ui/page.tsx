import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function PageHeader({
  title,
  description,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mist">{description}</p>}
      </div>
      {children && <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Panel({
  title,
  action,
  children,
  className,
  flush = false,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Content runs to the panel edges, for lists. */
  flush?: boolean;
}) {
  return (
    <section className={cn("panel min-w-0", className)}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 className="text-sm font-semibold">{title}</h2>
          {action}
        </div>
      )}
      <div className={flush ? undefined : "p-5"}>{children}</div>
    </section>
  );
}

export function EmptyState({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("seigaiha flex flex-col items-center px-6 py-14 text-center", className)}>
      <p className="font-display text-xl font-bold">{title}</p>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-mist">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Facts in a ruled row. Not every number needs a card of its own. */
export function StatStrip({ stats }: { stats: { label: string; value: ReactNode; tone?: string; note?: string }[] }) {
  return (
    <dl className="panel flex flex-wrap gap-px overflow-hidden bg-line">
      {stats.map((stat) => (
        <div key={stat.label} className="grow basis-36 bg-night px-5 py-4">
          <dt className="text-[13px] text-stone">{stat.label}</dt>
          <dd className={cn("tabular mt-1 text-2xl font-semibold tracking-tight", stat.tone)}>{stat.value}</dd>
          {stat.note && <dd className="text-xs text-stone">{stat.note}</dd>}
        </div>
      ))}
    </dl>
  );
}
