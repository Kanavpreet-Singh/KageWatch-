import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Create your workspace" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ demo?: string }> }) {
  const { demo } = await searchParams;
  return <AuthForm mode="sign-up" demoUnavailable={demo === "unavailable"} />;
}
