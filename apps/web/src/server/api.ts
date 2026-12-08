import { ServiceError, enforceRateLimit, type Actor } from "./services/actor";
import { authenticateApiKey } from "./services/api-keys";

export const API_REQUESTS_PER_MINUTE = 120;

const STATUS = { forbidden: 403, not_found: 404, conflict: 409, invalid: 422, rate_limited: 429 } as const;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

const problem = (status: number, error: string, fields?: Record<string, string>) => json({ error, fields }, status);

/**
 * Authenticates a request by API key, applies its rate limit and runs the work
 * as that key. Authorization and validation stay in the services.
 */
export async function withApiKey(
  request: Request,
  dependencies: { db: Actor["db"]; encryptionKey: string; allowPrivateHosts: ReadonlySet<string> },
  work: (actor: Actor) => Promise<unknown>,
): Promise<Response> {
  const [scheme, key] = (request.headers.get("authorization") ?? "").split(" ");
  const { db, ...config } = dependencies;
  const actor = scheme?.toLowerCase() === "bearer" && key ? await authenticateApiKey(db, key, config) : null;
  if (!actor) return problem(401, "Send a valid API key as `Authorization: Bearer <key>`");

  try {
    await enforceRateLimit(actor, "api", API_REQUESTS_PER_MINUTE, 60);
    const result = await work(actor);
    return result === undefined ? new Response(null, { status: 204 }) : json(result);
  } catch (error) {
    if (error instanceof ServiceError) {
      return problem(STATUS[error.code], error.message, Object.keys(error.fields).length ? error.fields : undefined);
    }
    console.error("api request failed", (error as Error).message);
    return problem(500, "Something went wrong");
  }
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ServiceError("The body must be JSON", "invalid");
  }
}
