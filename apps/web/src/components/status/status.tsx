import type { MonitorStatus } from "@kagewatch/core";
import { cn } from "@/lib/cn";

export type DisplayStatus = MonitorStatus | "paused" | "inconclusive" | "maintenance";

export const STATUS_META: Record<DisplayStatus, { label: string; text: string; bg: string; color: string }> = {
  up: { label: "Operational", text: "text-seiji", bg: "bg-seiji", color: "var(--color-seiji)" },
  degraded: { label: "Degraded", text: "text-kin", bg: "bg-kin", color: "var(--color-kin)" },
  down: { label: "Down", text: "text-shu", bg: "bg-shu", color: "var(--color-shu)" },
  pending: { label: "Awaiting first check", text: "text-stone", bg: "bg-stone", color: "var(--color-stone)" },
  paused: { label: "Paused", text: "text-stone", bg: "bg-line-strong", color: "var(--color-line-strong)" },
  maintenance: { label: "Maintenance", text: "text-mist", bg: "bg-mist", color: "var(--color-mist)" },
  inconclusive: { label: "Inconclusive", text: "text-stone", bg: "bg-stone", color: "var(--color-stone)" },
};

/** A status light. A failing target pulses so it is found without reading. */
export function Lantern({ status, className }: { status: DisplayStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <span className={cn("relative inline-flex size-2.5 shrink-0", className)} aria-hidden>
      {status === "down" && <span className={cn("absolute inset-0 animate-lantern rounded-full", meta.bg)} />}
      <span
        className={cn("relative size-full rounded-full transition-colors duration-500", meta.bg)}
        style={{ boxShadow: status === "paused" ? undefined : `0 0 10px ${meta.color}` }}
      />
    </span>
  );
}

export function StatusLabel({ status, className }: { status: DisplayStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm font-medium", meta.text, className)}>
      <Lantern status={status} />
      {meta.label}
    </span>
  );
}
