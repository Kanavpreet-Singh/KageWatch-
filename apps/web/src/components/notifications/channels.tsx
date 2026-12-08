"use client";

import type { ChannelType } from "@kagewatch/core";
import { Hash, Mail, Plus, Send, Webhook } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createChannelAction, deleteChannelAction, testChannelAction, updateChannelAction } from "@/app/app/actions";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Toggle } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import type { ChannelView } from "@/server/services/channels";

type MonitorOption = { id: string; name: string };

const ICONS = { email: Mail, slack: Hash, webhook: Webhook };

const DELAYS = [
  [0, "Immediately"],
  [60, "After 1 minute down"],
  [300, "After 5 minutes down"],
  [900, "After 15 minutes down"],
] as const;

type Preferences = {
  name: string;
  enabled: boolean;
  notifyOnDown: boolean;
  notifyOnRecovery: boolean;
  delaySeconds: number;
  monitorIds: string[] | null;
};

const DEFAULTS: Preferences = {
  name: "",
  enabled: true,
  notifyOnDown: true,
  notifyOnRecovery: true,
  delaySeconds: 0,
  monitorIds: null,
};

const newSecret = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");

function ChannelEditor({
  channel,
  monitors,
  onDone,
}: {
  channel: ChannelView | null;
  monitors: MonitorOption[];
  onDone: () => void;
}) {
  const [type, setType] = useState<ChannelType>(channel?.type ?? "email");
  const [destination, setDestination] = useState("");
  const [secret, setSecret] = useState(newSecret);
  const [prefs, setPrefs] = useState<Preferences>(channel ?? DEFAULTS);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof Preferences>(key: K, value: Preferences[K]) => setPrefs((p) => ({ ...p, [key]: value }));

  const save = () =>
    startTransition(async () => {
      const preferences: Preferences = {
        name: prefs.name,
        enabled: prefs.enabled,
        notifyOnDown: prefs.notifyOnDown,
        notifyOnRecovery: prefs.notifyOnRecovery,
        delaySeconds: prefs.delaySeconds,
        monitorIds: prefs.monitorIds,
      };
      const config =
        type === "email"
          ? { type, to: destination }
          : type === "slack"
            ? { type, url: destination }
            : { type, url: destination, secret };
      const result = channel
        ? await updateChannelAction(channel.id, preferences)
        : await createChannelAction({ config, preferences });
      if (!result.ok) {
        setErrors(result.fields);
        toast.error(result.error);
        return;
      }
      toast.success(channel ? "Changes saved" : "Channel added. Send a test to confirm it works.");
      onDone();
    });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="flex flex-col gap-5"
    >
      {!channel && (
        <>
          <Segmented
            label="Channel type"
            value={type}
            onChange={(t) => {
              setType(t);
              setDestination("");
              setErrors({});
            }}
            options={[
              { value: "email", label: "Email" },
              { value: "slack", label: "Slack" },
              { value: "webhook", label: "Webhook" },
            ]}
          />
          <Field
            label={type === "email" ? "Send to" : type === "slack" ? "Slack incoming webhook URL" : "Endpoint URL"}
            error={errors.to ?? errors.url}
            hint={type === "email" ? undefined : "Stored encrypted and not shown again"}
          >
            {(p) => (
              <Input
                {...p}
                required
                type={type === "email" ? "email" : "url"}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder={type === "email" ? "oncall@example.com" : type === "slack" ? "https://hooks.slack.com/services/…" : "https://example.com/alerts"}
              />
            )}
          </Field>
          {type === "webhook" && (
            <Field
              label="Signing secret"
              error={errors.secret}
              hint="Copy it now. Verify the X-KageWatch-Signature header with it."
            >
              {(p) => <Input {...p} value={secret} onChange={(e) => setSecret(e.target.value)} className="font-mono" />}
            </Field>
          )}
        </>
      )}

      <Field label="Channel name" error={errors.name}>
        {(p) => <Input {...p} required value={prefs.name} onChange={(e) => set("name", e.target.value)} placeholder="On-call" />}
      </Field>
      <Toggle label="Outage alerts" checked={prefs.notifyOnDown} onChange={(v) => set("notifyOnDown", v)} />
      <Toggle label="Recovery notices" checked={prefs.notifyOnRecovery} onChange={(v) => set("notifyOnRecovery", v)} />
      <Field label="Send outage alerts" hint="Outages shorter than this stay silent">
        {(p) => (
          <Select {...p} value={prefs.delaySeconds} onChange={(e) => set("delaySeconds", Number(e.target.value))}>
            {DELAYS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Monitors</legend>
        <Toggle
          label="All monitors"
          hint="Including ones added later"
          checked={prefs.monitorIds === null}
          onChange={(all) => set("monitorIds", all ? null : [])}
        />
        {prefs.monitorIds !== null && (
          <ul className="mt-3 max-h-40 space-y-2 overflow-y-auto rounded-control border border-line p-3">
            {monitors.map((m) => (
              <li key={m.id}>
                <label className="flex items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    className="accent-(--color-kin)"
                    checked={prefs.monitorIds!.includes(m.id)}
                    onChange={(e) =>
                      set(
                        "monitorIds",
                        e.target.checked ? [...prefs.monitorIds!, m.id] : prefs.monitorIds!.filter((id) => id !== m.id),
                      )
                    }
                  />
                  {m.name}
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <Button type="submit" pending={pending}>
        {channel ? "Save changes" : "Add channel"}
      </Button>
    </form>
  );
}

export function Channels({
  channels,
  monitors,
  canWrite,
}: {
  channels: ChannelView[];
  monitors: MonitorOption[];
  canWrite: boolean;
}) {
  const [editing, setEditing] = useState<ChannelView | "new" | null>(null);
  const [pending, startTransition] = useTransition();

  const add = canWrite && (
    <Button onClick={() => setEditing("new")}>
      <Plus className="size-4" /> Add a channel
    </Button>
  );

  return (
    <>
      <div className="panel">
        {channels.length === 0 ? (
          <EmptyState title="No messengers yet" action={add}>
            Add an email address, a Slack channel or a webhook to be told when something breaks.
          </EmptyState>
        ) : (
          <>
            <ul className="divide-y divide-line">
              {channels.map((channel) => {
                const Icon = ICONS[channel.type];
                const events = [channel.notifyOnDown && "outages", channel.notifyOnRecovery && "recoveries"].filter(Boolean);
                return (
                  <li key={channel.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                    <Icon className="size-5 text-mist" aria-label={channel.type} />
                    <span className="min-w-0 flex-1 basis-48">
                      <span className="block truncate font-medium">{channel.name}</span>
                      <span className="block truncate text-xs text-stone">
                        {channel.destination}. {events.length ? `Receives ${events.join(" and ")}` : "Receives nothing"}
                        {channel.monitorIds ? ` for ${channel.monitorIds.length} monitors` : ""}
                        {channel.enabled ? "" : ". Switched off"}
                      </span>
                    </span>
                    {canWrite && (
                      <span className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={pending || !channel.enabled}
                          onClick={() =>
                            startTransition(async () => {
                              const result = await testChannelAction(channel.id);
                              if (result.ok) toast.success("Test queued. Its outcome appears below in a few seconds.");
                              else toast.error(result.error);
                            })
                          }
                        >
                          <Send className="size-3.5" /> Send test
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setEditing(channel)}>
                          Edit
                        </Button>
                        <ConfirmButton
                          label="Remove"
                          title={`Remove ${channel.name}?`}
                          description="It will receive no further alerts, and its delivery history is deleted."
                          onConfirm={async () => {
                            const result = await deleteChannelAction(channel.id);
                            if (result.ok) toast.success("Channel removed");
                            else toast.error(result.error);
                          }}
                        />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {add && <div className="border-t border-line px-5 py-4">{add}</div>}
          </>
        )}
      </div>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === "new" ? "Add a channel" : "Edit channel"}
        side
      >
        {editing !== null && (
          <ChannelEditor channel={editing === "new" ? null : editing} monitors={monitors} onDone={() => setEditing(null)} />
        )}
      </Dialog>
    </>
  );
}
