import { loadConfig } from "./config";
import { startSentinel } from "./sentinel";

const sentinel = await startSentinel(loadConfig());

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  sentinel.ctx.log.info({ signal }, "shutting down");
  // A stuck dependency must not keep the process alive forever.
  setTimeout(() => process.exit(1), 40_000).unref();
  await sentinel.stop();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
