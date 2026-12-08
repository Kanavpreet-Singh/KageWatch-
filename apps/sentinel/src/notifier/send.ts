import type { ChannelConfig, NotificationPayload, RequestHeader } from "@kagewatch/core";
import { signWebhook } from "@kagewatch/core/crypto";
import { probe } from "@kagewatch/probe";
import nodemailer, { type Transporter } from "nodemailer";
import type { Config } from "../config";

/** A failure that retrying cannot fix. */
export class PermanentDeliveryError extends Error {}

export type Sender = (channel: ChannelConfig, payload: NotificationPayload, deliveryId: string) => Promise<void>;

export function message(payload: NotificationPayload, appUrl: string) {
  const { monitor, incident, event, certificate } = payload;
  if (event === "certificate" && certificate) {
    const left = certificate.daysLeft === 1 ? "1 day" : `${Math.max(0, certificate.daysLeft)} days`;
    return {
      subject: `Certificate expiring: ${monitor.name}`,
      text: [
        `The TLS certificate for ${monitor.name} expires in ${left}.`,
        `Target: ${monitor.url}`,
        `Expires: ${certificate.expiresAt}`,
        `Monitor: ${appUrl}/app/monitors/${monitor.id}`,
      ].join("\n"),
    };
  }
  const subject =
    event === "down"
      ? `Down: ${monitor.name}`
      : event === "recovery"
        ? `Recovered: ${monitor.name}`
        : "KageWatch test notification";

  const lines =
    event === "test"
      ? ["This channel is set up correctly. Alerts from KageWatch will arrive here."]
      : [
          event === "down" ? `${monitor.name} is down.` : `${monitor.name} has recovered.`,
          monitor.url ? `Target: ${monitor.url}` : "",
          incident ? `Cause: ${incident.summary}` : "",
          incident ? `Started: ${incident.startedAt}` : "",
          incident?.resolvedAt ? `Resolved: ${incident.resolvedAt}` : "",
          incident ? `Timeline: ${appUrl}/app/incidents/${incident.id}` : "",
        ].filter(Boolean);

  return { subject, text: lines.join("\n") };
}

export function createSender(config: Config): Sender {
  let mailer: Transporter | null = null;

  /** User-supplied URLs go through the probe, which enforces the SSRF rules. */
  const post = async (url: string, body: string, headers: RequestHeader[]) => {
    const outcome = await probe(
      {
        url,
        method: "POST",
        headers: [{ name: "Content-Type", value: "application/json" }, ...headers],
        body,
        timeoutMs: 10_000,
        expectedStatus: "200-299",
        bodyContains: null,
        followRedirects: false,
      },
      { allowPrivateHosts: config.allowPrivateHosts },
    );
    if (outcome.ok) return;
    if (outcome.failureKind === "blocked") throw new PermanentDeliveryError(outcome.failureReason!);
    throw new Error(outcome.failureReason ?? "Delivery failed");
  };

  return async (channel, payload, deliveryId) => {
    const { subject, text } = message(payload, config.appUrl);

    if (channel.type === "email") {
      if (!config.smtpUrl) throw new PermanentDeliveryError("Email is not configured on this deployment");
      mailer ??= nodemailer.createTransport(config.smtpUrl);
      await mailer.sendMail({
        from: config.mailFrom,
        to: channel.to,
        subject,
        text,
        // Lets a mail server discard a duplicate if we had to send twice.
        messageId: `<${deliveryId}@kagewatch>`,
      });
      return;
    }

    if (channel.type === "slack") {
      await post(channel.url, JSON.stringify({ text: `*${subject}*\n${text}` }), []);
      return;
    }

    const body = JSON.stringify({ id: deliveryId, ...payload });
    const timestamp = Math.floor(Date.now() / 1000);
    await post(channel.url, body, [
      { name: "X-KageWatch-Event", value: payload.event },
      { name: "X-KageWatch-Delivery", value: deliveryId },
      { name: "X-KageWatch-Timestamp", value: String(timestamp) },
      { name: "X-KageWatch-Signature", value: `sha256=${signWebhook(body, channel.secret, timestamp)}` },
    ]);
  };
}
