import { randomUUID } from "node:crypto";
import { createDatabase, invitations, memberships, organizations, user } from "@kagewatch/db";
import { createTestDatabase } from "@kagewatch/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { safeNext } from "../src/lib/safe-next";
import type { Actor } from "../src/server/services/actor";
import * as team from "../src/server/services/team";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let connection: ReturnType<typeof createDatabase>;

beforeAll(async () => {
  database = await createTestDatabase();
  connection = createDatabase(database.url);
});

afterAll(async () => {
  await connection.close();
  await database.drop();
});

async function person(name = "Mei") {
  const id = randomUUID();
  await connection.db.insert(user).values({ id, name, email: `${id}@acme.dev` });
  return id;
}

async function actor(role: Actor["role"] = "owner", organizationId?: string): Promise<Actor> {
  const { db } = connection;
  const org = organizationId ?? (await db.insert(organizations).values({ name: "Acme" }).returning())[0]!.id;
  const userId = await person();
  await db.insert(memberships).values({ organizationId: org, userId, role });
  return { db, organizationId: org, userId, role, encryptionKey: "", allowPrivateHosts: new Set() };
}

describe("invitations", () => {
  it("adds the person with the invited role, once", async () => {
    const owner = await actor();
    const { token } = await team.createInvitation(owner, "editor");
    const [row] = await owner.db.select().from(invitations).where(eq(invitations.organizationId, owner.organizationId));
    expect(row!.tokenHash).not.toContain(token);
    expect(await team.previewInvitation(owner.db, token)).toMatchObject({ role: "editor", workspace: "Acme" });

    const joiner = await person("Ren");
    await team.acceptInvitation(owner.db, joiner, token);
    expect(await team.listMembers(owner)).toContainEqual(expect.objectContaining({ userId: joiner, role: "editor" }));

    await expect(team.acceptInvitation(owner.db, await person(), token)).rejects.toMatchObject({ code: "not_found" });
    expect(await team.previewInvitation(owner.db, token)).toBeNull();
  });

  it("stays usable when an existing member opens it", async () => {
    const owner = await actor();
    const { token } = await team.createInvitation(owner, "viewer");
    await expect(team.acceptInvitation(owner.db, owner.userId, token)).rejects.toMatchObject({ code: "conflict" });
    expect(await team.previewInvitation(owner.db, token)).not.toBeNull();
    expect((await team.listMembers(owner))[0]!.role).toBe("owner");
  });

  it("refuses an expired link", async () => {
    const owner = await actor();
    const { token } = await team.createInvitation(owner, "viewer");
    await owner.db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) });
    await expect(team.acceptInvitation(owner.db, await person(), token)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("member management", () => {
  it("is for owners only, though anyone may leave", async () => {
    const owner = await actor();
    const editor = await actor("editor", owner.organizationId);
    const viewer = await actor("viewer", owner.organizationId);
    for (const attempt of [
      () => team.createInvitation(editor, "owner"),
      () => team.changeRole(editor, editor.userId, "owner"),
      () => team.removeMember(editor, viewer.userId),
      () => team.renameWorkspace(viewer, "Mine now"),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: "forbidden" });
    }
    expect(await team.listInvitations(editor)).toEqual([]);

    await team.removeMember(viewer, viewer.userId);
    expect(await team.listMembers(owner)).toHaveLength(2);
  });

  it("never leaves a workspace without an owner, even when two act at once", async () => {
    const first = await actor();
    const second = await actor("owner", first.organizationId);

    const outcomes = await Promise.allSettled([
      team.changeRole(first, second.userId, "viewer"),
      team.changeRole(second, first.userId, "viewer"),
    ]);
    expect(outcomes.map((o) => o.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await team.listMembers(first)).filter((m) => m.role === "owner")).toHaveLength(1);

    const solo = await actor();
    await expect(team.removeMember(solo, solo.userId)).rejects.toMatchObject({ code: "conflict" });
  });

  it("cannot touch another workspace's members or invitations", async () => {
    const owner = await actor();
    const outsider = await actor();
    await team.createInvitation(owner, "viewer");
    const [invitation] = await team.listInvitations(owner);

    await expect(team.removeMember(outsider, owner.userId)).rejects.toMatchObject({ code: "not_found" });
    await expect(team.changeRole(outsider, owner.userId, "viewer")).rejects.toMatchObject({ code: "not_found" });
    await expect(team.revokeInvitation(outsider, invitation!.id)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("post sign-in redirect", () => {
  it("keeps paths on this site", () => {
    expect(safeNext("/invite/abc_123")).toBe("/invite/abc_123");
  });

  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "/ok\n//evil", undefined])(
    "ignores %s",
    (value) => expect(safeNext(value)).toBe("/app"),
  );
});
