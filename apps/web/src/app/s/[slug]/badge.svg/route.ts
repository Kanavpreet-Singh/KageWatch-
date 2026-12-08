import { badgeSvg, overallState } from "@/lib/badge";
import { server } from "@/server";
import { getPublicStatus } from "@/server/services/status-pages";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const page = await getPublicStatus(server().db, (await params).slug);
  if (!page) return new Response("Not found", { status: 404 });

  return new Response(badgeSvg(overallState(page.components.map((c) => c.status))), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      // Cached briefly, so a popular README does not become a stream of queries.
      "cache-control": "public, max-age=60, s-maxage=60",
    },
  });
}
