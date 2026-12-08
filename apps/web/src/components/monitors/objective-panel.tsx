"use client";

import { OBJECTIVE_TARGETS, OBJECTIVE_WINDOW_DAYS } from "@kagewatch/core";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { setObjectiveAction } from "@/app/app/actions";
import { Select } from "@/components/ui/field";
import { Panel } from "@/components/ui/page";
import { cn } from "@/lib/cn";
import { formatDuration, formatPercent } from "@/lib/format";
import type { Objective } from "@/server/services/objectives";

export function ObjectivePanel({ id, objective, canWrite }: { id: string; objective: Objective | null; canWrite: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const remaining = objective ? Math.max(0, objective.remaining) : 0;
  const tone = remaining === 0 ? "bg-shu" : remaining < 0.25 ? "bg-kin" : "bg-seiji";

  return (
    <Panel
      title="Uptime objective"
      action={
        canWrite && (
          <Select
            aria-label="Uptime objective"
            className="w-36"
            value={objective?.target ?? ""}
            disabled={pending}
            onChange={(e) => {
              const target = e.target.value ? Number(e.target.value) : null;
              startTransition(async () => {
                const result = await setObjectiveAction(id, target);
                if (!result.ok) return void toast.error(result.error);
                toast.success(target ? "Objective saved" : "Objective removed");
                router.refresh();
              });
            }}
          >
            <option value="">No objective</option>
            {OBJECTIVE_TARGETS.map((t) => (
              <option key={t} value={t}>
                {t}%
              </option>
            ))}
          </Select>
        )
      }
    >
      {!objective ? (
        <p className="text-sm text-stone">
          Set a target to see how much downtime this monitor can still afford over {OBJECTIVE_WINDOW_DAYS} days.
        </p>
      ) : (
        <>
          <p className="text-sm text-mist">
            {objective.rounds === 0
              ? "Waiting for the first checks."
              : objective.remaining > 0
                ? `${formatPercent(remaining)} of the error budget is left.`
                : "The error budget is used up."}
          </p>
          <div
            className="mt-3 h-2 overflow-hidden rounded-full bg-sumi"
            role="meter"
            aria-label="Error budget left"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(remaining * 100)}
          >
            <div className={cn("h-full", tone)} style={{ width: `${remaining * 100}%` }} />
          </div>
          <dl className="tabular mt-4 flex flex-wrap justify-between gap-4 text-sm">
            {[
              [`Uptime, ${OBJECTIVE_WINDOW_DAYS} days`, formatPercent(objective.uptime)],
              ["Target", `${objective.target}%`],
              ["Downtime allowed", formatDuration(objective.budgetMs)],
              ["Downtime used, estimated", formatDuration(objective.spentMs)],
            ].map(([term, value]) => (
              <div key={term}>
                <dt className="text-xs text-stone">{term}</dt>
                <dd className="mt-0.5 font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </Panel>
  );
}
