"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";

export type Command = { label: string; hint: string; href: string };

/** Every word typed must appear somewhere in the label or hint. */
function matching(commands: Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return commands.filter((c) => words.every((w) => `${c.label} ${c.hint}`.toLowerCase().includes(w)));
}

export function CommandPalette({
  open,
  onOpenChange,
  commands,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commands: Command[];
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      onOpenChange(!open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Jump to">
      {/* Mounted per opening, so the search always starts empty. */}
      <Search commands={commands} close={() => onOpenChange(false)} />
    </Dialog>
  );
}

function Search({ commands, close }: { commands: Command[]; close: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const results = matching(commands, query);
  const active = Math.min(index, results.length - 1);

  const go = (command: Command) => {
    close();
    router.push(command.href);
  };

  useEffect(() => {
    document.getElementById(`command-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <>
      <Input
        autoFocus
        role="combobox"
        aria-label="Search pages and monitors"
        aria-expanded
        aria-controls="commands"
        aria-activedescendant={results.length ? `command-${active}` : undefined}
        placeholder="Search pages and monitors"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setIndex(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const step = e.key === "ArrowDown" ? 1 : -1;
            setIndex((active + step + results.length) % (results.length || 1));
          } else if (e.key === "Enter" && results[active]) {
            e.preventDefault();
            go(results[active]);
          }
        }}
      />
      <ul id="commands" role="listbox" aria-label="Results" className="mt-3 h-72 overflow-y-auto">
        {results.map((command, i) => (
          <li
            key={command.href}
            id={`command-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseMove={() => setIndex(i)}
            onClick={() => go(command)}
            className={cn(
              "flex cursor-pointer items-center justify-between gap-4 rounded-control px-3 py-2.5 text-sm",
              i === active ? "bg-night-2 text-washi" : "text-mist",
            )}
          >
            <span className="truncate">{command.label}</span>
            <span className="shrink-0 text-xs text-stone">{command.hint}</span>
          </li>
        ))}
        {!results.length && <li className="px-3 py-8 text-center text-sm text-stone">Nothing matches that.</li>}
      </ul>
    </>
  );
}
