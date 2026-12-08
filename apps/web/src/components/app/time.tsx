"use client";

import { useEffect, useState } from "react";
import { formatDuration } from "@/lib/format";

/** Re-renders on an interval, and reports null until mounted in the browser. */
function useNow(intervalMs: number): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** "12s ago" or "in 40s", kept current. */
export function Relative({ date, empty = "Never" }: { date: Date | string | null; empty?: string }) {
  const now = useNow(1000);
  if (!date) return <>{empty}</>;
  const at = new Date(date);
  if (now === null) return <span className="inline-block min-w-12" />;
  const difference = at.getTime() - now;
  const text = Math.abs(difference) < 2000 ? "now" : formatDuration(Math.abs(difference));
  return (
    <time dateTime={at.toISOString()} title={at.toLocaleString()}>
      {text === "now" ? "now" : difference < 0 ? `${text} ago` : `in ${text}`}
    </time>
  );
}

/** A timestamp in the visitor's own time zone. */
export function DateTime({ date, seconds = false }: { date: Date | string; seconds?: boolean }) {
  const mounted = useNow(60_000) !== null;
  const at = new Date(date);
  return (
    <time dateTime={at.toISOString()}>
      {mounted
        ? at.toLocaleString([], {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            ...(seconds && { second: "2-digit" }),
          })
        : ""}
    </time>
  );
}

/** Elapsed time, ticking while there is no end. */
export function Duration({ from, to }: { from: Date | string; to: Date | string | null }) {
  const now = useNow(1000);
  const end = to ? new Date(to).getTime() : now;
  return <span className="tabular">{end === null ? "" : formatDuration(end - new Date(from).getTime())}</span>;
}
