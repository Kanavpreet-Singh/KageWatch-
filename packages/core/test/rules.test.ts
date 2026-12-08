import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  checkTargetUrl,
  isPublicAddress,
  latencyBucket,
  matchesStatus,
  monitorInputSchema,
  nextSlot,
  parseExpectedStatus,
  percentile,
  HISTOGRAM_SIZE,
  type MonitorInput,
} from "../src";
import { decrypt, encrypt } from "../src/crypto";

const valid: MonitorInput = {
  name: "API",
  url: "https://example.com/health",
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
  regions: ["iad", "fra"],
};

describe("monitor validation", () => {
  const schema = monitorInputSchema();

  it("accepts a sensible monitor", () => {
    expect(schema.safeParse(valid).success).toBe(true);
  });

  it.each([
    ["a private target", { url: "http://192.168.1.10/" }],
    ["a non-http scheme", { url: "file:///etc/passwd" }],
    ["credentials in the URL", { url: "https://user:pass@example.com" }],
    ["a Host header override", { headers: [{ name: "Host", value: "internal" }] }],
    ["header injection", { headers: [{ name: "X-Test", value: "a\r\nX-Evil: 1" }] }],
    ["a timeout longer than the interval", { intervalSeconds: 30, timeoutMs: 30_000 }],
    ["no regions", { regions: [] }],
    ["a malformed status expression", { expectedStatus: "2xx" }],
  ])("rejects %s", (_label, patch) => {
    expect(schema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });
});

describe("network policy", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "64:ff9b::7f00:1",
    "2002:7f00:1::",
  ])("treats %s as private", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(["93.184.216.34", "1.1.1.1", "2606:4700:4700::1111"])("treats %s as public", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it.each([
    "http://localhost:8080",
    "http://127.1",
    "http://2130706433",
    "http://0x7f.0.0.1",
    "http://[::1]/",
    "http://metadata.google.internal/",
    "http://intranet/",
  ])("refuses %s", (url) => {
    expect(checkTargetUrl(url).ok).toBe(false);
  });

  it("allows an explicitly listed development host", () => {
    expect(checkTargetUrl("http://localhost:4200", new Set(["localhost"])).ok).toBe(true);
  });
});

describe("expected status", () => {
  it("parses lists and ranges", () => {
    expect(parseExpectedStatus("200-299, 301")).toEqual([
      [200, 299],
      [301, 301],
    ]);
    expect(matchesStatus("200-299, 301", 204)).toBe(true);
    expect(matchesStatus("200-299, 301", 302)).toBe(false);
  });

  it("rejects nonsense", () => {
    expect(parseExpectedStatus("299-200")).toBeNull();
    expect(parseExpectedStatus("")).toBeNull();
  });
});

describe("scheduling", () => {
  const start = new Date("2026-01-01T00:00:00Z");

  it("advances by one interval when on time", () => {
    expect(nextSlot(start, 60, new Date("2026-01-01T00:00:01Z")).toISOString()).toBe("2026-01-01T00:01:00.000Z");
  });

  it("skips missed slots and keeps the phase", () => {
    expect(nextSlot(start, 60, new Date("2026-01-01T01:00:30Z")).toISOString()).toBe("2026-01-01T01:01:00.000Z");
  });
});

describe("latency histograms", () => {
  it("estimates percentiles from buckets", () => {
    const histogram = new Array<number>(HISTOGRAM_SIZE).fill(0);
    for (let i = 0; i < 95; i++) histogram[latencyBucket(90)]!++;
    for (let i = 0; i < 5; i++) histogram[latencyBucket(2000)]!++;
    expect(percentile(histogram, 50)).toBeLessThanOrEqual(100);
    expect(percentile(histogram, 99)).toBeGreaterThan(1600);
  });

  it("has no percentile without data", () => {
    expect(percentile([], 95)).toBeNull();
  });
});

describe("encryption", () => {
  const key = randomBytes(32).toString("base64");

  it("round-trips and produces a fresh ciphertext each time", () => {
    const first = encrypt("Bearer token", key);
    expect(first).not.toContain("token");
    expect(encrypt("Bearer token", key)).not.toBe(first);
    expect(decrypt(first, key)).toBe("Bearer token");
  });

  it("rejects tampering", () => {
    const [v, iv, tag] = encrypt("secret", key).split(".");
    expect(() => decrypt([v, iv, tag, Buffer.from("forged").toString("base64")].join("."), key)).toThrow();
  });
});
