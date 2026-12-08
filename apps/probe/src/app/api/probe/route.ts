import { handleRemoteProbe } from "@kagewatch/probe";

export const dynamic = "force-dynamic";
/** The longest allowed check plus room for DNS and a cold start. */
export const maxDuration = 45;

export async function POST(request: Request) {
  const secret = process.env.PROBE_SHARED_SECRET;
  // Refuse to run open: without a strong secret this would be a public request relay.
  if (!secret || secret.length < 32) return new Response("Probe is not configured", { status: 503 });
  return handleRemoteProbe(request, secret);
}
