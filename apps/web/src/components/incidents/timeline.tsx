"use client";

import { regionById } from "@kagewatch/core";
import { motion } from "motion/react";
import { DateTime } from "@/components/app/time";
import { cn } from "@/lib/cn";

type Region = { region: string; ok: boolean; statusCode: number | null; failureReason: string | null };

export type TimelineEvent = { id: number; type: string; at: Date; data: Record<string, unknown> };

function describe(event: TimelineEvent): { title: string; tone: string; detail?: string } {
  const data = event.data as {
    channel?: string;
    event?: string;
    error?: string;
    attempts?: number;
    paused?: boolean;
    by?: string;
    message?: string;
    heartbeat?: boolean;
  };
  switch (event.type) {
    case "suspected":
      if (data.heartbeat) return { title: "A ping was due", tone: "bg-kin" };
      return { title: "First failed check", tone: "bg-kin", detail: "Not yet trusted. A confirmation check was scheduled." };
    case "opened":
      if (data.heartbeat) return { title: "Incident opened", tone: "bg-shu", detail: "The grace period passed in silence." };
      return { title: "Incident opened", tone: "bg-shu", detail: "The failure was confirmed." };
    case "regions_changed":
      return { title: "Regional picture changed", tone: "bg-kin" };
    case "recovering":
      return { title: "First healthy check", tone: "bg-kin", detail: "Waiting for confirmation before resolving." };
    case "resolved":
      return data.paused
        ? { title: "Closed because monitoring was paused", tone: "bg-stone" }
        : { title: "Incident resolved", tone: "bg-seiji", detail: "Recovery was confirmed." };
    case "notification_sent":
      return {
        title: `${data.event === "recovery" ? "Recovery" : "Outage"} alert delivered to ${data.channel}`,
        tone: "bg-stone",
        detail: data.attempts && data.attempts > 1 ? `After ${data.attempts} attempts` : undefined,
      };
    case "notification_failed":
      return { title: `Alert to ${data.channel} could not be delivered`, tone: "bg-shu", detail: data.error };
    case "acknowledged":
      return { title: `Acknowledged by ${data.by}`, tone: "bg-kin" };
    case "note":
      return { title: `Note from ${data.by}`, tone: "bg-mist", detail: data.message };
    case "update":
      return { title: `Public update from ${data.by}`, tone: "bg-washi", detail: data.message };
    default:
      return { title: event.type, tone: "bg-stone" };
  }
}

export function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <ol className="relative">
      <motion.span
        aria-hidden
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ duration: 0.8, ease: "easeOut" }}
        className="absolute top-2 bottom-2 left-[5px] w-px origin-top bg-line-strong"
      />
      {events.map((event, i) => {
        const { title, tone, detail } = describe(event);
        const regions = event.data.regions as Region[] | undefined;
        return (
          <motion.li
            key={event.id}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: Math.min(i * 0.07, 0.6) }}
            className="relative pb-6 pl-7 last:pb-0"
          >
            <span className={cn("absolute top-1.5 left-0 size-[11px] rounded-full ring-4 ring-night", tone)} />
            <p className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="font-medium">{title}</span>
              <span className="tabular text-xs text-stone">
                <DateTime date={event.at} seconds />
              </span>
            </p>
            {detail && <p className="mt-0.5 text-sm break-words whitespace-pre-line text-mist">{detail}</p>}
            {regions && regions.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {regions.map((r) => (
                  <li
                    key={r.region}
                    title={r.failureReason ?? undefined}
                    className={cn(
                      "rounded-control border px-2 py-1 text-xs",
                      r.ok ? "border-line text-mist" : "border-shu/40 bg-shu/10 text-shu",
                    )}
                  >
                    {regionById(r.region)?.city ?? r.region}: {r.ok ? `HTTP ${r.statusCode}` : (r.statusCode ?? "no response")}
                  </li>
                ))}
              </ul>
            )}
          </motion.li>
        );
      })}
    </ol>
  );
}
