import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HeartbeatForm } from "@/components/monitors/heartbeat-form";
import { PageHeader } from "@/components/ui/page";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Add a heartbeat" };

export default async function NewHeartbeatPage() {
  const viewer = await requireViewer();
  if (viewer.role === "viewer") redirect("/app/monitors");

  return (
    <>
      <PageHeader
        title="Add a heartbeat"
        description="For cron jobs and workers that have no address to check. They call KageWatch, and silence raises an incident."
      />
      <HeartbeatForm />
    </>
  );
}
