import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handleRemoteProbe, probe, type ProbeTarget, type Resolver } from "../src";

let server: http.Server;
let base: string;
const received: http.IncomingHttpHeaders[] = [];

beforeAll(async () => {
  server = http.createServer((request, response) => {
    received.push(request.headers);
    const url = new URL(request.url!, base);
    const redirect = url.searchParams.get("to");
    if (url.pathname === "/redirect" && redirect) {
      response.writeHead(302, { location: redirect }).end();
    } else if (url.pathname === "/loop") {
      response.writeHead(302, { location: "/loop" }).end();
    } else if (url.pathname === "/error") {
      response.writeHead(503).end("unavailable");
    } else if (url.pathname === "/slow") {
      setTimeout(() => response.end("late"), 3000);
    } else if (url.pathname === "/huge") {
      response.end("x".repeat(2 * 1024 * 1024));
    } else {
      response.end('{"status":"healthy"}');
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const target = (path: string, patch: Partial<ProbeTarget> = {}): ProbeTarget => ({
  url: path.startsWith("http") ? path : base + path,
  method: "GET",
  headers: [],
  body: null,
  timeoutMs: 1500,
  expectedStatus: "200-299",
  bodyContains: null,
  followRedirects: true,
  ...patch,
});

const local = { allowPrivateHosts: new Set(["127.0.0.1"]) };

describe("probe", () => {
  it("reports a healthy response", async () => {
    const outcome = await probe(target("/"), local);
    expect(outcome).toMatchObject({ ok: true, statusCode: 200, failureKind: null });
    expect(outcome.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("reports an unexpected status", async () => {
    const outcome = await probe(target("/error"), local);
    expect(outcome).toMatchObject({ ok: false, statusCode: 503, failureKind: "status" });
  });

  it("accepts a status the monitor expects", async () => {
    expect((await probe(target("/error", { expectedStatus: "503" }), local)).ok).toBe(true);
  });

  it("validates response content", async () => {
    expect((await probe(target("/", { bodyContains: "healthy" }), local)).ok).toBe(true);
    const outcome = await probe(target("/", { bodyContains: "all clear" }), local);
    expect(outcome).toMatchObject({ ok: false, failureKind: "content", statusCode: 200 });
  });

  it("times out", async () => {
    const outcome = await probe(target("/slow", { timeoutMs: 1000 }), local);
    expect(outcome).toMatchObject({ ok: false, failureKind: "timeout", latencyMs: null });
  });

  it("reports a refused connection", async () => {
    const outcome = await probe(target("http://127.0.0.1:1/"), local);
    expect(outcome).toMatchObject({ ok: false, failureKind: "connection" });
  });

  it("caps how much of a response it reads", async () => {
    const outcome = await probe(target("/huge"), local);
    expect(outcome.ok).toBe(true);
    expect(outcome.details.bytesRead).toBe(512 * 1024);
  });

  it("stops following a redirect loop", async () => {
    expect(await probe(target("/loop"), local)).toMatchObject({ ok: false, failureKind: "redirect" });
  });
});

describe("SSRF protection", () => {
  const resolvesTo =
    (...addresses: string[]): Resolver =>
    async () =>
      addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));

  it.each([
    "http://127.0.0.1/",
    "http://[::1]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://localhost/",
    "ftp://example.com/",
  ])("refuses %s", async (url) => {
    expect(await probe(target(url))).toMatchObject({ ok: false, failureKind: "blocked" });
  });

  it("refuses a public name that resolves to a private address", async () => {
    const outcome = await probe(target("http://rebind.example.com/"), { resolve: resolvesTo("10.0.0.5") });
    expect(outcome).toMatchObject({ ok: false, failureKind: "blocked" });
  });

  it("refuses a name with any private record among public ones", async () => {
    const outcome = await probe(target("http://mixed.example.com/"), {
      resolve: resolvesTo("93.184.216.34", "127.0.0.1"),
    });
    expect(outcome.failureKind).toBe("blocked");
  });

  it("re-validates every redirect hop", async () => {
    const outcome = await probe(target("/redirect?to=http://169.254.169.254/"), local);
    expect(outcome).toMatchObject({ ok: false, failureKind: "blocked" });
  });

  it("does not carry custom headers to another origin", async () => {
    const other = base.replace("127.0.0.1", "localhost");
    received.length = 0;
    await probe(target(`/redirect?to=${encodeURIComponent(other)}`, { headers: [{ name: "Authorization", value: "Bearer s3cret" }] }), {
      allowPrivateHosts: new Set(["127.0.0.1", "localhost"]),
    });
    expect(received[0]?.authorization).toBe("Bearer s3cret");
    expect(received[1]).toBeDefined();
    expect(received[1]?.authorization).toBeUndefined();
  });
});

describe("remote probe endpoint", () => {
  it("rejects unsigned requests", async () => {
    const response = await handleRemoteProbe(
      new Request("https://scout.example/probe", { method: "POST", body: "{}" }),
      "secret",
    );
    expect(response.status).toBe(401);
  });
});
