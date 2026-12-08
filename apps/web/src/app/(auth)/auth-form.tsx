"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { createAuthClient } from "better-auth/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

const authClient = createAuthClient();

const email = z.email("Enter a valid email address");
const signInSchema = z.object({ name: z.string(), email, password: z.string().min(1, "Enter your password") });
const signUpSchema = z.object({
  name: z.string().trim().min(1, "Tell us your name").max(60),
  email,
  password: z.string().min(10, "Use at least 10 characters").max(128),
});

export function AuthForm({
  mode,
  demoUnavailable = false,
  next = "/app",
}: {
  mode: "sign-in" | "sign-up";
  demoUnavailable?: boolean;
  /** Already checked by `safeNext` on the server. */
  next?: string;
}) {
  const signingUp = mode === "sign-up";
  const carry = next === "/app" ? "" : `?next=${encodeURIComponent(next)}`;
  const router = useRouter();
  const [failure, setFailure] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(signingUp ? signUpSchema : signInSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    const { error } = signingUp
      ? await authClient.signUp.email(values)
      : await authClient.signIn.email({ email: values.email, password: values.password });
    if (error) {
      setFailure(
        error.status === 429
          ? "Too many attempts. Wait a minute and try again."
          : (error.message ?? "Something went wrong. Try again."),
      );
      return;
    }
    setLeaving(true);
    router.push(next);
    router.refresh();
  });

  return (
    <>
      <h1 className="font-display text-4xl font-bold">{signingUp ? "Create your workspace" : "Return to your post"}</h1>
      <p className="mt-3 text-sm text-mist">
        {signingUp ? "Free to use. Your first check runs within a minute." : "Sign in to see what your scouts have found."}
      </p>
      {demoUnavailable && (
        <p className="mt-5 rounded-control border border-kin/40 bg-kin/10 px-3 py-2 text-sm text-kin">
          The demo is not set up on this deployment. Create a workspace to try KageWatch.
        </p>
      )}

      <form onSubmit={submit} noValidate className="mt-8 space-y-4">
        {signingUp && (
          <Field label="Name" error={errors.name?.message}>
            {(props) => <Input {...props} {...register("name")} autoComplete="name" />}
          </Field>
        )}
        <Field label="Email" error={errors.email?.message}>
          {(props) => <Input {...props} {...register("email")} type="email" autoComplete="email" />}
        </Field>
        <Field label="Password" error={errors.password?.message} hint={signingUp ? "At least 10 characters" : undefined}>
          {(props) => (
            <Input
              {...props}
              {...register("password")}
              type="password"
              autoComplete={signingUp ? "new-password" : "current-password"}
            />
          )}
        </Field>
        {failure && (
          <p role="alert" className="rounded-control border border-shu/40 bg-shu/10 px-3 py-2 text-sm text-shu">
            {failure}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" pending={isSubmitting || leaving}>
          {signingUp ? "Create workspace" : "Sign in"}
        </Button>
      </form>

      <p className="mt-6 text-sm text-mist">
        {signingUp ? "Already have an account? " : "New to KageWatch? "}
        <Link href={`${signingUp ? "/sign-in" : "/sign-up"}${carry}`} className="text-washi underline underline-offset-4">
          {signingUp ? "Sign in" : "Create a workspace"}
        </Link>
      </p>
      <p className="mt-2 text-sm text-mist">
        Just looking?{" "}
        <a href="/demo" className="text-washi underline underline-offset-4">
          Open the read-only demo
        </a>
      </p>
    </>
  );
}
