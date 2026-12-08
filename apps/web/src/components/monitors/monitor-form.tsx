"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  HTTP_METHODS,
  INTERVAL_OPTIONS,
  REGIONS,
  failureQuorum,
  monitorInputSchema,
  type MonitorInput,
} from "@kagewatch/core";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, type ReactNode } from "react";
import { useFieldArray, useForm, useWatch, type FieldPath } from "react-hook-form";
import { toast } from "sonner";
import { createMonitorAction, updateMonitorAction } from "@/app/app/actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea, Toggle } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { formatInterval } from "@/lib/format";

const optionalText = (value: string | null) => value || null;
const optionalNumber = (value: string | number | null) => (value === "" || value === null ? null : Number(value));

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="grid gap-5 border-t border-line py-8 md:grid-cols-[16rem_minmax(0,1fr)] md:gap-10">
      <div>
        <h2 className="font-display text-xl font-bold">{title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-stone">{description}</p>
      </div>
      <div className="grid content-start gap-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}

export function MonitorForm({
  monitor,
  initial,
  liveRegions,
  allowPrivateHosts,
}: {
  /** Set when editing. */
  monitor?: { id: string; version: number };
  initial: MonitorInput;
  liveRegions: string[];
  allowPrivateHosts: string[];
}) {
  const router = useRouter();
  const schema = useMemo(() => monitorInputSchema(new Set(allowPrivateHosts)), [allowPrivateHosts]);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors, isSubmitting, isSubmitSuccessful },
  } = useForm<MonitorInput>({ resolver: zodResolver(schema), defaultValues: initial });
  const headers = useFieldArray({ control, name: "headers" });
  const regions = useWatch({ control, name: "regions" });
  const followRedirects = useWatch({ control, name: "followRedirects" });
  const method = useWatch({ control, name: "method" });
  const failureThreshold = useWatch({ control, name: "failureThreshold" });

  const submit = handleSubmit(async (values) => {
    const result = monitor
      ? await updateMonitorAction(monitor.id, monitor.version, values)
      : await createMonitorAction(values);
    if (!result.ok) {
      for (const [field, message] of Object.entries(result.fields)) {
        setError(field as FieldPath<MonitorInput>, { message });
      }
      toast.error(result.error);
      // Keeps the button enabled for another attempt.
      throw new Error(result.error);
    }
    toast.success(monitor ? "Changes saved" : "Monitor added. The first check is on its way.");
    router.push(`/app/monitors/${monitor?.id ?? (result.data as { id: string }).id}`);
  });

  // Regions with a live scout, plus any already chosen.
  const offered = REGIONS.filter((r) => liveRegions.includes(r.id) || initial.regions.includes(r.id));
  const choices = offered.length ? offered : REGIONS.slice(0, 3);

  return (
    <form onSubmit={(e) => void submit(e).catch(() => {})} noValidate>
      <Section title="Target" description="What the scouts request. Only public addresses can be monitored.">
        <Field label="Name" error={errors.name?.message} className="sm:col-span-2">
          {(p) => <Input {...p} {...register("name")} placeholder="Checkout API" />}
        </Field>
        <Field label="URL" error={errors.url?.message} className="sm:col-span-2">
          {(p) => (
            <Input {...p} {...register("url")} type="url" inputMode="url" placeholder="https://api.example.com/health" className="font-mono" />
          )}
        </Field>
        <Field label="Method">
          {(p) => (
            <Select {...p} {...register("method")}>
              {HTTP_METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          )}
        </Field>
      </Section>

      <Section title="Expectations" description="What a healthy answer looks like. Anything else is a failed check.">
        <Field label="Status codes" hint="Codes or ranges, such as 200-299, 301" error={errors.expectedStatus?.message}>
          {(p) => <Input {...p} {...register("expectedStatus")} className="font-mono" />}
        </Field>
        <Field label="Response must contain" hint="Optional text to find in the body" error={errors.bodyContains?.message}>
          {(p) => <Input {...p} {...register("bodyContains", { setValueAs: optionalText })} />}
        </Field>
        <Field label="Degraded when slower than (ms)" hint="Optional" error={errors.degradedAfterMs?.message}>
          {(p) => <Input {...p} {...register("degradedAfterMs", { setValueAs: optionalNumber })} type="number" min={50} step={50} />}
        </Field>
        <div className="sm:col-span-2">
          <Toggle
            label="Follow redirects"
            hint="Each hop is checked against the same address rules"
            checked={followRedirects}
            onChange={(v) => setValue("followRedirects", v, { shouldDirty: true })}
          />
        </div>
      </Section>

      <Section title="Schedule" description="How often to look, and how long to wait for an answer.">
        <Field label="Check every">
          {(p) => (
            <Select {...p} {...register("intervalSeconds", { valueAsNumber: true })}>
              {INTERVAL_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {formatInterval(s)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Timeout (ms)" error={errors.timeoutMs?.message}>
          {(p) => <Input {...p} {...register("timeoutMs", { valueAsNumber: true })} type="number" min={1000} max={30000} step={500} />}
        </Field>
      </Section>

      <Section title="Verification" description="Where to look from, and how much agreement it takes to raise an alarm.">
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-sm font-medium">Scout regions</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {choices.map((region) => {
              const live = liveRegions.includes(region.id);
              return (
                <label
                  key={region.id}
                  className="flex cursor-pointer items-start gap-3 rounded-control border border-line p-3 transition-colors hover:border-line-strong has-checked:border-kin has-checked:bg-kin/5"
                >
                  <input type="checkbox" value={region.id} {...register("regions")} className="mt-1 accent-(--color-kin)" />
                  <span>
                    <span className="block text-sm font-medium">{region.city}</span>
                    <span className={cn("block text-xs", live ? "text-seiji" : "text-stone")}>
                      {live ? "Scout on duty" : "No scout online"}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          <p className={cn("mt-2 text-xs", errors.regions ? "text-shu" : "text-stone")}>
            {errors.regions?.message ??
              (regions.length > 1
                ? `A check counts as down when ${failureQuorum(regions.length, regions.length)} of ${regions.length} regions fail.`
                : "With one region, a single failed request counts. Choose more for fewer false alarms.")}
          </p>
        </fieldset>
        <Field label="Failed checks before an incident" hint={`The confirmation check follows within seconds`}>
          {(p) => (
            <Select {...p} {...register("failureThreshold", { valueAsNumber: true })}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Healthy checks before resolving" hint={failureThreshold === 1 ? "Higher values avoid flapping" : undefined}>
          {(p) => (
            <Select {...p} {...register("recoveryThreshold", { valueAsNumber: true })}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </Section>

      <Section title="Request" description="Headers are encrypted at rest and never shown again after saving.">
        <div className="space-y-2 sm:col-span-2">
          {headers.fields.map((field, i) => (
            <div key={field.id} className="flex items-start gap-2">
              <Input {...register(`headers.${i}.name`)} aria-label={`Header ${i + 1} name`} placeholder="Authorization" className="font-mono" />
              <Input
                {...register(`headers.${i}.value`)}
                aria-label={`Header ${i + 1} value`}
                placeholder="Value"
                autoComplete="off"
                className="font-mono"
              />
              <Button variant="ghost" size="icon" onClick={() => headers.remove(i)} aria-label={`Remove header ${i + 1}`} className="size-10">
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
          {errors.headers && (
            <p className="text-xs text-shu">
              {errors.headers.message ?? errors.headers.find?.((h) => h?.name)?.name?.message ?? "Check the headers"}
            </p>
          )}
          <Button variant="outline" size="sm" onClick={() => headers.append({ name: "", value: "" })}>
            <Plus className="size-3.5" /> Add header
          </Button>
        </div>
        {method !== "GET" && method !== "HEAD" && (
          <Field label="Body" error={errors.body?.message} className="sm:col-span-2">
            {(p) => <Textarea {...p} {...register("body", { setValueAs: optionalText })} />}
          </Field>
        )}
      </Section>

      <div className="flex justify-end gap-2 border-t border-line pt-6">
        <Button variant="ghost" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" pending={isSubmitting || isSubmitSuccessful}>
          {monitor ? "Save changes" : "Add monitor"}
        </Button>
      </div>
    </form>
  );
}
