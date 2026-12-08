import { server } from "@/server";
import { readJson, withApiKey } from "@/server/api";
import { api } from "@/server/api-resources";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const dependencies = () => {
  const { db, env } = server();
  return { db, encryptionKey: env.encryptionKey, allowPrivateHosts: env.allowPrivateHosts };
};

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  return withApiKey(request, dependencies(), (actor) => api.getMonitor(actor, id));
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  return withApiKey(request, dependencies(), async (actor) => api.updateMonitor(actor, id, await readJson(request)));
}

export async function DELETE(request: Request, { params }: Context) {
  const { id } = await params;
  return withApiKey(request, dependencies(), (actor) => api.deleteMonitor(actor, id));
}
