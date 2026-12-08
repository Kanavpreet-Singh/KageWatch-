import { probeJobSchema, type ProbeJob, type ProbeResult, type RequestHeader } from "@kagewatch/core";
import { decrypt } from "@kagewatch/core/crypto";
import { probe, probeRemotely, type ProbeTarget } from "@kagewatch/probe";
import { Worker } from "bullmq";
import { RESULTS_QUEUE, probeQueueName, type Context } from "../context";

export const SCOUT_CONCURRENCY = 10;

async function execute(ctx: Context, job: ProbeJob) {
  const { headersEncrypted, ...request } = job.request;
  const target: ProbeTarget = {
    ...request,
    headers: headersEncrypted
      ? (JSON.parse(decrypt(headersEncrypted, ctx.config.encryptionKey)) as RequestHeader[])
      : [],
  };

  const remote = ctx.config.remoteProbes.get(job.region);
  // If a remote function is unreachable that is our fault, not the target's:
  // the job fails and the region simply does not report this round.
  if (remote) return probeRemotely(remote, ctx.config.probeSecret!, target);
  return probe(target, { allowPrivateHosts: ctx.config.allowPrivateHosts });
}

export function startScouts(ctx: Context, onCompleted: () => void): Worker[] {
  return ctx.config.scoutRegions.map((region) => {
    const worker = new Worker(
      probeQueueName(region),
      async (queued) => {
        const job = probeJobSchema.parse(queued.data);
        if (new Date(job.deadlineAt) < new Date()) return; // The round has closed.

        const outcome = await execute(ctx, job);
        const result: ProbeResult = {
          ...outcome,
          roundId: job.roundId,
          monitorId: job.monitorId,
          region: job.region,
          workerId: ctx.config.workerId,
        };
        await ctx.queue(RESULTS_QUEUE).add("result", result, {
          jobId: `${job.roundId}.${job.region}`,
          attempts: 8,
          backoff: { type: "exponential", delay: 500 },
          removeOnComplete: true,
          removeOnFail: { age: 3600 },
        });
        onCompleted();
      },
      {
        connection: ctx.connect(),
        prefix: ctx.config.prefix,
        concurrency: SCOUT_CONCURRENCY,
        // Short locks, renewed while working, so a dead scout's jobs are
        // handed to another within seconds.
        lockDuration: 6000,
        stalledInterval: 3000,
        maxStalledCount: 2,
      },
    );
    worker.on("stalled", (jobId) => ctx.log.warn({ jobId, region }, "recovering a check abandoned by another scout"));
    worker.on("failed", (job, error) => ctx.log.error({ jobId: job?.id, region, err: error.message }, "probe job failed"));
    worker.on("error", (error) => ctx.log.warn({ region, err: error.message }, "scout error"));
    return worker;
  });
}
