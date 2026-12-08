"use client";

import { Switch as RadixSwitch } from "radix-ui";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export const controlClass = cn(
  "w-full rounded-control border border-line bg-sumi px-3 text-sm text-washi placeholder:text-stone/70",
  "transition-colors hover:border-line-strong focus:border-kin focus:outline-none focus:ring-2 focus:ring-kin/25",
  "aria-invalid:border-shu disabled:opacity-50",
);

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(controlClass, "h-10", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(controlClass, "min-h-24 py-2 font-mono", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(controlClass, "h-10", className)} {...props} />;
}

type ControlProps = { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string };

/** A labelled control with its hint or error wired up for screen readers. */
export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: ControlProps) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note ? `${id}-note` : undefined })}
      {note && (
        <p id={`${id}-note`} className={cn("mt-1.5 text-xs", error ? "text-shu" : "text-stone")}>
          {note}
        </p>
      )}
    </div>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <label htmlFor={id} className="text-sm">
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-xs text-stone">{hint}</span>}
      </label>
      <RadixSwitch.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        className="relative h-6 w-10 shrink-0 rounded-full border border-line-strong bg-sumi transition-colors data-[state=checked]:border-seiji data-[state=checked]:bg-seiji/25 disabled:opacity-50"
      >
        <RadixSwitch.Thumb className="block size-4 translate-x-1 rounded-full bg-stone transition-[translate,background-color] duration-200 data-[state=checked]:translate-x-5 data-[state=checked]:bg-seiji" />
      </RadixSwitch.Root>
    </div>
  );
}
