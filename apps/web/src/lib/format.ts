export function formatPercent(ratio: number | null): string {
  if (ratio === null || Number.isNaN(ratio)) return "No data";
  if (ratio >= 1) return "100%";
  // Truncate rather than round, so 99.999% is never shown as 100%.
  return `${(Math.floor(ratio * 10_000) / 100).toFixed(2)}%`;
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "No data";
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

export function formatInterval(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  if (seconds < 3600) return seconds === 60 ? "1 minute" : `${seconds / 60} minutes`;
  if (seconds < 86_400) return seconds === 3600 ? "1 hour" : `${seconds / 3600} hours`;
  return seconds === 86_400 ? "1 day" : `${seconds / 86_400} days`;
}

/** Merges neighbouring availability slots so a row of bars stays legible. */
export function compactSlots<T extends { bucket: number; rounds: number; downRounds: number; degradedRounds: number }>(
  slots: T[],
  target: number,
) {
  const size = Math.max(1, Math.ceil(slots.length / target));
  return Array.from({ length: Math.ceil(slots.length / size) }, (_, i) => {
    const group = slots.slice(i * size, (i + 1) * size);
    return {
      bucket: group[0]!.bucket,
      rounds: group.reduce((n, s) => n + s.rounds, 0),
      downRounds: group.reduce((n, s) => n + s.downRounds, 0),
      degradedRounds: group.reduce((n, s) => n + s.degradedRounds, 0),
    };
  });
}
