import { z } from "zod";
import { checkTargetUrl } from "./net-policy";

export const CHANNEL_TYPES = ["email", "slack", "webhook"] as const;
export type ChannelType = (typeof CHANNEL_TYPES)[number];

export type ChannelConfig =
  | { type: "email"; to: string }
  | { type: "slack"; url: string }
  | { type: "webhook"; url: string; secret: string };

export function channelConfigSchema(allowPrivateHosts: ReadonlySet<string> = new Set()) {
  const url = z
    .string()
    .trim()
    .max(2048)
    .superRefine((value, ctx) => {
      const check = checkTargetUrl(value, allowPrivateHosts);
      if (!check.ok) ctx.addIssue({ code: "custom", message: check.reason });
    });

  return z.discriminatedUnion("type", [
    z.object({ type: z.literal("email"), to: z.email("Enter an email address") }),
    z.object({
      type: z.literal("slack"),
      url: url.refine(
        (v) => v.startsWith("https://hooks.slack.com/") || allowPrivateHosts.size > 0,
        "Paste an incoming webhook URL from hooks.slack.com",
      ),
    }),
    z.object({ type: z.literal("webhook"), url, secret: z.string().min(16, "Use at least 16 characters").max(200) }),
  ]);
}

export type NotificationPayload = {
  event: "down" | "recovery" | "test" | "certificate";
  monitor: { id: string; name: string; url: string };
  incident: {
    id: string;
    startedAt: string;
    resolvedAt: string | null;
    summary: string;
  } | null;
  certificate?: { expiresAt: string; daysLeft: number };
};
