import { regionById } from "@kagewatch/core";
import { formatLatency, formatPercent } from "@/lib/format";
import { REGION_COLORS } from "@/lib/region-colors";
import type { RegionStats } from "@/server/services/analytics";

/** Regional comparison: success rate and latency, with a bar for p95. */
export function RegionTable({ regions }: { regions: RegionStats[] }) {
  if (regions.length === 0) return <p className="px-5 py-8 text-center text-sm text-stone">No regional results yet.</p>;
  const slowest = Math.max(...regions.map((r) => r.p95 ?? 0), 1);

  return (
    <div className="relative overflow-x-auto">
      <table className="tabular w-full min-w-[30rem] text-left text-sm">
        <thead className="text-xs text-stone">
          <tr className="border-b border-line">
            <th className="px-5 py-2.5 font-medium">Region</th>
            <th className="px-3 py-2.5 text-right font-medium">Success</th>
            <th className="px-3 py-2.5 text-right font-medium">Median</th>
            <th className="px-3 py-2.5 text-right font-medium">95th percentile</th>
            <th className="w-1/4 px-5 py-2.5">
              <span className="sr-only">95th percentile compared</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {regions.map((r) => (
            <tr key={r.region} className="border-b border-line last:border-0">
              <th scope="row" className="px-5 py-3 font-medium">
                {regionById(r.region)?.city ?? r.region}
              </th>
              <td className="px-3 py-3 text-right">{formatPercent(r.checks ? 1 - r.failures / r.checks : null)}</td>
              <td className="px-3 py-3 text-right">{formatLatency(r.p50)}</td>
              <td className="px-3 py-3 text-right">{formatLatency(r.p95)}</td>
              <td className="px-5 py-3">
                <span
                  aria-hidden
                  className="block h-2 rounded-r-sm transition-[width] duration-500"
                  style={{ width: `${((r.p95 ?? 0) / slowest) * 100}%`, background: REGION_COLORS[r.region] }}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
