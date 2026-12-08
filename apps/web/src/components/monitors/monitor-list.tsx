"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { Input } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/page";
import { MonitorRows, type MonitorRow } from "./monitor-rows";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "down", label: "Down" },
  { value: "degraded", label: "Degraded" },
  { value: "up", label: "Operational" },
  { value: "paused", label: "Paused" },
] as const;

export function MonitorList({ rows }: { rows: MonitorRow[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["value"]>("all");
  const [query, setQuery] = useState("");

  const needle = query.trim().toLowerCase();
  const visible = rows.filter(
    (row) =>
      (filter === "all" || row.status === filter) &&
      (!needle || row.name.toLowerCase().includes(needle) || row.url.toLowerCase().includes(needle)),
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Filter by status"
          value={filter}
          onChange={setFilter}
          options={FILTERS.map((f) => ({
            ...f,
            label: f.value === "all" ? `All ${rows.length}` : f.label,
          }))}
        />
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-stone" aria-hidden />
          <Input
            type="search"
            aria-label="Search monitors"
            placeholder="Search by name or URL"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>
      <div className="panel overflow-hidden">
        {visible.length ? (
          <MonitorRows rows={visible} />
        ) : (
          <EmptyState title="No monitors match">Try another status or a shorter search.</EmptyState>
        )}
      </div>
    </>
  );
}
