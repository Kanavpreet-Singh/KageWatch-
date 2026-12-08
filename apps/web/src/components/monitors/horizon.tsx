"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { STATUS_META, type DisplayStatus } from "@/components/status/status";
import { cn } from "@/lib/cn";

type Post = { id: string; name: string; status: DisplayStatus };

/** Height of the ridge, in percent from the top, at horizontal position x (0 to 100). */
const ridge = (x: number) => 62 - Math.sin(x / 11) * 9 - Math.sin(x / 4.3 + 2) * 3.5;
const farRidge = (x: number) => 52 - Math.sin(x / 17 + 1) * 13 - Math.sin(x / 6) * 3;

const path = (height: (x: number) => number) =>
  `M0 100 ${Array.from({ length: 101 }, (_, x) => `L${x} ${height(x).toFixed(2)}`).join(" ")} L100 100 Z`;

/**
 * The watch at a glance: one lantern per monitor along the ridge. A failing
 * post turns vermilion and stands taller than the rest.
 */
export function Horizon({ posts }: { posts: Post[] }) {
  return (
    <div className="relative h-44 overflow-hidden sm:h-52">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
        <path d={path(farRidge)} fill="#17223a" />
        <path d={path(ridge)} fill="#0b111d" />
      </svg>
      <ul className="absolute inset-0">
        {posts.map((post, i) => {
          const x = ((i + 0.5) / posts.length) * 92 + 4;
          const raised = post.status === "down" ? 24 : post.status === "degraded" ? 16 : 9;
          const meta = STATUS_META[post.status];
          return (
            <li key={post.id} className="absolute" style={{ left: `${x}%`, top: `${ridge(x)}%` }}>
              <Link
                href={`/app/monitors/${post.id}`}
                aria-label={`${post.name}: ${meta.label}`}
                className="group absolute -translate-x-1/2"
                style={{ bottom: 0 }}
              >
                <span className="flex flex-col items-center">
                  <span
                    className={cn(
                      "pointer-events-none mb-2 max-w-40 truncate rounded-control border border-line-strong bg-sumi px-2 py-1 text-xs whitespace-nowrap",
                      "opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100",
                    )}
                  >
                    {post.name}
                  </span>
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ delay: i * 0.04, type: "spring", stiffness: 260, damping: 18 }}
                    className="relative grid size-4 place-items-center"
                  >
                    {post.status === "down" && <span className="absolute inset-0 animate-lantern rounded-full bg-shu" />}
                    <span
                      className={cn("size-3 rounded-full transition-[background-color,transform] group-hover:scale-150", meta.bg)}
                      style={{ boxShadow: `0 0 16px 3px color-mix(in srgb, ${meta.color} 55%, transparent)` }}
                    />
                  </motion.span>
                  <motion.span
                    className="w-px bg-line-strong"
                    initial={{ height: 0 }}
                    animate={{ height: raised }}
                    aria-hidden
                  />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
