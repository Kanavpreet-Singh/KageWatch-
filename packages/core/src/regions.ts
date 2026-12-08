export const REGIONS = [
  { id: "iad", name: "US East", city: "Washington, D.C.", lat: 38.9, lon: -77.04 },
  { id: "fra", name: "Europe", city: "Frankfurt", lat: 50.11, lon: 8.68 },
  { id: "sin", name: "Asia Pacific", city: "Singapore", lat: 1.35, lon: 103.82 },
  { id: "hnd", name: "Japan", city: "Tokyo", lat: 35.68, lon: 139.69 },
  { id: "bom", name: "India", city: "Mumbai", lat: 19.08, lon: 72.88 },
  { id: "gru", name: "South America", city: "São Paulo", lat: -23.55, lon: -46.63 },
] as const;

export type RegionId = (typeof REGIONS)[number]["id"];

export const REGION_IDS = REGIONS.map((r) => r.id) as [RegionId, ...RegionId[]];

export function regionById(id: string) {
  return REGIONS.find((r) => r.id === id);
}
