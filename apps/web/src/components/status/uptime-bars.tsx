"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { formatPercent } from "@/lib/format";
import { STATUS_META, type DisplayStatus } from "./status";

export type UptimeSlot = {
  /** Either a ready-made label or the start of the time bucket. */
  label?: string;
  bucket?: number;
  rounds: number;
  downRounds: number;
  degradedRounds: number;
};

export function slotStatus(slot: UptimeSlot): DisplayStatus {
  if (slot.rounds === 0) return "paused";
  if (slot.downRounds > 0) return "down";
  if (slot.degradedRounds > 0) return "degraded";
  return "up";
}

/**
 * Availability history, one stroke per time slot, with a readout for the slot
 * under the pointer. Height as well as colour marks trouble.
 */
export function UptimeBars({ slots, className }: { slots: UptimeSlot[]; className?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const slot = active === null ? null : slots[active];

  const total = slots.reduce((n, s) => n + s.rounds, 0);
  const down = slots.reduce((n, s) => n + s.downRounds, 0);
  const summary = total === 0 ? "No checks yet" : `${formatPercent(1 - down / total)} available`;

  return (
    <div className={className}>
      <div
        className="flex h-7 items-end gap-px"
        role="img"
        aria-label={`Availability history: ${summary}`}
        onPointerLeave={() => setActive(null)}
      >
        {slots.map((s, i) => {
          const status = slotStatus(s);
          return (
            <span key={s.bucket ?? s.label} className="flex h-full flex-1 items-end" onPointerEnter={() => setActive(i)}>
              <span
                className={cn(
                  "w-full rounded-[1px] transition-[height,opacity] duration-200",
                  STATUS_META[status].bg,
                  status === "down" ? "h-full" : status === "degraded" ? "h-[82%]" : "h-[68%]",
                  // No data: short and faint, so it never reads as a result.
                  s.rounds === 0 && "h-[34%] opacity-60",
                  status === "up" && "opacity-70",
                  active === i && "h-full opacity-100",
                )}
              />
            </span>
          );
        })}
      </div>
      <p className="tabular mt-1.5 h-4 truncate text-xs text-stone">
        {slot
          ? `${slot.label ?? new Date(slot.bucket!).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}: ${
              slot.rounds === 0
                ? "no checks"
                : `${slot.rounds} checks, ${slot.downRounds} down, ${slot.degradedRounds} degraded`
            }`
          : summary}
      </p>
    </div>
  );
}
