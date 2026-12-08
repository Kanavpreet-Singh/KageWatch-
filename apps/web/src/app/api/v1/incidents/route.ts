import { server } from "@/server";
import { withApiKey } from "@/server/api";
import { api } from "@/server/api-resources";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const { db, env } = server();
  const state = new URL(request.url).searchParams.get("state");
  return withApiKey(request, { db, encryptionKey: env.encryptionKey, allowPrivateHosts: env.allowPrivateHosts }, (actor) =>
    api.listIncidents(actor, state),
  );
}
