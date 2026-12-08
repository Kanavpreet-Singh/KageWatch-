import { workers } from "@kagewatch/db";
import type { Context, DatabaseContext } from "./context";

/**
 * Workers announce themselves in Redis, so scouts need no database access.
 * A scheduler copies the announcements into PostgreSQL for the dashboard.
 */

type Beat = {
  id: string;
  roles: string[];
  regions: string[];
  probeMode: Record<string, "local" | "remote">;
  jobsCompleted: number;
  startedAt: string;
  at: string;
  stoppedAt: string | null;
};

const key = (ctx: Context, id: string) => `${ctx.config.prefix}:worker:${id}`;

export async function beat(ctx: Context, startedAt: Date, jobsCompleted: number, stopping = false): Promise<void> {
  const now = new Date().toISOString();
  const value: Beat = {
    id: ctx.config.workerId,
    roles: [...ctx.config.roles],
    regions: ctx.config.scoutRegions,
    probeMode: Object.fromEntries(
      ctx.config.scoutRegions.map((r) => [r, ctx.config.remoteProbes.has(r) ? "remote" : "local"]),
    ),
    jobsCompleted,
    startedAt: startedAt.toISOString(),
    at: now,
    stoppedAt: stopping ? now : null,
  };
  await ctx.redis.set(key(ctx, value.id), JSON.stringify(value), "EX", 120);
}

export async function syncWorkers(ctx: DatabaseContext): Promise<void> {
  const keys: string[] = [];
  let cursor = "0";
  do {
    const [next, found] = await ctx.redis.scan(cursor, "MATCH", key(ctx, "*"), "COUNT", 100);
    cursor = next;
    keys.push(...found);
  } while (cursor !== "0");
  if (keys.length === 0) return;

  for (const raw of await ctx.redis.mget(keys)) {
    if (!raw) continue;
    const worker = JSON.parse(raw) as Beat;
    const row = {
      roles: worker.roles,
      regions: worker.regions,
      probeMode: worker.probeMode,
      jobsCompleted: worker.jobsCompleted,
      startedAt: new Date(worker.startedAt),
      lastHeartbeatAt: new Date(worker.at),
      stoppedAt: worker.stoppedAt ? new Date(worker.stoppedAt) : null,
    };
    await ctx.db
      .insert(workers)
      .values({ id: worker.id, ...row })
      .onConflictDoUpdate({ target: workers.id, set: row });
  }
}
