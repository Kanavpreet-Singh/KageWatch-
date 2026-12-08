import { createDatabase, type Database } from "@kagewatch/db";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { pino, type Logger } from "pino";
import type { Config } from "./config";

export const RESULTS_QUEUE = "results";
export const probeQueueName = (region: string) => `probe-${region}`;

export type Context = {
  config: Config;
  log: Logger;
  redis: Redis;
  queue(name: string): Queue;
  connect(): Redis;
  close(): Promise<void>;
};

export type DatabaseContext = Context & { db: Database };

export function createLogger(config: Pick<Config, "workerId">): Logger {
  return pino({
    level: process.env.LOG_LEVEL ?? "info",
    base: { worker: config.workerId },
    redact: ["*.headers", "*.headersEncrypted", "*.configEncrypted", "*.secret", "*.authorization"],
  });
}

export function createContext(config: Config, log = createLogger(config)): Context & { db: Database | null } {
  const connections: Redis[] = [];
  const queues = new Map<string, Queue>();

  const connect = () => {
    // BullMQ requires unlimited retries on connections used by workers.
    const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: null });
    redis.on("error", (error) => log.warn({ err: error.message }, "redis connection error"));
    connections.push(redis);
    return redis;
  };
  const redis = connect();
  const database = config.databaseUrl ? createDatabase(config.databaseUrl) : null;

  return {
    config,
    log,
    redis,
    db: database?.db ?? null,
    connect,
    queue(name) {
      let queue = queues.get(name);
      if (!queue) {
        queue = new Queue(name, { connection: redis, prefix: config.prefix });
        queue.on("error", (error) => log.warn({ err: error.message }, "queue error"));
        queues.set(name, queue);
      }
      return queue;
    },
    async close() {
      await Promise.all([...queues.values()].map((q) => q.close()));
      await Promise.all(connections.map((c) => c.quit().catch(() => c.disconnect())));
      await database?.close();
    },
  };
}
