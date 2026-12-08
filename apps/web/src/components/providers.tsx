"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import { Toaster } from "sonner";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 380, damping: 36 }}>
      {children}
      <Toaster
        theme="dark"
        position="bottom-right"
        toastOptions={{
          style: {
            background: "var(--color-night-2)",
            border: "1px solid var(--color-line-strong)",
            color: "var(--color-washi)",
            borderRadius: "var(--radius-control)",
          },
        }}
      />
    </MotionConfig>
  );
}
