import "server-only";
import { createDatabase, type Database } from "@kagewatch/db";
import { createAuth } from "./auth-config";
import { parseEnv, type ServerEnv } from "./env";

type Server = { env: ServerEnv; db: Database; auth: ReturnType<typeof createAuth> };

const cache = globalThis as unknown as { __kagewatch?: Server };

/**
 * Created on first use rather than at import, so `next build` needs no secrets,
 * and kept on `globalThis` so development reloads do not leak connection pools.
 */
export function server(): Server {
  if (!cache.__kagewatch) {
    const env = parseEnv();
    const { db } = createDatabase(env.databaseUrl, { max: process.env.VERCEL ? 3 : 10 });
    cache.__kagewatch = { env, db, auth: createAuth(db, env) };
  }
  return cache.__kagewatch;
}
