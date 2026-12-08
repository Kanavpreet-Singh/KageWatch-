/**
 * Plain-language pointers drawn from the evidence KageWatch has. These are
 * indications of where to look, not a root-cause analysis.
 */
const INDICATORS: Record<string, string> = {
  status: "The server answered, but with an unexpected status. Look at the application and its upstream dependencies.",
  content: "The server answered successfully but the expected text was missing. A bad deploy or an error page can do this.",
  timeout: "Requests were not answered in time. The service may be overloaded or stuck on a slow dependency.",
  connection: "No connection could be made. Check that the process is listening and that firewalls allow it.",
  dns: "The hostname did not resolve. Check the DNS records and the domain's expiry.",
  tls: "The TLS handshake failed. Check the certificate's expiry, chain and hostname.",
  redirect: "The target redirected too many times, which usually means a redirect loop.",
  blocked: "The target resolved to an address KageWatch refuses to contact. Check where DNS now points.",
  internal: "The check failed in an unexpected way. The raw results below carry the detail.",
};

export function diagnose(
  kind: string,
  failing: number,
  total: number,
): { indicator: string; scope: string } {
  if (kind === "heartbeat") {
    return {
      indicator: "The job did not report in. Check that it was scheduled, that it started and that it finished successfully.",
      scope: "Nothing is probed for a heartbeat, so this says the job was silent, not why.",
    };
  }
  return {
    indicator: INDICATORS[kind] ?? INDICATORS.internal!,
    scope:
      failing >= total && total > 1
        ? "Every region saw the failure, which points at the service itself rather than the network path."
        : total > 1
          ? "Only some regions saw the failure. A regional network, CDN or DNS problem is possible."
          : "Only one region watches this monitor, so a network problem on that path cannot be ruled out.",
  };
}
