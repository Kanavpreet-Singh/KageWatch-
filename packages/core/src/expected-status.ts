export type StatusRange = readonly [from: number, to: number];

/** Parses expressions such as "200-299, 301". Returns null if malformed. */
export function parseExpectedStatus(expression: string): StatusRange[] | null {
  const ranges: StatusRange[] = [];
  for (const part of expression.split(",")) {
    const match = /^\s*([1-5]\d\d)\s*(?:-\s*([1-5]\d\d)\s*)?$/.exec(part);
    if (!match) return null;
    const from = Number(match[1]);
    const to = Number(match[2] ?? match[1]);
    if (to < from) return null;
    ranges.push([from, to]);
  }
  return ranges.length > 0 ? ranges : null;
}

export function matchesStatus(expression: string, status: number): boolean {
  return parseExpectedStatus(expression)?.some(([from, to]) => status >= from && status <= to) ?? false;
}
