"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

/** Mounted afresh on navigation, which gives each page its entrance. */
export default function Template({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: "easeOut" }}>
      {children}
    </motion.div>
  );
}
