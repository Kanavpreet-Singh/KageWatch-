"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Dialog as RadixDialog } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

/** A centred dialog, or a drawer from the right when `side` is set. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  side = false,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  side?: boolean;
  children: ReactNode;
}) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <RadixDialog.Portal forceMount>
            <RadixDialog.Overlay asChild forceMount>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-50 bg-sumi/80 backdrop-blur-sm"
              />
            </RadixDialog.Overlay>
            <div
              className={cn(
                "pointer-events-none fixed inset-0 z-50 flex",
                side ? "justify-end" : "items-end justify-center sm:items-center sm:p-6",
              )}
            >
              <RadixDialog.Content asChild forceMount {...(!description && { "aria-describedby": undefined })}>
                <motion.div
                  initial={side ? { x: "100%" } : { opacity: 0, y: 24, scale: 0.98 }}
                  animate={side ? { x: 0 } : { opacity: 1, y: 0, scale: 1 }}
                  exit={side ? { x: "100%" } : { opacity: 0, y: 16, scale: 0.98 }}
                  className={cn(
                    "pointer-events-auto flex flex-col overflow-y-auto border-line-strong bg-night shadow-2xl shadow-black/60",
                    side
                      ? "h-full w-full max-w-md border-l p-6"
                      : "max-h-[90svh] w-full max-w-md rounded-t-xl border p-6 sm:rounded-xl",
                  )}
                >
                  <div className="mb-5 flex items-start justify-between gap-4">
                    <div>
                      <RadixDialog.Title className="font-display text-xl font-bold">{title}</RadixDialog.Title>
                      {description && (
                        <RadixDialog.Description className="mt-1 text-sm text-mist">{description}</RadixDialog.Description>
                      )}
                    </div>
                    <RadixDialog.Close asChild>
                      <Button variant="ghost" size="icon" aria-label="Close">
                        <X className="size-4" />
                      </Button>
                    </RadixDialog.Close>
                  </div>
                  {children}
                </motion.div>
              </RadixDialog.Content>
            </div>
          </RadixDialog.Portal>
        )}
      </AnimatePresence>
    </RadixDialog.Root>
  );
}
