"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function IncidentFrequency({ data, daily }: { data: { bucket: number; count: number }[]; daily: boolean }) {
  const format = (v: number) =>
    new Date(v).toLocaleString([], daily ? { month: "short", day: "numeric" } : { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="h-48">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 192 }}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke="var(--color-line)" />
          <XAxis
            dataKey="bucket"
            tickFormatter={format}
            tick={{ fill: "var(--color-stone)", fontSize: 11 }}
            tickLine={false}
            axisLine={{ stroke: "var(--color-line-strong)" }}
            minTickGap={48}
          />
          <YAxis width={28} allowDecimals={false} tick={{ fill: "var(--color-stone)", fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ fill: "var(--color-night-2)" }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <div className="tabular rounded-control border border-line-strong bg-sumi px-3 py-2 text-xs">
                  <p className="text-stone">{new Date(Number(label)).toLocaleString()}</p>
                  <p className="font-medium">
                    {String(payload[0]!.value)} {Number(payload[0]!.value) === 1 ? "incident" : "incidents"} started
                  </p>
                </div>
              ) : null
            }
          />
          <Bar dataKey="count" fill="var(--color-shu)" radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
