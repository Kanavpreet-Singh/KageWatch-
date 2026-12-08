import type { MonitorInput } from "@kagewatch/core";

export const NEW_MONITOR: MonitorInput = {
  name: "",
  url: "",
  method: "GET",
  headers: [],
  body: null,
  intervalSeconds: 60,
  timeoutMs: 10_000,
  expectedStatus: "200-299",
  bodyContains: null,
  followRedirects: true,
  degradedAfterMs: null,
  failureThreshold: 2,
  recoveryThreshold: 2,
  regions: ["iad"],
};
