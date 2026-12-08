import type { Logger } from "pino";

/**
 * Runs `task` repeatedly without overlapping itself. Errors are logged and the
 * loop carries on. `stop` waits for the run in progress.
 */
export function startLoop(name: string, intervalMs: number, log: Logger, task: () => Promise<unknown>) {
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<unknown> = Promise.resolve();
  let stopped = false;

  const run = () => {
    running = task()
      .catch((error: Error) => log.error({ loop: name, err: error.message }, "background loop failed"))
      .finally(() => {
        if (!stopped) timer = setTimeout(run, intervalMs);
      });
  };
  run();

  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
