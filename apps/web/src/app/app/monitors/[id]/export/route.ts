import { ServiceError } from "@/server/services/actor";
import { availabilityCsv } from "@/server/services/objectives";
import { requireViewer } from "@/server/session";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  try {
    return new Response(await availabilityCsv(viewer, id), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="kagewatch-${id}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof ServiceError && error.code === "not_found") return new Response("Not found", { status: 404 });
    throw error;
  }
}
