import { DRILL_CYCLE_MINUTES, DRILL_OUTAGE_MINUTES, drillIsDown } from "@/lib/drill";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ kind: string }> };

const headers = { "cache-control": "no-store" };

export async function GET(_request: Request, { params }: Context) {
  const { kind } = await params;

  if (kind === "steady") {
    return Response.json({ status: "healthy" }, { headers });
  }
  if (kind === "outage") {
    return drillIsDown(new Date())
      ? Response.json(
          { status: "drill", note: `Fails on purpose for ${DRILL_OUTAGE_MINUTES} of every ${DRILL_CYCLE_MINUTES} minutes` },
          { status: 503, headers },
        )
      : Response.json({ status: "healthy" }, { headers });
  }
  if (kind === "slow") {
    await new Promise((resolve) => setTimeout(resolve, 300 + Math.random() * 900));
    return Response.json({ status: "healthy" }, { headers });
  }
  return new Response("Unknown drill", { status: 404 });
}

/** A sink for the demo workspace's webhook channel. */
export async function POST(_request: Request, { params }: Context) {
  const { kind } = await params;
  return new Response(null, { status: kind === "hook" ? 204 : 404 });
}
