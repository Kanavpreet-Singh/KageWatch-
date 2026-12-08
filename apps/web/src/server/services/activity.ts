import { activity, apiKeys, user } from "@kagewatch/db";
import { desc, eq } from "drizzle-orm";
import type { Actor } from "./actor";

type Who = Pick<Actor, "db" | "organizationId" | "userId">;

export const ACTIVITY_LIMIT = 100;

export async function userName(db: Actor["db"], userId: string): Promise<string> {
  const [row] = await db.select({ name: user.name }).from(user).where(eq(user.id, userId));
  return row?.name ?? "A team member";
}

async function actorName({ db, userId }: Who): Promise<string> {
  if (!userId.startsWith("key:")) return userName(db, userId);
  const [key] = await db.select({ name: apiKeys.name }).from(apiKeys).where(eq(apiKeys.id, userId.slice(4)));
  return `API key ${key?.name ?? ""}`.trim();
}

/**
 * Called after a change has been made. A failure to write the entry is logged,
 * not thrown: telling the user their change failed would be untrue.
 */
export async function record(who: Who, action: string, subject: string | null = null): Promise<void> {
  try {
    await who.db
      .insert(activity)
      .values({ organizationId: who.organizationId, actorName: await actorName(who), action, subject });
  } catch (error) {
    console.error("activity not recorded", action, (error as Error).message);
  }
}

export async function listActivity(actor: Actor) {
  return actor.db
    .select()
    .from(activity)
    .where(eq(activity.organizationId, actor.organizationId))
    .orderBy(desc(activity.createdAt))
    .limit(ACTIVITY_LIMIT);
}
