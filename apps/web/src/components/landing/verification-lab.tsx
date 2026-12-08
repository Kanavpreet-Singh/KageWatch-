"use client";

import {
  applyRound,
  decideRound,
  failureQuorum,
  regionById,
  type MonitorState,
  type RoundVerdict,
} from "@kagewatch/core";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Lantern, STATUS_META } from "@/components/status/status";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const SCOUTS = ["iad", "fra", "sin"] as const;
const THRESHOLDS = { failureThreshold: 2, recoveryThreshold: 2 };

const START: MonitorState = { status: "up", consecutiveFailures: 0, consecutiveSuccesses: 0, hasOpenIncident: false };

type Round = { number: number; result: RoundVerdict; state: MonitorState; note: string };

function describe(result: RoundVerdict, state: MonitorState, incident: "open" | "resolve" | null): string {
  if (incident === "open") return "Confirmed twice. One incident opens and alerts go out.";
  if (incident === "resolve") return "Recovery confirmed twice. The incident is resolved.";
  if (result.verdict === "down") {
    return state.hasOpenIncident
      ? "Still down. The open incident covers it, so nothing new is sent."
      : "Most scouts failed. Not trusted yet: a confirmation check follows in seconds.";
  }
  if (result.verdict === "degraded") return "One scout disagrees. Marked degraded, nobody is woken.";
  return state.hasOpenIncident
    ? "Answering again. One more healthy round will resolve the incident."
    : "Every scout got through.";
}

export function VerificationLab() {
  const [failing, setFailing] = useState<Record<string, boolean>>({});
  const [monitor, setMonitor] = useState(START);
  const [rounds, setRounds] = useState<Round[]>([]);

  const run = () => {
    const reports = SCOUTS.map((region) => ({ region, ok: !failing[region], latencyMs: 120 }));
    const result = decideRound(reports, SCOUTS.length);
    const next = applyRound(monitor, result, THRESHOLDS);
    setMonitor(next.state);
    setRounds((previous) => [
      { number: (previous[0]?.number ?? 0) + 1, result, state: next.state, note: describe(result, next.state, next.incident) },
      ...previous.slice(0, 5),
    ]);
  };

  const failures = SCOUTS.filter((id) => failing[id]).length;

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div>
        <h2 className="font-display text-4xl leading-tight font-bold sm:text-5xl">Try to raise a false alarm</h2>
        <p className="mt-5 max-w-md leading-relaxed text-mist">
          Cut off any scout and run a check. This panel executes the same verdict and incident rules as the production
          evaluator, right here in your browser.
        </p>

        <ul className="mt-8 divide-y divide-line border-y border-line">
          {SCOUTS.map((id) => {
            const region = regionById(id)!;
            const down = Boolean(failing[id]);
            return (
              <li key={id} className="flex items-center justify-between gap-4 py-3.5">
                <span className="flex items-center gap-3">
                  <Lantern status={down ? "down" : "up"} />
                  <span>
                    <span className="block font-medium">{region.city}</span>
                    <span className="block text-sm text-stone">{down ? "Cannot reach your service" : "Reaching your service"}</span>
                  </span>
                </span>
                <Button
                  variant={down ? "outline" : "ghost"}
                  size="sm"
                  aria-pressed={down}
                  onClick={() => setFailing((f) => ({ ...f, [id]: !f[id] }))}
                >
                  {down ? "Restore" : "Cut off"}
                </Button>
              </li>
            );
          })}
        </ul>

        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Button size="lg" onClick={run}>
            Run a check
          </Button>
          <p className="text-sm text-stone">
            {failures} of 3 cut off. {failureQuorum(3, 3)} must fail to count as down.
          </p>
        </div>
      </div>

      <div className="panel seigaiha flex min-h-[26rem] flex-col p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-stone">Monitor status</p>
            <p
              className={cn("font-display text-3xl font-bold transition-colors", STATUS_META[monitor.status].text)}
              aria-live="polite"
            >
              {STATUS_META[monitor.status].label}
            </p>
          </div>
          <p
            className={cn(
              "rounded-control border px-3 py-1.5 text-sm transition-colors",
              monitor.hasOpenIncident ? "border-shu/50 bg-shu/10 text-shu" : "border-line text-stone",
            )}
          >
            {monitor.hasOpenIncident ? "1 incident open" : "No open incident"}
          </p>
        </div>

        {rounds.length === 0 ? (
          <div className="grid flex-1 place-items-center text-center">
            <p className="max-w-xs text-stone">No checks yet. Cut off two scouts and run two checks to open an incident.</p>
          </div>
        ) : (
          <ol className="mt-6 space-y-2">
            <AnimatePresence initial={false} mode="popLayout">
              {rounds.map((round, i) => (
                <motion.li
                  layout
                  key={round.number}
                  initial={{ opacity: 0, y: -16 }}
                  animate={{ opacity: i === 0 ? 1 : 0.62 - i * 0.07, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="flex gap-4 rounded-panel border border-line bg-sumi/80 px-4 py-3"
                >
                  <Lantern status={round.result.verdict} className="mt-1.5" />
                  <div className="min-w-0">
                    <p className="tabular text-sm font-medium">
                      Check {round.number}: {round.result.reports - round.result.failures} of {round.result.reports} scouts
                      got through
                    </p>
                    <p className="text-sm text-mist">{round.note}</p>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        )}
      </div>
    </div>
  );
}
