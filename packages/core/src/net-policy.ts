import ipaddr from "ipaddr.js";

/**
 * Rules for what a monitor may point at. These run when a monitor is saved and
 * again inside the probe, at connect time.
 */

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];
const BLOCKED_HOSTS = new Set(["localhost", "metadata", "metadata.google.internal"]);

/** True only for addresses routable on the public internet. */
export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  const parsed = ipaddr.parse(address);

  if (parsed.kind() === "ipv4") return parsed.range() === "unicast";

  const v6 = parsed as ipaddr.IPv6;
  if (v6.isIPv4MappedAddress()) return isPublicAddress(v6.toIPv4Address().toString());
  // 2000::/3 is the only globally routable unicast space.
  return v6.range() === "unicast" && v6.match(ipaddr.IPv6.parse("2000::"), 3);
}

export function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

export type UrlCheck = { ok: true; url: URL } | { ok: false; reason: string };

export function checkTargetUrl(input: string, allowPrivateHosts: ReadonlySet<string> = new Set()): UrlCheck {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, reason: "Enter a full URL, including https://" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: "Only http and https URLs can be monitored" };
  }
  if (url.username || url.password) {
    return { ok: false, reason: "Put credentials in a request header, not in the URL" };
  }

  const host = normalizeHostname(url.hostname);
  if (allowPrivateHosts.has(host)) return { ok: true, url };

  if (ipaddr.isValid(host)) {
    return isPublicAddress(host)
      ? { ok: true, url }
      : { ok: false, reason: "Private, loopback and reserved addresses cannot be monitored" };
  }
  if (BLOCKED_HOSTS.has(host) || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s)) || !host.includes(".")) {
    return { ok: false, reason: "Internal hostnames cannot be monitored" };
  }
  return { ok: true, url };
}

const FORBIDDEN_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "upgrade",
  "keep-alive",
  "te",
  "trailer",
  "expect",
  "proxy-authorization",
  "proxy-connection",
  "forwarded",
  "via",
  "metadata",
  "metadata-flavor",
]);

const FORBIDDEN_HEADER_PREFIXES = ["x-forwarded-", "x-aws-ec2-metadata", "x-metadata-", "sec-", "proxy-"];

export function checkRequestHeader(name: string, value: string): string | null {
  if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) return `"${name}" is not a valid header name`;
  const lower = name.toLowerCase();
  if (FORBIDDEN_HEADERS.has(lower) || FORBIDDEN_HEADER_PREFIXES.some((p) => lower.startsWith(p))) {
    return `The ${name} header cannot be set by a monitor`;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000a-\u001f\u007f]/.test(value)) return `${name} contains control characters`;
  return null;
}
