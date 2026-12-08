import Link from "next/link";
import { Torii } from "@/components/landing/torii";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-svh place-items-center px-6 text-center">
      <div className="flex flex-col items-center">
        <Torii className="w-64 opacity-90 [&_#gate]:fill-line-strong" />
        <h1 className="mt-4 font-display text-4xl font-bold">There is no path here</h1>
        <p className="mt-3 max-w-sm text-sm text-mist">The page does not exist, or it belongs to a workspace you cannot see.</p>
        <Button asChild className="mt-6">
          <Link href="/">Back to the watchtower</Link>
        </Button>
      </div>
    </main>
  );
}
