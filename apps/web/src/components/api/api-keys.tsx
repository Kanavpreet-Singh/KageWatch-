"use client";

import { Check, Copy } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createApiKeyAction, revokeApiKeyAction } from "@/app/app/actions";
import { DateTime } from "@/components/app/time";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm";
import { Field, Input, Select } from "@/components/ui/field";
import { Panel } from "@/components/ui/page";

type Key = { id: string; name: string; prefix: string; scope: "read" | "write"; lastUsedAt: Date | null };

export function ApiKeys({ keys }: { keys: Key[] }) {
  const [name, setName] = useState("");
  const [scope, setScope] = useState<Key["scope"]>("read");
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Panel title="Keys">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const result = await createApiKeyAction({ name, scope });
            if (!result.ok) return void toast.error(result.error);
            setCreated(result.data.key);
            setCopied(false);
            setName("");
          });
        }}
      >
        <Field label="Key name">
          {(p) => <Input {...p} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Deploy pipeline" />}
        </Field>
        <Field label="May">
          {(p) => (
            <Select {...p} value={scope} onChange={(e) => setScope(e.target.value as Key["scope"])}>
              <option value="read">Read monitors and incidents</option>
              <option value="write">Read and change monitors</option>
            </Select>
          )}
        </Field>
        <Button type="submit" pending={pending} disabled={!name.trim()}>
          Create key
        </Button>
      </form>

      {created && (
        <div className="mt-5 rounded-control border border-kin/40 bg-kin/10 p-3">
          <p className="text-xs text-kin">Copy this key now. Only a fingerprint is stored, so it cannot be shown again.</p>
          <div className="mt-2 flex gap-2">
            <Input readOnly value={created} aria-label="New API key" className="font-mono text-xs" onFocus={(e) => e.target.select()} />
            <Button
              variant="outline"
              size="icon"
              className="size-10"
              aria-label="Copy key"
              onClick={async () => {
                await navigator.clipboard.writeText(created);
                setCopied(true);
              }}
            >
              {copied ? <Check className="size-4 text-seiji" /> : <Copy className="size-4" />}
            </Button>
          </div>
        </div>
      )}

      {keys.length > 0 && (
        <ul className="mt-5 divide-y divide-line border-t border-line">
          {keys.map((key) => (
            <li key={key.id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">{key.name}</span>
                <span className="block text-xs text-stone">
                  <span className="font-mono">{key.prefix}…</span>, {key.scope}.{" "}
                  {key.lastUsedAt ? (
                    <>
                      Last used <DateTime date={key.lastUsedAt} />
                    </>
                  ) : (
                    "Never used"
                  )}
                </span>
              </span>
              <ConfirmButton
                label="Revoke"
                title={`Revoke ${key.name}?`}
                description="Anything using this key stops working immediately."
                onConfirm={async () => {
                  const result = await revokeApiKeyAction(key.id);
                  if (!result.ok) return void toast.error(result.error);
                  setCreated(null);
                  toast.success("Key revoked");
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
