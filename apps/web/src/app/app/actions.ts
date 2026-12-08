"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/action";
import { ServiceError } from "@/server/services/actor";
import * as apiKeys from "@/server/services/api-keys";
import * as channels from "@/server/services/channels";
import * as heartbeats from "@/server/services/heartbeats";
import * as incidents from "@/server/services/incidents";
import * as objectives from "@/server/services/objectives";
import * as maintenance from "@/server/services/maintenance";
import * as monitors from "@/server/services/monitors";
import * as statusPages from "@/server/services/status-pages";
import * as team from "@/server/services/team";
import { rememberWorkspace, requireViewer, type Viewer } from "@/server/session";

// Every argument here arrives from the network. The services validate input and
// scope each query to the viewer's workspace and role.
async function run<T>(work: (viewer: Viewer) => Promise<T>): Promise<ActionResult<T>> {
  const viewer = await requireViewer();
  try {
    const data = await work(viewer);
    revalidatePath("/app", "layout");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ServiceError) return { ok: false, error: error.message, fields: error.fields };
    console.error("action failed", (error as Error).message);
    return { ok: false, error: "Something went wrong. Try again.", fields: {} };
  }
}

export async function createMonitorAction(input: unknown) {
  return run((v) => monitors.createMonitor(v, input));
}
export async function updateMonitorAction(id: string, version: number, input: unknown) {
  return run((v) => monitors.updateMonitor(v, String(id), Number(version), input));
}
export async function setPausedAction(id: string, paused: boolean) {
  return run((v) => monitors.setPaused(v, String(id), paused === true));
}
export async function checkNowAction(id: string) {
  return run((v) => monitors.checkNow(v, String(id)));
}
export async function deleteMonitorAction(id: string) {
  return run((v) => monitors.deleteMonitor(v, String(id)));
}

export async function createChannelAction(input: { config: unknown; preferences: unknown }) {
  return run((v) => channels.createChannel(v, input));
}
export async function updateChannelAction(id: string, preferences: unknown) {
  return run((v) => channels.updateChannel(v, String(id), preferences));
}
export async function deleteChannelAction(id: string) {
  return run((v) => channels.deleteChannel(v, String(id)));
}
export async function testChannelAction(id: string) {
  return run((v) => channels.sendTest(v, String(id)));
}

export async function saveStatusPageAction(id: string | null, input: unknown) {
  return run((v) => statusPages.saveStatusPage(v, id === null ? null : String(id), input));
}
export async function deleteStatusPageAction(id: string) {
  return run((v) => statusPages.deleteStatusPage(v, String(id)));
}

export async function renameWorkspaceAction(name: string) {
  return run((v) => team.renameWorkspace(v, name));
}
export async function createInvitationAction(role: string) {
  return run((v) => team.createInvitation(v, role));
}
export async function revokeInvitationAction(id: string) {
  return run((v) => team.revokeInvitation(v, String(id)));
}
export async function changeRoleAction(userId: string, role: string) {
  return run((v) => team.changeRole(v, String(userId), role));
}
export async function removeMemberAction(userId: string) {
  return run((v) => team.removeMember(v, String(userId)));
}
export async function switchWorkspaceAction(organizationId: string) {
  return run(async (v) => {
    if (!v.workspaces.some((w) => w.id === organizationId)) throw new ServiceError("Workspace not found", "not_found");
    await rememberWorkspace(organizationId);
  });
}

export async function acknowledgeIncidentAction(id: string) {
  return run((v) => incidents.acknowledgeIncident(v, String(id)));
}
export async function addIncidentNoteAction(id: string, input: { message: string; public: boolean }) {
  return run((v) => incidents.addIncidentNote(v, String(id), input));
}

export async function scheduleWindowAction(input: unknown) {
  return run((v) => maintenance.scheduleWindow(v, input));
}
export async function endWindowAction(id: string) {
  return run((v) => maintenance.endWindow(v, String(id)));
}

export async function createApiKeyAction(input: { name: string; scope: string }) {
  return run((v) => apiKeys.createApiKey(v, input));
}
export async function revokeApiKeyAction(id: string) {
  return run((v) => apiKeys.revokeApiKey(v, String(id)));
}

export async function createHeartbeatAction(input: unknown) {
  return run((v) => heartbeats.createHeartbeat(v, input));
}
export async function updateHeartbeatAction(id: string, input: unknown) {
  return run((v) => heartbeats.updateHeartbeat(v, String(id), input));
}

export async function setObjectiveAction(id: string, target: number | null) {
  return run((v) => objectives.setObjective(v, String(id), target === null ? null : Number(target)));
}
