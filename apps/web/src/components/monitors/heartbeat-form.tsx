"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createHeartbeatAction, updateHeartbeatAction } from "@/app/app/actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Panel } from "@/components/ui/page";
import { formatInterval } from "@/lib/format";

const PERIODS = [60, 300, 600, 900, 1800, 3600, 21_600, 43_200, 86_400, 604_800];
const GRACE = [30, 60, 300, 900, 3600];

export function HeartbeatForm({
  id,
  initial = { name: "", periodSeconds: 3600, graceSeconds: 300 },
}: {
  /** Set when editing. */
  id?: string;
  initial?: { name: string; periodSeconds: number; graceSeconds: number };
}) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  return (
    <Panel className="max-w-xl">
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const result = id ? await updateHeartbeatAction(id, value) : await createHeartbeatAction(value);
            if (!result.ok) {
              setErrors(result.fields);
              return void toast.error(result.error);
            }
            toast.success(id ? "Changes saved" : "Heartbeat added. Call its address from your job.");
            router.push(`/app/monitors/${id ?? (result.data as { id: string }).id}`);
          });
        }}
      >
        <Field label="Job name" error={errors.name}>
          {(p) => (
            <Input {...p} value={value.name} maxLength={80} placeholder="Nightly backup" onChange={(e) => setValue({ ...value, name: e.target.value })} />
          )}
        </Field>
        <Field label="Expect a ping every" error={errors.periodSeconds}>
          {(p) => (
            <Select {...p} value={value.periodSeconds} onChange={(e) => setValue({ ...value, periodSeconds: Number(e.target.value) })}>
              {PERIODS.map((s) => (
                <option key={s} value={s}>
                  {formatInterval(s)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Allow it to be late by" hint="Covers jobs that sometimes run long" error={errors.graceSeconds}>
          {(p) => (
            <Select {...p} value={value.graceSeconds} onChange={(e) => setValue({ ...value, graceSeconds: Number(e.target.value) })}>
              {GRACE.map((s) => (
                <option key={s} value={s}>
                  {formatInterval(s)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => router.back()}>
            Cancel
          </Button>
          <Button type="submit" pending={pending} disabled={!value.name.trim()}>
            {id ? "Save changes" : "Add heartbeat"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
