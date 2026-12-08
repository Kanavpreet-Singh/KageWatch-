import { checkHeartbeats } from "./scheduler/heartbeats";
import http from "node:http";
import { probeResultSchema } from "@kagewatch/core";
import { Worker } from "bullmq";
import type { Config } from "./config";
import { RESULTS_QUEUE, createContext, type DatabaseContext } from "./context";
import { recordResult } from "./evaluator/finalize";
import { beat, syncWorkers } from "./heartbeat";
import { startLoop } from "./loop";
import { deliverDueNotifications } from "./notifier/outbox";
import { createSender } from "./notifier/send";
import { scheduleDueChecks } from "./scheduler/dispatch";
import { applyRetention, sweep } from "./scheduler/sweep";
import { startScouts } from "./scout/scout";

export async function startSentinel(config: Config) {
  const ctx = createContext(config);
  const startedAt = new Date();
  let jobsCompleted = 0;

  const loops: ReturnType<typeof startLoop>[] = [];
  const consumers: Worker[] = startScouts(ctx, () => jobsCompleted++);

  loops.push(startLoop("heartbeat", config.heartbeatIntervalMs, ctx.log, () => beat(ctx, startedAt, jobsCompleted)));

  if (ctx.db) {
    const database = ctx as DatabaseContext;

    if (config.roles.has("evaluator")) {
      const evaluator = new Worker(
        RESULTS_QUEUE,
        async (job) => recordResult(database, probeResultSchema.parse(job.data)),
        { connection: ctx.connect(), prefix: config.prefix, concurrency: 8, lockDuration: 15_000, stalledInterval: 5000 },
      );
      evaluator.on("failed", (job, error) => ctx.log.error({ jobId: job?.id, err: error.message }, "result not recorded"));
      evaluator.on("error", (error) => ctx.log.warn({ err: error.message }, "evaluator error"));
      consumers.push(evaluator);
    }

    if (config.roles.has("scheduler")) {
      loops.push(
        startLoop("schedule", config.schedulerIntervalMs, ctx.log, () => scheduleDueChecks(database)),
        startLoop("sweep", config.schedulerIntervalMs * 2, ctx.log, () => sweep(database)),
        startLoop("heartbeats", config.schedulerIntervalMs * 2, ctx.log, () => checkHeartbeats(database)),
        startLoop("workers", config.heartbeatIntervalMs, ctx.log, () => syncWorkers(database)),
        startLoop("retention", 3_600_000, ctx.log, () => applyRetention(database)),
      );
    }

    if (config.roles.has("notifier")) {
      const send = createSender(config);
      loops.push(startLoop("notify", config.schedulerIntervalMs, ctx.log, () => deliverDueNotifications(database, send)));
    }
  }

  // Free hosts expect an HTTP port, and it doubles as a liveness check.
  const health = config.healthPort
    ? http
        .createServer((request, response) => {
          if (request.url !== "/" && request.url !== "/health") {
            response.writeHead(404).end();
            return;
          }
          const healthy = ctx.redis.status === "ready";
          response.writeHead(healthy ? 200 : 503, { "content-type": "application/json" });
          response.end(
            JSON.stringify({
              status: healthy ? "ok" : "unavailable",
              roles: [...config.roles],
              regions: config.scoutRegions,
              jobsCompleted,
              uptimeSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000),
            }),
          );
        })
        .listen(config.healthPort)
    : null;

  ctx.log.info({ roles: [...config.roles], regions: config.scoutRegions }, "sentinel on watch");

  return {
    ctx,
    /** Finishes work in hand before leaving. */
    async stop() {
      health?.close();
      await Promise.all(loops.map((loop) => loop.stop()));
      await Promise.all(consumers.map((consumer) => consumer.close()));
      await beat(ctx, startedAt, jobsCompleted, true);
      if (ctx.db && config.roles.has("scheduler")) await syncWorkers(ctx as DatabaseContext);
      await ctx.close();
      ctx.log.info("sentinel stood down");
    },
  };
}
