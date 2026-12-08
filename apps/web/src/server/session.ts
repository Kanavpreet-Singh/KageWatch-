import "server-only";
import { memberships, organizations, type Database } from "@kagewatch/db";
import { asc, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { server } from "./index";
import type { Actor } from "./services/actor";

/** Which of the user's workspaces they are looking at. Checked against memberships on every use. */
const WORKSPACE_COOKIE = "kw_workspace";

export type Workspace = { id: string; name: string; role: Actor["role"] };

export type Viewer = Actor & {
  user: { id: string; name: string; email: string };
  organizationName: string;
  workspaces: Workspace[];
  isDemo: boolean;
};

function workspacesOf(db: Database, userId: string): Promise<Workspace[]> {
  return db
    .select({ id: organizations.id, name: organizations.name, role: memberships.role })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(eq(memberships.userId, userId))
    .orderBy(asc(memberships.createdAt));
}

export async function rememberWorkspace(organizationId: string) {
  (await cookies()).set(WORKSPACE_COOKIE, organizationId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

/** The signed-in user and the workspace they act in, resolved once per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  // Reading headers first marks the page as per-request before anything else runs.
  const requestHeaders = await headers();
  const { auth, db, env } = server();
  const current = await auth.api.getSession({ headers: requestHeaders });
  if (!current) return null;
  const isDemo = current.user.email === env.demoEmail;

  let workspaces = await workspacesOf(db, current.user.id);
  if (workspaces.length === 0 && !isDemo) {
    // They left or were removed from their last workspace, so give them a fresh one.
    await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(organizations)
        .values({ name: `${current.user.name.split(" ")[0]}'s watchtower` })
        .returning();
      await tx.insert(memberships).values({ organizationId: created!.id, userId: current.user.id, role: "owner" });
    });
    workspaces = await workspacesOf(db, current.user.id);
  }

  const chosen = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const workspace = workspaces.find((w) => w.id === chosen) ?? workspaces[0];
  if (!workspace) return null;

  return {
    db,
    encryptionKey: env.encryptionKey,
    allowPrivateHosts: env.allowPrivateHosts,
    organizationId: workspace.id,
    organizationName: workspace.name,
    role: workspace.role,
    workspaces,
    userId: current.user.id,
    user: { id: current.user.id, name: current.user.name, email: current.user.email },
    isDemo,
  };
});

export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  return viewer;
}
