"use client";

import { ArrowDown, ArrowUp, ExternalLink } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteStatusPageAction, saveStatusPageAction } from "@/app/app/actions";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm";
import { Field, Input, Toggle } from "@/components/ui/field";
import { Panel } from "@/components/ui/page";
import type { StatusPageInput } from "@/server/services/status-pages";

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

export function StatusPageEditor({
  id,
  initial,
  monitors,
  origin,
}: {
  id: string | null;
  /** The public address of this deployment. */
  origin: string;
  initial: StatusPageInput;
  monitors: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [page, setPage] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof StatusPageInput>(key: K, value: StatusPageInput[K]) =>
    setPage((p) => ({ ...p, [key]: value }));

  const move = (index: number, by: number) => {
    const next = [...page.components];
    [next[index], next[index + by]] = [next[index + by]!, next[index]!];
    set("components", next);
  };

  const available = monitors.filter((m) => !page.components.some((c) => c.monitorId === m.id));

  const save = () =>
    startTransition(async () => {
      const result = await saveStatusPageAction(id, { ...page, description: page.description || null });
      if (!result.ok) {
        setErrors(result.fields);
        toast.error(result.error);
        return;
      }
      setErrors({});
      toast.success(page.published ? "Saved. The page is public." : "Saved as a draft.");
      if (!id) router.push(`/app/status-pages/${result.data.id}`);
    });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-4"
    >
      <Panel title="Page">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Title" error={errors.title}>
            {(p) => (
              <Input
                {...p}
                value={page.title}
                onChange={(e) =>
                  setPage((current) => ({
                    ...current,
                    title: e.target.value,
                    // The address follows the title until it is edited by hand.
                    slug: !id && current.slug === slugify(current.title) ? slugify(e.target.value) : current.slug,
                  }))
                }
                placeholder="Acme status"
              />
            )}
          </Field>
          <Field label="Address" error={errors.slug} hint={`Public at /s/${page.slug || "your-name"}`}>
            {(p) => <Input {...p} value={page.slug} onChange={(e) => set("slug", e.target.value)} className="font-mono" />}
          </Field>
          <Field label="Description" className="sm:col-span-2" error={errors.description}>
            {(p) => <Input {...p} value={page.description ?? ""} onChange={(e) => set("description", e.target.value)} />}
          </Field>
          <div className="sm:col-span-2">
            <Toggle
              label="Published"
              hint="Anyone with the address can see a published page"
              checked={page.published}
              onChange={(v) => set("published", v)}
            />
          </div>
        </div>
      </Panel>

      <Panel title="Components">
        <p className="mb-4 text-sm text-mist">
          Visitors see only the public name, current status and history. URLs, headers and error details stay private.
        </p>
        <ul className="space-y-2">
          {page.components.map((component, i) => (
            <motion.li layout key={component.monitorId} className="flex items-center gap-2 rounded-control border border-line p-2">
              <Input
                aria-label="Public name"
                value={component.displayName}
                onChange={(e) =>
                  set(
                    "components",
                    page.components.map((c, j) => (j === i ? { ...c, displayName: e.target.value } : c)),
                  )
                }
              />
              <span className="hidden w-40 shrink-0 truncate text-xs text-stone sm:block">
                {monitors.find((m) => m.id === component.monitorId)?.name}
              </span>
              <Button variant="ghost" size="icon" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                <ArrowUp className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" disabled={i === page.components.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                <ArrowDown className="size-4" />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => set("components", page.components.filter((_, j) => j !== i))}>
                Remove
              </Button>
            </motion.li>
          ))}
        </ul>
        {available.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-sm text-stone">Add:</span>
            {available.map((m) => (
              <Button
                key={m.id}
                variant="outline"
                size="sm"
                onClick={() => set("components", [...page.components, { monitorId: m.id, displayName: m.name }])}
              >
                {m.name}
              </Button>
            ))}
          </div>
        )}
        {monitors.length === 0 && <p className="text-sm text-stone">Add a monitor first.</p>}
      </Panel>

      {id && initial.published && (
        <Panel title="Badge">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/s/${initial.slug}/badge.svg`} alt="Current status badge" height={20} />
          <p className="mt-3 text-sm text-mist">Show your status in a README or a website footer:</p>
          <pre className="mt-2 overflow-x-auto rounded-control border border-line bg-sumi p-3 font-mono text-xs">
            {`[![status](${origin}/s/${initial.slug}/badge.svg)](${origin}/s/${initial.slug})`}
          </pre>
        </Panel>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {id && initial.published && (
            <Button asChild variant="outline" size="sm">
              <a href={`/s/${initial.slug}`} target="_blank" rel="noreferrer">
                <ExternalLink className="size-3.5" /> View public page
              </a>
            </Button>
          )}
          {id && (
            <ConfirmButton
              label="Delete"
              title="Delete this status page?"
              description="Its public address stops working immediately. Monitors are not affected."
              onConfirm={async () => {
                const result = await deleteStatusPageAction(id);
                if (!result.ok) return void toast.error(result.error);
                toast.success("Status page deleted");
                router.push("/app/status-pages");
              }}
            />
          )}
        </div>
        <Button type="submit" pending={pending}>
          {id ? "Save changes" : "Create page"}
        </Button>
      </div>
    </form>
  );
}
