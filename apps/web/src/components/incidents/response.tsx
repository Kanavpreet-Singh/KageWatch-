"use client";

import { Hand } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { acknowledgeIncidentAction, addIncidentNoteAction } from "@/app/app/actions";
import { Button } from "@/components/ui/button";
import { Field, Textarea, Toggle } from "@/components/ui/field";

export function AcknowledgeButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      pending={pending}
      title="Tells your team you are on it, and stops alerts still waiting out a delay"
      onClick={() =>
        startTransition(async () => {
          const result = await acknowledgeIncidentAction(id);
          if (result.ok) toast.success("Acknowledged");
          else toast.error(result.error);
        })
      }
    >
      <Hand className="size-3.5" /> Acknowledge
    </Button>
  );
}

export function NoteForm({ id }: { id: string }) {
  const [message, setMessage] = useState("");
  const [isPublic, setPublic] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="mt-6 space-y-3 border-t border-line pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await addIncidentNoteAction(id, { message, public: isPublic });
          if (!result.ok) return void toast.error(result.error);
          toast.success(isPublic ? "Update published" : "Note added");
          setMessage("");
        });
      }}
    >
      <Field label="Add to the timeline">
        {(props) => (
          <Textarea
            {...props}
            value={message}
            maxLength={1000}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="What have you found, or what should customers know?"
            className="font-sans"
          />
        )}
      </Field>
      <Toggle
        label="Show on status pages"
        hint={isPublic ? "Anyone can read this. Your name is not shown." : "Only your team can read this."}
        checked={isPublic}
        onChange={setPublic}
      />
      <Button type="submit" size="sm" pending={pending} disabled={!message.trim()}>
        {isPublic ? "Publish update" : "Add note"}
      </Button>
    </form>
  );
}
