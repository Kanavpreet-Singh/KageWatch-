import "server-only";
import { memberships, organizations } from "@kagewatch/db";
import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { server } from "./index";
import type { Actor } from "./services/actor";

export type Viewer = Actor & {
  user: { id: string; name: string; email: string };
  organizationName: string;
  isDemo: boolean;
};

/** The signed-in user and the workspace they act in, resolved once per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  // Reading headers first marks the page as per-request before anything else runs.
  const requestHeaders = await headers();
  const { auth, db, env } = server();
  const current = await auth.api.getSession({ headers: requestHeaders });
  if (!current) return null;

  const [membership] = await db
    .select({ organizationId: organizations.id, name: organizations.name, role: memberships.role })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(eq(memberships.userId, current.user.id))
    .orderBy(asc(memberships.createdAt))
    .limit(1);
  if (!membership) return null;

  return {
    db,
    encryptionKey: env.encryptionKey,
    allowPrivateHosts: env.allowPrivateHosts,
    organizationId: membership.organizationId,
    organizationName: membership.name,
    role: membership.role,
    userId: current.user.id,
    user: { id: current.user.id, name: current.user.name, email: current.user.email },
    isDemo: current.user.email === env.demoEmail,
  };
});

export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  return viewer;
}
