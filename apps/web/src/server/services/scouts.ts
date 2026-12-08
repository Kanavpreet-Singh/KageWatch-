import { REGION_IDS } from "@kagewatch/core";
import { regions, workers } from "@kagewatch/db";
import { desc } from "drizzle-orm";
import type { Actor } from "./actor";

export const OFFLINE_AFTER_MS = 20_000;

/** Infrastructure is shared by all workspaces and holds nothing private. */
export async function listScouts(actor: Actor) {
  const [all, list] = await Promise.all([
    actor.db.select().from(regions),
    actor.db.select().from(workers).orderBy(desc(workers.lastHeartbeatAt)).limit(50),
  ]);
  const now = Date.now();
  return {
    regions: all.sort((a, b) => REGION_IDS.indexOf(a.id as never) - REGION_IDS.indexOf(b.id as never)),
    workers: list.map((worker) => ({
      ...worker,
      state: worker.stoppedAt
        ? ("stopped" as const)
        : now - worker.lastHeartbeatAt.getTime() > OFFLINE_AFTER_MS
          ? ("offline" as const)
          : ("online" as const),
    })),
  };
}
