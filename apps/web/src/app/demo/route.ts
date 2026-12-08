import { NextResponse } from "next/server";
import { server } from "@/server";

export const dynamic = "force-dynamic";

/** Signs the visitor in to the shared, read-only demo workspace. */
export async function GET(request: Request) {
  const { auth, env } = server();
  const unavailable = () => NextResponse.redirect(new URL("/sign-up?demo=unavailable", request.url));
  if (!env.demoPassword) return unavailable();

  // Coming back to the demo should not create another session each time.
  const current = await auth.api.getSession({ headers: request.headers });
  if (current?.user.email === env.demoEmail) return NextResponse.redirect(new URL("/app", request.url));

  const signIn = await auth.api.signInEmail({
    body: { email: env.demoEmail, password: env.demoPassword },
    headers: request.headers,
    asResponse: true,
  });
  if (!signIn.ok) return unavailable();

  const response = NextResponse.redirect(new URL("/app", request.url));
  for (const cookie of signIn.headers.getSetCookie()) response.headers.append("set-cookie", cookie);
  return response;
}
