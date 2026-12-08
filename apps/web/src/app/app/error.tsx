"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <EmptyState title="This page could not be loaded" action={<Button onClick={reset}>Try again</Button>} className="panel">
      Monitoring is not affected: the sentinel runs separately from the dashboard.
      {error.digest ? ` Reference ${error.digest}.` : ""}
    </EmptyState>
  );
}
