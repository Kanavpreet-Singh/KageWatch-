import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  ENCRYPTION_KEY: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(16),
  BETTER_AUTH_URL: z.string().optional(),
  /** Set by Vercel to the production hostname. */
  VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
  PROBE_ALLOW_PRIVATE_HOSTS: z.string().default(""),
  DEMO_EMAIL: z.string().default("demo@kagewatch.app"),
  /** The demo is offered only when this is set and the demo has been seeded. */
  DEMO_PASSWORD: z.string().optional(),
});

export type ServerEnv = ReturnType<typeof parseEnv>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env) {
  const env = schema.parse(source);
  const appUrl =
    env.BETTER_AUTH_URL ??
    (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
  return {
    databaseUrl: env.DATABASE_URL,
    encryptionKey: env.ENCRYPTION_KEY,
    authSecret: env.BETTER_AUTH_SECRET,
    appUrl,
    allowPrivateHosts: new Set(
      env.PROBE_ALLOW_PRIVATE_HOSTS.split(",")
        .map((h) => h.trim())
        .filter(Boolean),
    ),
    demoEmail: env.DEMO_EMAIL,
    demoPassword: env.DEMO_PASSWORD || null,
  };
}
