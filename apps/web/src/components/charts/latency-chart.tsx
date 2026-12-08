"use client";

import { regionById } from "@kagewatch/core";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/cn";
import { formatLatency } from "@/lib/format";
import { REGION_COLORS } from "@/lib/region-colors";

export type LatencyDatum = { bucket: number; byRegion: Record<string, number> };

const label = (region: string) => regionById(region)?.city ?? region;

function timeLabel(bucket: number, daily: boolean) {
  return new Date(bucket).toLocaleString(
    [],
    daily ? { month: "short", day: "numeric" } : { hour: "2-digit", minute: "2-digit" },
  );
}

/**
 * Average response time per region. The legend toggles series, and the same
 * numbers are available as a table.
 */
export function LatencyChart({ points, regions, daily }: { points: LatencyDatum[]; regions: string[]; daily: boolean }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [table, setTable] = useState(false);
  const data = points.map((p) => ({ bucket: p.bucket, ...p.byRegion }));
  const measured = points.filter((p) => Object.keys(p.byRegion).length > 0);
  // With only a few readings a line would be invisible, so mark each one.
  const sparse = measured.length < 12;

  if (measured.length === 0) {
    return <p className="grid h-64 place-items-center text-sm text-stone">No response times in this period yet.</p>;
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-1">
          {regions.map((region) => (
            <li key={region}>
              <button
                type="button"
                aria-pressed={!hidden.has(region)}
                onClick={() =>
                  setHidden((current) => {
                    const next = new Set(current);
                    if (!next.delete(region)) next.add(region);
                    return next;
                  })
                }
                className={cn(
                  "inline-flex items-center gap-2 rounded-control px-2 py-1 text-xs text-mist transition-opacity hover:bg-night-2",
                  hidden.has(region) && "opacity-40",
                )}
              >
                <span className="h-0.5 w-4 rounded-full" style={{ background: REGION_COLORS[region] }} />
                {label(region)}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setTable((t) => !t)} className="text-xs text-stone underline underline-offset-4 hover:text-washi">
          {table ? "Show chart" : "Show as table"}
        </button>
      </div>

      {table ? (
        <div className="h-64 overflow-auto">
          <table className="tabular w-full text-left text-xs">
            <thead className="sticky top-0 bg-night text-stone">
              <tr>
                <th className="py-1.5 font-medium">Time</th>
                {regions.map((r) => (
                  <th key={r} className="py-1.5 text-right font-medium">
                    {label(r)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {measured.toReversed().map((p) => (
                <tr key={p.bucket} className="border-t border-line">
                  <td className="py-1.5 text-mist">{new Date(p.bucket).toLocaleString()}</td>
                  {regions.map((r) => (
                    <td key={r} className="py-1.5 text-right">
                      {p.byRegion[r] === undefined ? "" : formatLatency(p.byRegion[r])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 256 }}>
            <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--color-line)" />
              <XAxis
                dataKey="bucket"
                tickFormatter={(v: number) => timeLabel(v, daily)}
                tick={{ fill: "var(--color-stone)", fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: "var(--color-line-strong)" }}
                minTickGap={48}
              />
              <YAxis
                width={56}
                tickFormatter={(v: number) => `${v} ms`}
                tick={{ fill: "var(--color-stone)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ stroke: "var(--color-line-strong)" }}
                content={({ active, payload, label: at }) =>
                  active && payload?.length ? (
                    <div className="tabular rounded-control border border-line-strong bg-sumi px-3 py-2 text-xs shadow-xl">
                      <p className="mb-1 text-stone">{new Date(Number(at)).toLocaleString()}</p>
                      {payload.map((item) => (
                        <p key={String(item.dataKey)} className="flex items-center gap-2">
                          <span className="size-2 rounded-full" style={{ background: item.color }} />
                          <span className="text-mist">{label(String(item.dataKey))}</span>
                          <span className="ml-auto pl-4 font-medium">{formatLatency(Number(item.value))}</span>
                        </p>
                      ))}
                    </div>
                  ) : null
                }
              />
              {regions.map((region) => (
                <Line
                  key={region}
                  type="monotone"
                  dataKey={region}
                  hide={hidden.has(region)}
                  stroke={REGION_COLORS[region]}
                  strokeWidth={2}
                  dot={sparse ? { r: 4, fill: REGION_COLORS[region], strokeWidth: 0 } : false}
                  activeDot={{ r: 4, stroke: "var(--color-night)", strokeWidth: 2 }}
                  connectNulls
                  animationDuration={700}
                  isAnimationActive="auto"
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
