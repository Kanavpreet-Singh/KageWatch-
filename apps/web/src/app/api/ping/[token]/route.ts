import { server } from "@/server";
import { recordPing } from "@/server/services/heartbeats";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ token: string }> };

/** GET as well as POST, so `curl <url>` at the end of a cron line is enough. */
async function ping(_request: Request, { params }: Context) {
  const known = await recordPing(server().db, (await params).token);
  return new Response(known ? "ok\n" : "unknown\n", {
    status: known ? 200 : 404,
    headers: { "cache-control": "no-store" },
  });
}

export { ping as GET, ping as POST };
