"use server";

import { redirect } from "next/navigation";
import { ServiceError } from "@/server/services/actor";
import { acceptInvitation } from "@/server/services/team";
import { rememberWorkspace, requireViewer } from "@/server/session";

export async function accept(token: string) {
  const viewer = await requireViewer();
  const page = `/invite/${encodeURIComponent(token)}`;
  // Everyone shares the demo login, so it must never gain access to a real workspace.
  if (viewer.isDemo) redirect(`${page}?error=demo`);

  let joined: string;
  try {
    joined = (await acceptInvitation(viewer.db, viewer.userId, String(token))).organizationId;
  } catch (error) {
    if (!(error instanceof ServiceError)) throw error;
    redirect(error.code === "conflict" ? `${page}?error=member` : page);
  }
  await rememberWorkspace(joined);
  redirect("/app");
}
