"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useId } from "react";
import { cn } from "@/lib/cn";

type Option<T extends string> = { value: T; label: string; href?: string };

/** A row of choices with a pill that slides to the selected one. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange?: (value: T) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full min-w-0 overflow-x-auto rounded-control border border-line bg-night p-0.5">
      {options.map((option) => {
        const selected = option.value === value;
        const className = cn(
          "relative h-8 shrink-0 rounded-md px-2.5 text-[13px] sm:px-3 whitespace-nowrap transition-colors",
          "inline-flex items-center",
          selected ? "text-washi" : "text-stone hover:text-washi",
        );
        const content = (
          <>
            {selected && <motion.span layoutId={id} className="absolute inset-0 rounded-md bg-indigo" />}
            <span className="relative">{option.label}</span>
          </>
        );
        return option.href ? (
          <Link
            key={option.value}
            href={option.href}
            scroll={false}
            aria-current={selected ? "true" : undefined}
            className={className}
          >
            {content}
          </Link>
        ) : (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange?.(option.value)}
            className={className}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
