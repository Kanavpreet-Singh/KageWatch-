import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import type { TLSSocket } from "node:tls";
import {
  checkTargetUrl,
  isPublicAddress,
  matchesStatus,
  normalizeHostname,
  type FailureKind,
  type HttpMethod,
  type ProbeOutcome,
  type RequestHeader,
} from "@kagewatch/core";

export type ProbeTarget = {
  url: string;
  method: HttpMethod;
  headers: RequestHeader[];
  body: string | null;
  timeoutMs: number;
  expectedStatus: string;
  bodyContains: string | null;
  followRedirects: boolean;
};

export type Resolver = (hostname: string) => Promise<LookupAddress[]>;

export type ProbeOptions = {
  /** Development and tests only. Empty in production. */
  allowPrivateHosts?: ReadonlySet<string>;
  resolve?: Resolver;
};

const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 512 * 1024;
const USER_AGENT = "KageWatch/1.0 (+https://github.com/Kanavpreet-Singh/KageWatch-)";

const systemResolver: Resolver = (hostname) =>
  new Promise((resolve, reject) => {
    dnsLookup(hostname, { all: true, verbatim: true }, (error, addresses) =>
      error ? reject(error) : resolve(addresses),
    );
  });

class ProbeError extends Error {
  constructor(
    readonly kind: FailureKind,
    message: string,
  ) {
    super(message);
  }
}

/**
 * The only DNS resolution that happens for a connection. The socket connects to
 * exactly the addresses approved here, so a name cannot answer with a public
 * address for the check and a private one for the connection.
 */
function guardedLookup(resolve: Resolver, allowPrivate: boolean, onResolved: (address: string) => void): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname).then(
      (addresses) => {
        if (addresses.length === 0) {
          return callback(new ProbeError("dns", `No addresses found for ${hostname}`), "", 4);
        }
        // One private record is enough to refuse the whole name.
        const forbidden = addresses.find((a) => !isPublicAddress(a.address));
        if (forbidden && !allowPrivate) {
          return callback(new ProbeError("blocked", `${hostname} resolves to a non-public address`), "", 4);
        }
        onResolved(addresses[0]!.address);
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0]!.address, addresses[0]!.family);
      },
      (error: NodeJS.ErrnoException) => callback(error, "", 4),
    );
  };
}

type Hop = {
  status: number;
  location: string | undefined;
  body: string;
  bytesRead: number;
  address: string | null;
  certificateExpiresAt: string | null;
};

/** Expiry of the certificate the server presented. Null for plain HTTP. */
function certificateExpiry(socket: unknown): string | null {
  const certificate = (socket as Partial<TLSSocket>).getPeerCertificate?.();
  const expires = certificate?.valid_to ? Date.parse(certificate.valid_to) : Number.NaN;
  return Number.isNaN(expires) ? null : new Date(expires).toISOString();
}

function requestOnce(
  url: URL,
  init: { method: HttpMethod; headers: Record<string, string>; body: string | null; keepBody: boolean },
  options: Required<ProbeOptions>,
  signal: AbortSignal,
): Promise<Hop> {
  const host = normalizeHostname(url.hostname);
  const allowPrivate = options.allowPrivateHosts.has(host);
  const check = checkTargetUrl(url.href, options.allowPrivateHosts);
  // Covers literal IP addresses, for which Node never calls `lookup`.
  if (!check.ok) return Promise.reject(new ProbeError("blocked", check.reason));

  let address: string | null = null;
  const transport = url.protocol === "https:" ? https : http;

  return new Promise<Hop>((resolve, reject) => {
    const headers: Record<string, string> = { ...init.headers };
    if (init.body !== null) headers["content-length"] = String(Buffer.byteLength(init.body));

    const request = transport.request(
      url,
      {
        method: init.method,
        headers,
        signal,
        // A fresh connection every time: reuse would hide DNS and TLS faults.
        agent: false,
        lookup: guardedLookup(options.resolve, allowPrivate, (a) => (address = a)),
      },
      (response) => {
        // Read now: the socket is gone once the response has been consumed.
        const certificateExpiresAt = certificateExpiry(response.socket);
        const chunks: Buffer[] = [];
        let bytesRead = 0;
        const finish = () =>
          resolve({
            status: response.statusCode ?? 0,
            location: response.headers.location,
            body: init.keepBody ? Buffer.concat(chunks).toString("utf8") : "",
            bytesRead,
            address: address ?? response.socket.remoteAddress ?? null,
            certificateExpiresAt,
          });

        response.on("data", (chunk: Buffer) => {
          const room = MAX_BODY_BYTES - bytesRead;
          bytesRead += Math.min(chunk.length, room);
          if (init.keepBody) chunks.push(chunk.subarray(0, room));
          if (chunk.length >= room) {
            finish();
            response.destroy();
          }
        });
        response.on("end", finish);
        response.on("error", reject);
      },
    );

    request.on("error", reject);
    request.end(init.body ?? undefined);
  });
}

