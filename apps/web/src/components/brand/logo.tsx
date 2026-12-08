import { cn } from "@/lib/cn";

/** The crest: a watchtower roof beneath a crescent moon, inside a family-crest ring. */
export function Crest({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden className={cn("size-8", className)}>
      <circle cx="24" cy="24" r="22" stroke="currentColor" strokeWidth="2" />
      <path d="M31.5 9.5a8 8 0 1 0 5.6 12.6 6.6 6.6 0 0 1-5.6-12.6Z" fill="var(--color-kin)" />
      <path d="M9 29c5-.6 9.6-3 12-7 2.4 4 7 6.4 12 7l-2.2 1.8H11.2L9 29Z" fill="currentColor" />
      <path d="M13.5 31.5h15v9.6h-15z" fill="currentColor" />
      <path d="M19 34h4v7.5h-4z" fill="var(--color-shu)" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Crest />
      <span className="font-display text-[1.3rem] leading-none font-bold tracking-tight">KageWatch</span>
    </span>
  );
}
