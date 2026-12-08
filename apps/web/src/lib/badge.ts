import type { DisplayStatus } from "@/components/status/status";

const BADGE = {
  operational: { text: "operational", color: "#3f7f69" },
  degraded: { text: "degraded", color: "#9a7326" },
  outage: { text: "outage", color: "#c2431f" },
  maintenance: { text: "maintenance", color: "#4c5a78" },
  unknown: { text: "unknown", color: "#4a4f5c" },
};

/** The single word that sums up a status page's components, worst first. */
export function overallState(statuses: DisplayStatus[]): keyof typeof BADGE {
  if (statuses.includes("down")) return "outage";
  if (statuses.includes("degraded")) return "degraded";
  if (statuses.includes("maintenance")) return "maintenance";
  return statuses.includes("up") ? "operational" : "unknown";
}

/** A flat "status | word" badge. Nothing user supplied is placed in the markup. */
export function badgeSvg(state: keyof typeof BADGE): string {
  const { text, color } = BADGE[state];
  const label = 52;
  const value = Math.round(text.length * 6.6) + 16;
  const width = label + value;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="status: ${text}">
<title>status: ${text}</title>
<clipPath id="r"><rect width="${width}" height="20" rx="3"/></clipPath>
<g clip-path="url(#r)"><rect width="${label}" height="20" fill="#151e30"/><rect x="${label}" width="${value}" height="20" fill="${color}"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
<text x="${label / 2}" y="14">status</text><text x="${label + value / 2}" y="14">${text}</text>
</g></svg>`;
}
