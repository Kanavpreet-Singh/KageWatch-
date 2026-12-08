"use client";

import { motion, useMotionValueEvent, useScroll } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const links = [
  { href: "#command-center", label: "Dashboard" },
  { href: "#verification", label: "Verification" },
  { href: "#reliability", label: "Reliability" },
];

export function SiteHeader() {
  const { scrollY } = useScroll();
  const [solid, setSolid] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => setSolid(y > 40));

  return (
    <motion.header
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className={cn(
        "fixed inset-x-0 top-0 z-40 border-b transition-colors duration-300",
        solid ? "border-line bg-sumi/80 backdrop-blur-md" : "border-transparent",
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link href="/" aria-label="KageWatch home">
          <Logo />
        </Link>
        <nav aria-label="Sections" className="hidden gap-7 text-sm text-mist md:flex">
          {links.map((link) => (
            <a key={link.href} href={link.href} className="transition-colors hover:text-washi">
              {link.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button asChild size="sm" className="max-sm:hidden">
            <Link href="/demo">Live demo</Link>
          </Button>
        </div>
      </div>
    </motion.header>
  );
}
