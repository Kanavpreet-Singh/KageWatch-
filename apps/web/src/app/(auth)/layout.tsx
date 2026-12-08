import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { Torii } from "@/components/landing/torii";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[1fr_1.1fr]">
      <main className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/" aria-label="KageWatch home" className="self-start">
          <Logo />
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</div>
      </main>
      <aside className="relative hidden overflow-hidden border-l border-line bg-[linear-gradient(to_bottom,#0b1120,#1c2a4a_55%,#4c3f5c_68%,#111729_68.4%,var(--color-sumi))] lg:block">
        <div className="absolute top-[14%] right-[18%] size-32 rounded-full bg-[linear-gradient(#f6efdc,#c9c4b6)] shadow-[0_0_120px_30px_rgba(238,232,218,0.14)]" />
        <Torii className="absolute bottom-[8%] left-1/2 w-[78%] max-w-xl -translate-x-1/2" />
        <p className="absolute top-[16%] left-12 max-w-[14ch] font-display text-3xl leading-snug">
          The gate is watched, even while you sleep.
        </p>
      </aside>
    </div>
  );
}
