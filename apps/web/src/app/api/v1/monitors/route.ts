import { server } from "@/server";
import { readJson, withApiKey } from "@/server/api";
import { api } from "@/server/api-resources";

export const dynamic = "force-dynamic";

const dependencies = () => {
  const { db, env } = server();
  return { db, encryptionKey: env.encryptionKey, allowPrivateHosts: env.allowPrivateHosts };
};

export function GET(request: Request) {
  return withApiKey(request, dependencies(), api.listMonitors);
}

export function POST(request: Request) {
  return withApiKey(request, dependencies(), async (actor) => api.createMonitor(actor, await readJson(request)));
}
