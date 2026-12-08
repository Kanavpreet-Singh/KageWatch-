import { invitations, memberships, organizations, user, type Database, type Transaction } from "@kagewatch/db";
import { and, asc, desc, eq, gt, isNull } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { ServiceError, assertOwner, enforceRateLimit, isUuid, notFound, type Actor } from "./actor";
import { record, userName } from "./activity";

export const INVITATION_DAYS = 7;
export const MAX_MEMBERS = 25;

const roleSchema = z.enum(["owner", "editor", "viewer"], "Choose a role");
const nameSchema = z.string().trim().min(1, "Name the workspace").max(60);

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new ServiceError(parsed.error.issues[0]!.message, "invalid");
}

export function listMembers(actor: Actor) {
  return actor.db
    .select({ userId: user.id, name: user.name, email: user.email, role: memberships.role, joinedAt: memberships.createdAt })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.organizationId, actor.organizationId))
    .orderBy(asc(memberships.createdAt));
}

export async function renameWorkspace(actor: Actor, name: unknown) {
  assertOwner(actor);
  const next = parse(nameSchema, name);
  await actor.db.update(organizations).set({ name: next }).where(eq(organizations.id, actor.organizationId));
  await record(actor, "renamed the workspace to", next);
}

const membershipOf = (actor: Actor, userId: string) =>
  and(eq(memberships.organizationId, actor.organizationId), eq(memberships.userId, userId));

/**
 * Applies a membership change and refuses it if no owner would remain. The
 * workspace row is locked so two owners cannot demote each other at once.
 */
async function changeMembership(actor: Actor, userId: string, change: (tx: Transaction) => Promise<unknown>) {
  await actor.db.transaction(async (tx) => {
    await tx.select().from(organizations).where(eq(organizations.id, actor.organizationId)).for("update");
    const [target] = await tx.select().from(memberships).where(membershipOf(actor, userId));
    if (!target) notFound("Member");

    await change(tx);

    const owners = await tx.$count(
      memberships,
      and(eq(memberships.organizationId, actor.organizationId), eq(memberships.role, "owner")),
    );
    if (owners === 0) throw new ServiceError("A workspace needs at least one owner", "conflict");
  });
}

export async function changeRole(actor: Actor, userId: string, role: unknown) {
  assertOwner(actor);
  const next = parse(roleSchema, role);
  await changeMembership(actor, userId, (tx) => tx.update(memberships).set({ role: next }).where(membershipOf(actor, userId)));
  await record(actor, `made ${await userName(actor.db, userId)} ${next === "viewer" ? "a viewer" : `an ${next}`}`);
}

/** Owners can remove anyone; everyone can remove themselves. */
export async function removeMember(actor: Actor, userId: string) {
  if (userId !== actor.userId) assertOwner(actor);
  await changeMembership(actor, userId, (tx) => tx.delete(memberships).where(membershipOf(actor, userId)));
  if (userId === actor.userId) await record(actor, "left the workspace");
  else await record(actor, "removed", await userName(actor.db, userId));
}

export async function createInvitation(actor: Actor, role: unknown): Promise<{ token: string }> {
  assertOwner(actor);
  const as = parse(roleSchema, role);
  await enforceRateLimit(actor, "team.invite", 20, 3600);

  const members = await actor.db.$count(memberships, eq(memberships.organizationId, actor.organizationId));
  if (members >= MAX_MEMBERS) throw new ServiceError(`A workspace can hold ${MAX_MEMBERS} members`, "conflict");

  const token = randomBytes(24).toString("base64url");
  await actor.db.insert(invitations).values({
    organizationId: actor.organizationId,
    role: as,
    tokenHash: hashToken(token),
    createdBy: actor.userId,
    expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000),
  });
  await record(actor, `created an invitation for ${as === "viewer" ? "a viewer" : `an ${as}`}`);
  return { token };
}

const usable = () => and(isNull(invitations.acceptedAt), gt(invitations.expiresAt, new Date()));

export async function listInvitations(actor: Actor) {
  if (actor.role !== "owner") return [];
  return actor.db
    .select({ id: invitations.id, role: invitations.role, createdAt: invitations.createdAt, expiresAt: invitations.expiresAt })
    .from(invitations)
    .where(and(eq(invitations.organizationId, actor.organizationId), usable()))
    .orderBy(desc(invitations.createdAt));
}

export async function revokeInvitation(actor: Actor, id: string) {
  assertOwner(actor);
  if (!isUuid(id)) notFound("Invitation");
  const deleted = await actor.db
    .delete(invitations)
    .where(and(eq(invitations.id, id), eq(invitations.organizationId, actor.organizationId)))
    .returning({ id: invitations.id });
  if (deleted.length === 0) notFound("Invitation");
  await record(actor, "revoked an invitation");
}

/** What an invitation link offers, or null if it cannot be used. */
export async function previewInvitation(db: Database, token: string) {
  const [found] = await db
    .select({ organizationId: organizations.id, workspace: organizations.name, role: invitations.role, invitedBy: user.name })
    .from(invitations)
    .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
    .innerJoin(user, eq(user.id, invitations.createdBy))
    .where(and(eq(invitations.tokenHash, hashToken(token)), usable()));
  return found ?? null;
}

export async function acceptInvitation(db: Database, userId: string, token: string): Promise<{ organizationId: string }> {
  const joined = await db.transaction(async (tx) => {
    // Claiming the row is what makes the link single use.
    const [claimed] = await tx
      .update(invitations)
      .set({ acceptedAt: new Date() })
      .where(and(eq(invitations.tokenHash, hashToken(token)), usable()))
      .returning();
    if (!claimed) throw new ServiceError("This invitation has expired or was already used", "not_found");

    const added = await tx
      .insert(memberships)
      .values({ organizationId: claimed.organizationId, userId, role: claimed.role })
      .onConflictDoNothing()
      .returning();
    // Throwing rolls the claim back, so the link stays usable for someone else.
    if (added.length === 0) throw new ServiceError("You are already a member of this workspace", "conflict");

    return { organizationId: claimed.organizationId };
  });
  await record({ db, userId, organizationId: joined.organizationId }, "joined the workspace");
  return joined;
}
