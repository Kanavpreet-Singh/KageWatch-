import type { Metadata } from "next";
import { TeamSettings } from "@/components/team/team-settings";
import { PageHeader } from "@/components/ui/page";
import { listInvitations, listMembers } from "@/server/services/team";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const viewer = await requireViewer();
  const [members, invitations] = await Promise.all([listMembers(viewer), listInvitations(viewer)]);

  return (
    <>
      <PageHeader
        title="Team"
        description="Who stands watch with you. Owners manage people, editors manage monitoring, viewers can only look."
      />
      <TeamSettings
        workspace={viewer.organizationName}
        userId={viewer.userId}
        role={viewer.role}
        members={members}
        invitations={invitations}
      />
    </>
  );
}
