"use client";

import { ChevronRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { Lantern, STATUS_META, type DisplayStatus } from "@/components/status/status";
import { UptimeBars, type UptimeSlot } from "@/components/status/uptime-bars";
import { formatLatency } from "@/lib/format";

export type MonitorRow = {
  id: string;
  name: string;
  url: string;
  status: DisplayStatus;
  latencyMs: number | null;
  slots: UptimeSlot[];
};

export function MonitorRows({ rows }: { rows: MonitorRow[] }) {
  return (
    <ul className="divide-y divide-line">
      <AnimatePresence initial={false} mode="popLayout">
        {rows.map((row) => (
          <motion.li layout key={row.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Link
              href={`/app/monitors/${row.id}`}
              className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-3 px-5 py-4 transition-colors hover:bg-night-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_6rem_1rem]"
            >
              <span className="flex min-w-0 items-center gap-3">
                <Lantern status={row.status} />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{row.name}</span>
                  <span className="block truncate font-mono text-xs text-stone">{row.url.replace(/^https?:\/\//, "")}</span>
                </span>
              </span>
              <UptimeBars slots={row.slots} className="max-md:order-last max-md:col-span-2" />
              <span className="text-right">
                <span className="tabular block text-sm">
                  {row.status === "up" || row.status === "degraded" ? formatLatency(row.latencyMs) : ""}
                </span>
                <span className={`block text-xs ${STATUS_META[row.status].text}`}>{STATUS_META[row.status].label}</span>
              </span>
              <ChevronRight className="size-4 text-stone transition-transform group-hover:translate-x-1 max-md:hidden" aria-hidden />
            </Link>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}
