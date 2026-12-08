"use client";

import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { Lantern, STATUS_META, type DisplayStatus } from "@/components/status/status";
import { UptimeBars, type UptimeSlot } from "@/components/status/uptime-bars";
import { seeded } from "./scene/palette";

type Sample = { name: string; host: string; status: DisplayStatus; latency: number; seed: number; trouble: number[] };

const SAMPLES: Sample[] = [
  { name: "Checkout API", host: "api.example.shop/health", status: "up", latency: 142, seed: 3, trouble: [] },
  { name: "Storefront", host: "example.shop", status: "up", latency: 218, seed: 9, trouble: [11] },
  { name: "Search service", host: "search.example.shop/ping", status: "degraded", latency: 940, seed: 21, trouble: [33, 34] },
  { name: "Payment webhook", host: "hooks.example.shop/pay", status: "down", latency: 0, seed: 40, trouble: [38, 39] },
];

function slots(trouble: number[], status: DisplayStatus): UptimeSlot[] {
  return Array.from({ length: 40 }, (_, i) => ({
    label: `${40 - i}h ago`,
    rounds: 60,
    downRounds: trouble.includes(i) && status !== "degraded" ? 14 : 0,
    degradedRounds: trouble.includes(i) && status === "degraded" ? 9 : 0,
  }));
}

function Sparkline({ seed, status }: { seed: number; status: DisplayStatus }) {
  const random = seeded(seed);
  const points = Array.from({ length: 36 }, (_, i) => {
    const spike = status === "degraded" && i > 28 ? 14 : 0;
    return [i * 4, 26 - random() * 9 - spike] as const;
  });
  return (
    <svg viewBox="0 0 140 30" className="h-8 w-full" aria-hidden>
      <motion.path
        d={points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join(" ")}
        fill="none"
        stroke={STATUS_META[status].color}
        strokeWidth="1.4"
        strokeDasharray={status === "down" ? "3 4" : undefined}
        initial={{ pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 1.4, ease: "easeInOut" }}
      />
    </svg>
  );
}

export function CommandPreview() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 0.25"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [16, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.94, 1]);

  return (
    <div ref={ref} className="[perspective:1600px]">
      <motion.figure style={{ rotateX, scale, transformOrigin: "50% 0%" }} className="panel overflow-hidden">
        <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3 text-sm">
          <span className="font-medium">Monitors</span>
          <span className="text-stone">Sample data, shown to illustrate the dashboard</span>
        </figcaption>
        <ul className="divide-y divide-line">
          {SAMPLES.map((sample) => (
            <li
              key={sample.name}
              className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 px-5 py-4 transition-colors hover:bg-night-2 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.5fr)_9rem_5rem]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <Lantern status={sample.status} />
                <div className="min-w-0">
                  <p className="truncate font-medium">{sample.name}</p>
                  <p className="truncate font-mono text-xs text-stone">{sample.host}</p>
                </div>
              </div>
              <UptimeBars slots={slots(sample.trouble, sample.status)} className="max-md:order-last max-md:col-span-2" />
              <div className="max-md:hidden">
                <Sparkline seed={sample.seed} status={sample.status} />
              </div>
              <p className={`tabular text-right text-sm ${STATUS_META[sample.status].text}`}>
                {sample.status === "down" ? "Down" : `${sample.latency} ms`}
              </p>
            </li>
          ))}
        </ul>
      </motion.figure>
    </div>
  );
}
