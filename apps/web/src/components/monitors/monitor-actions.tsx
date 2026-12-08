"use client";

import { Pause, Pencil, Play, RotateCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { checkNowAction, deleteMonitorAction, setPausedAction } from "@/app/app/actions";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm";
import type { ActionResult } from "@/lib/action";

export function MonitorActions({
  id,
  name,
  paused,
  checkable = true,
}: {
  id: string;
  name: string;
  paused: boolean;
  checkable?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [running, setRunning] = useState<"pause" | "check" | null>(null);

  const run = (key: "pause" | "check", action: () => Promise<ActionResult<void>>, success: string) => {
    setRunning(key);
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(success);
      else toast.error(result.error);
      setRunning(null);
    });
  };

  return (
    <>
      {!paused && checkable && (
        <Button
          variant="outline"
          size="sm"
          pending={pending && running === "check"}
          onClick={() => run("check", () => checkNowAction(id), "Check scheduled. Results arrive in a few seconds.")}
        >
          <RotateCw className="size-3.5" /> Check now
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        pending={pending && running === "pause"}
        onClick={() => run("pause", () => setPausedAction(id, !paused), paused ? "Monitoring resumed" : "Monitoring paused")}
      >
        {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
        {paused ? "Resume" : "Pause"}
      </Button>
      <Button asChild variant="outline" size="sm">
        <Link href={`/app/monitors/${id}/edit`}>
          <Pencil className="size-3.5" /> Edit
        </Link>
      </Button>
      <ConfirmButton
        label="Delete"
        title={`Delete ${name}?`}
        description="Its check history and incidents are deleted with it. This cannot be undone."
        onConfirm={async () => {
          const result = await deleteMonitorAction(id);
          if (!result.ok) return void toast.error(result.error);
          toast.success("Monitor deleted");
          router.push("/app/monitors");
        }}
      />
    </>
  );
}
