"use client";

import { Check, Copy, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  changeRoleAction,
  createInvitationAction,
  removeMemberAction,
  renameWorkspaceAction,
  revokeInvitationAction,
} from "@/app/app/actions";
import { DateTime } from "@/components/app/time";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm";
import { Field, Input, Select } from "@/components/ui/field";
import { Panel } from "@/components/ui/page";
import type { ActionResult } from "@/lib/action";

type Role = "owner" | "editor" | "viewer";
type Member = { userId: string; name: string; email: string; role: Role };
type Invitation = { id: string; role: Role; expiresAt: Date };

const roleOptions = (
  <>
    <option value="owner">Owner</option>
    <option value="editor">Editor</option>
    <option value="viewer">Viewer</option>
  </>
);

export function TeamSettings({
  workspace,
  userId,
  role,
  members,
  invitations,
}: {
  workspace: string;
  userId: string;
  role: Role;
  members: Member[];
  invitations: Invitation[];
}) {
  const router = useRouter();
  const isOwner = role === "owner";
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(workspace);
  const [inviteRole, setInviteRole] = useState<Role>("editor");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const run = <T,>(action: () => Promise<ActionResult<T>>, success: string | null, then?: (data: T) => void) =>
    startTransition(async () => {
      const result = await action();
      if (!result.ok) return void toast.error(result.error);
      if (success) toast.success(success);
      then?.(result.data);
    });

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Panel title={`Members (${members.length})`} flush>
        <ul className="divide-y divide-line">
          {members.map((member) => {
            const self = member.userId === userId;
            return (
              <li key={member.userId} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-full border border-line-strong font-display text-sm">
                  {member.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {member.name}
                    {self && <span className="text-stone"> (you)</span>}
                  </span>
                  <span className="block truncate text-xs text-stone">{member.email}</span>
                </span>
                {isOwner ? (
                  <Select
                    aria-label={`Role of ${member.name}`}
                    value={member.role}
                    disabled={pending}
                    onChange={(e) => run(() => changeRoleAction(member.userId, e.target.value), "Role changed")}
                    className="h-8 w-28"
                  >
                    {roleOptions}
                  </Select>
                ) : (
                  <span className="text-sm text-mist capitalize">{member.role}</span>
                )}
                {(isOwner || self) && members.length > 1 && (
                  <ConfirmButton
                    label={self ? "Leave" : "Remove"}
                    title={self ? `Leave ${workspace}?` : `Remove ${member.name}?`}
                    description={
                      self ? "You will need a new invitation to come back." : "They lose access to this workspace immediately."
                    }
                    onConfirm={async () => {
                      const result = await removeMemberAction(member.userId);
                      if (!result.ok) return void toast.error(result.error);
                      toast.success(self ? "You left the workspace" : "Member removed");
                      if (self) router.push("/app");
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </Panel>

      <div className="space-y-4">
        {isOwner ? (
          <>
            <Panel title="Invite someone">
              <div className="flex items-end gap-2">
                <Field label="Join as" className="flex-1">
                  {(props) => (
                    <Select {...props} value={inviteRole} onChange={(e) => setInviteRole(e.target.value as Role)}>
                      {roleOptions}
                    </Select>
                  )}
                </Field>
                <Button
                  pending={pending}
                  onClick={() =>
                    run(
                      () => createInvitationAction(inviteRole),
                      null,
                      ({ token }) => {
                        setCopied(false);
                        setLink(`${window.location.origin}/invite/${token}`);
                      },
                    )
                  }
                >
                  <UserPlus className="size-4" /> Create link
                </Button>
              </div>
              {link && (
                <div className="mt-4 rounded-control border border-kin/40 bg-kin/10 p-3">
                  <p className="text-xs text-kin">
                    Send this link to one person. It works once, for seven days, and is not shown again.
                  </p>
                  <div className="mt-2 flex gap-2">
                    <Input
                      readOnly
                      value={link}
                      aria-label="Invitation link"
                      className="font-mono text-xs"
                      onFocus={(e) => e.target.select()}
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Copy link"
                      className="size-10"
                      onClick={async () => {
                        await navigator.clipboard.writeText(link);
                        setCopied(true);
                      }}
                    >
                      {copied ? <Check className="size-4 text-seiji" /> : <Copy className="size-4" />}
                    </Button>
                  </div>
                </div>
              )}
              {invitations.length > 0 && (
                <ul className="mt-4 divide-y divide-line border-t border-line">
                  {invitations.map((invitation) => (
                    <li key={invitation.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span>
                        <span className="capitalize">{invitation.role}</span> link
                        <span className="block text-xs text-stone">
                          expires <DateTime date={invitation.expiresAt} />
                        </span>
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={pending}
                        onClick={() => run(() => revokeInvitationAction(invitation.id), "Invitation revoked")}
                      >
                        Revoke
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Workspace">
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() => renameWorkspaceAction(name), "Workspace renamed");
                }}
              >
                <Field label="Name" className="flex-1">
                  {(props) => <Input {...props} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}
                </Field>
                <Button type="submit" variant="outline" pending={pending} disabled={name.trim() === workspace}>
                  Rename
                </Button>
              </form>
            </Panel>
          </>
        ) : (
          <Panel title="Your access">
            <p className="text-sm leading-relaxed text-mist">
              You are {role === "editor" ? "an editor" : "a viewer"} here. Ask an owner to invite people or change roles.
            </p>
          </Panel>
        )}
      </div>
    </div>
  );
}
