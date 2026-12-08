import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { server } from "@/server";
import { previewInvitation } from "@/server/services/team";
import { getViewer } from "@/server/session";
import { accept } from "./actions";

export const metadata: Metadata = { title: "Invitation", robots: { index: false } };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> };

export default async function InvitePage({ params, searchParams }: Props) {
  const { token } = await params;
  const { error } = await searchParams;
  const viewer = await getViewer();
  const invitation = await previewInvitation(server().db, token);
  const next = encodeURIComponent(`/invite/${token}`);
  const member = viewer?.workspaces.some((w) => w.id === invitation?.organizationId);

  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center px-6 py-16">
      <Link href="/" className="mb-10">
        <Logo />
      </Link>
      {!invitation ? (
        <>
          <h1 className="font-display text-3xl font-bold">This invitation cannot be used</h1>
          <p className="mt-3 text-sm text-mist">It has expired, was revoked or was already accepted. Ask for a new link.</p>
          <Button asChild variant="outline" className="mt-6 self-start">
            <Link href="/app">Go to your workspace</Link>
          </Button>
        </>
      ) : (
        <>
          <h1 className="font-display text-3xl font-bold break-words">Join {invitation.workspace}</h1>
          <p className="mt-3 text-sm text-mist">
            {invitation.invitedBy} invited you to join as {invitation.role === "viewer" ? "a" : "an"} {invitation.role}.
          </p>
          {error && (
            <p role="alert" className="mt-5 rounded-control border border-shu/40 bg-shu/10 px-3 py-2 text-sm text-shu">
              {error === "member" ? "You are already a member of this workspace." : "The demo account cannot join workspaces."}
            </p>
          )}
          {member ? (
            <Button asChild className="mt-6 self-start">
              <Link href="/app">You are already a member. Open KageWatch</Link>
            </Button>
          ) : viewer && !viewer.isDemo ? (
            <form action={accept.bind(null, token)} className="mt-6">
              <Button type="submit" size="lg">
                Accept invitation
              </Button>
              <p className="mt-3 text-xs text-stone">Signed in as {viewer.user.email}</p>
            </form>
          ) : (
            <div className="mt-6 flex flex-wrap gap-2">
              <Button asChild size="lg">
                <Link href={`/sign-up?next=${next}`}>Create an account to join</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href={`/sign-in?next=${next}`}>Sign in</Link>
              </Button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