function classify(error: unknown, timeoutMs: number): { kind: FailureKind; reason: string } {
  if (error instanceof ProbeError) return { kind: error.kind, reason: error.message };

  const { name, code = "", message = "Unknown error" } = error as NodeJS.ErrnoException;
  if (name === "AbortError" || name === "TimeoutError" || code === "ABORT_ERR" || code === "ETIMEDOUT") {
    return { kind: "timeout", reason: `No response within ${timeoutMs} ms` };
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return { kind: "dns", reason: `Could not resolve the host (${code})` };
  if (/CERT|TLS|SSL|SIGNATURE|SELF_SIGNED/.test(code)) return { kind: "tls", reason: `TLS failed: ${code}` };
  if (/^E(CONN|HOST|NET|PIPE|ADDR)/.test(code)) return { kind: "connection", reason: `Connection failed: ${code}` };
  if (code.startsWith("HPE_")) return { kind: "connection", reason: "The server sent a malformed HTTP response" };
  return { kind: "internal", reason: message.slice(0, 300) };
}

function initialHeaders(custom: RequestHeader[]): Record<string, string> {
  const headers: Record<string, string> = {
    "user-agent": USER_AGENT,
    accept: "*/*",
    "accept-encoding": "identity",
  };
  for (const { name, value } of custom) headers[name.toLowerCase()] = value;
  return headers;
}

export async function probe(target: ProbeTarget, options: ProbeOptions = {}): Promise<ProbeOutcome> {
  const resolved: Required<ProbeOptions> = {
    allowPrivateHosts: options.allowPrivateHosts ?? new Set(),
    resolve: options.resolve ?? systemResolver,
  };
  const checkedAt = new Date().toISOString();
  const started = performance.now();
  const signal = AbortSignal.timeout(target.timeoutMs);
  const details = {
    resolvedAddress: null as string | null,
    redirects: 0,
    bytesRead: 0,
    certificateExpiresAt: null as string | null,
  };
  const elapsed = () => Math.round(performance.now() - started);

  const failed = (kind: FailureKind, reason: string, statusCode: number | null): ProbeOutcome => ({
    ok: false,
    checkedAt,
    statusCode,
    latencyMs: kind === "timeout" || statusCode === null ? null : elapsed(),
    failureKind: kind,
    failureReason: reason.slice(0, 500),
    details,
  });

  try {
    const first = checkTargetUrl(target.url, resolved.allowPrivateHosts);
    if (!first.ok) return failed("blocked", first.reason, null);

    let url = first.url;
    let method = target.method;
    let body = target.body && method !== "GET" && method !== "HEAD" ? target.body : null;
    let headers = initialHeaders(target.headers);

    for (;;) {
      const hop = await requestOnce(
        url,
        { method, headers, body, keepBody: target.bodyContains !== null },
        resolved,
        signal,
      );
      details.resolvedAddress = hop.address;
      details.bytesRead = hop.bytesRead;
      // The monitored host's own certificate, not that of wherever it redirects to.
      if (details.redirects === 0) details.certificateExpiresAt = hop.certificateExpiresAt;

      const isRedirect = hop.status >= 300 && hop.status < 400 && hop.location;
      if (isRedirect && target.followRedirects) {
        if (++details.redirects > MAX_REDIRECTS) return failed("redirect", "Too many redirects", hop.status);

        const next = new URL(hop.location!, url);
        // Secrets in custom headers must not follow a redirect to another origin.
        if (next.origin !== url.origin) headers = initialHeaders([]);
        if (hop.status === 303 || ((hop.status === 301 || hop.status === 302) && method === "POST")) {
          method = "GET";
          body = null;
          delete headers["content-type"];
        }
        url = next;
        continue;
      }

      if (!matchesStatus(target.expectedStatus, hop.status)) {
        return failed("status", `Expected ${target.expectedStatus}, received ${hop.status}`, hop.status);
      }
      if (target.bodyContains !== null && !hop.body.includes(target.bodyContains)) {
        return failed("content", "The response did not contain the expected text", hop.status);
      }
      return {
        ok: true,
        checkedAt,
        statusCode: hop.status,
        latencyMs: elapsed(),
        failureKind: null,
        failureReason: null,
        details,
      };
    }
  } catch (error) {
    const { kind, reason } = classify(signal.aborted ? signal.reason : error, target.timeoutMs);
    return failed(kind, reason, null);
  }
}
