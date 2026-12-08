import { account, memberships, organizations, rateLimit, session, user, verification, type Database } from "@kagewatch/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import type { ServerEnv } from "./env";

/** Account endpoints that must not work for the shared demo user. */
const DEMO_LOCKED_PATHS = ["/change-password", "/change-email", "/update-user", "/delete-user", "/revoke-sessions", "/revoke-other-sessions", "/revoke-session"];

export function createAuth(db: Database, env: ServerEnv) {
  return betterAuth({
    secret: env.authSecret,
    baseURL: env.appUrl,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification, rateLimit },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 128 },
    session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
    // Stored in PostgreSQL so limits hold across serverless instances.
    rateLimit: {
      enabled: process.env.NODE_ENV === "production",
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 8 },
        "/sign-up/email": { window: 3600, max: 10 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (!DEMO_LOCKED_PATHS.includes(ctx.path)) return;
        const current = await getSessionFromCtx(ctx);
        if (current?.user.email === env.demoEmail) {
          throw new APIError("FORBIDDEN", { message: "The demo account cannot be changed" });
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // Every new account gets its own workspace.
          after: async (created) => {
            if (created.email === env.demoEmail) return;
            await db.transaction(async (tx) => {
              const [organization] = await tx
                .insert(organizations)
                .values({ name: `${created.name.split(" ")[0]}'s watchtower` })
                .returning();
              await tx
                .insert(memberships)
                .values({ organizationId: organization!.id, userId: created.id, role: "owner" });
            });
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}
