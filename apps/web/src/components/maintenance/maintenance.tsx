"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { endWindowAction, scheduleWindowAction } from "@/app/app/actions";
import { DateTime } from "@/components/app/time";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Toggle } from "@/components/ui/field";
import { EmptyState, Panel } from "@/components/ui/page";
import { cn } from "@/lib/cn";

type Window = { id: string; title: string; startsAt: Date; endsAt: Date; monitorIds: string[] | null };
type Monitor = { id: string; name: string };

const DURATIONS = [15, 30, 60, 120, 240, 480, 1440];
const durationLabel = (minutes: number) =>
  minutes < 60 ? `${minutes} minutes` : `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`;

export function Maintenance({
  windows,
  monitors,
  canWrite,
}: {
  windows: { active: Window[]; upcoming: Window[]; past: Window[] };
  monitors: Monitor[];
  canWrite: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const names = new Map(monitors.map((m) => [m.id, m.name]));
  const scope = (window: Window) =>
    window.monitorIds ? window.monitorIds.map((id) => names.get(id) ?? "a deleted monitor").join(", ") : "All monitors";

  const row = (window: Window, state: "active" | "upcoming" | "past") => (
    <li key={window.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-medium break-words">
          {window.title}
          {state === "active" && <span className="rounded-full border border-kin/50 px-2 text-xs text-kin">In progress</span>}
        </p>
        <p className={cn("tabular mt-0.5 text-sm", state === "past" ? "text-stone" : "text-mist")}>
          <DateTime date={window.startsAt} /> to <DateTime date={window.endsAt} />
        </p>
        <p className="mt-0.5 text-xs text-stone">{scope(window)}</p>
      </div>
      {canWrite && state !== "past" && (
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await endWindowAction(window.id);
              if (result.ok) toast.success(state === "active" ? "Maintenance ended" : "Window cancelled");
              else toast.error(result.error);
            })
          }
        >
          {state === "active" ? "End now" : "Cancel"}
        </Button>
      )}
    </li>
  );

  const scheduled = [...windows.active, ...windows.upcoming];

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <Panel title="Scheduled" flush>
          {scheduled.length ? (
            <ul className="divide-y divide-line">
              {windows.active.map((w) => row(w, "active"))}
              {windows.upcoming.map((w) => row(w, "upcoming"))}
            </ul>
          ) : (
            <EmptyState title="No work planned">Every failure will be treated as unplanned.</EmptyState>
          )}
        </Panel>
        {windows.past.length > 0 && (
          <Panel title="Recently finished" flush>
            <ul className="divide-y divide-line">{windows.past.map((w) => row(w, "past"))}</ul>
          </Panel>
        )}
      </div>
      {canWrite && <ScheduleForm monitors={monitors} />}
    </div>
  );
}

function ScheduleForm({ monitors }: { monitors: Monitor[] }) {
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [everything, setEverything] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  return (
    <Panel title="Schedule a window">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          // An empty start means now. `datetime-local` is in the visitor's own zone.
          const from = start ? new Date(start) : new Date();
          startTransition(async () => {
            const result = await scheduleWindowAction({
              title,
              startsAt: from.toISOString(),
              endsAt: new Date(from.getTime() + minutes * 60_000).toISOString(),
              monitorIds: everything ? null : selected,
            });
            if (!result.ok) {
              setErrors(result.fields);
              return void toast.error(result.error);
            }
            setErrors({});
            setTitle("");
            setStart("");
            toast.success("Maintenance scheduled");
          });
        }}
      >
        <Field label="What is happening" hint="Shown on your status pages" error={errors.title}>
          {(p) => <Input {...p} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Database upgrade" />}
        </Field>
        <Field label="Starts" hint="Leave empty to start now" error={errors.startsAt}>
          {(p) => <Input {...p} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />}
        </Field>
        <Field label="Lasts" error={errors.endsAt}>
          {(p) => (
            <Select {...p} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {durationLabel(d)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Toggle label="All monitors" checked={everything} onChange={setEverything} />
        {!everything && (
          <fieldset className="max-h-48 space-y-1.5 overflow-y-auto">
            <legend className="sr-only">Monitors under maintenance</legend>
            {monitors.map((m) => (
              <label key={m.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-kin"
                  checked={selected.includes(m.id)}
                  onChange={(e) =>
                    setSelected(e.target.checked ? [...selected, m.id] : selected.filter((id) => id !== m.id))
                  }
                />
                {m.name}
              </label>
            ))}
          </fieldset>
        )}
        <Button type="submit" pending={pending} disabled={!title.trim() || (!everything && selected.length === 0)}>
          Schedule
        </Button>
      </form>
    </Panel>
  );
}
