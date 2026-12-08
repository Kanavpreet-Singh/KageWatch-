import type { Metadata } from "next";
import { safeNext } from "@/lib/safe-next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Create your workspace" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ demo?: string; next?: string }> }) {
  const { demo, next } = await searchParams;
  return <AuthForm mode="sign-up" demoUnavailable={demo === "unavailable"} next={safeNext(next)} />;
}
