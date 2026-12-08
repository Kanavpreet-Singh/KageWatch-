import type { Metadata } from "next";
import { ApiKeys } from "@/components/api/api-keys";
import { PageHeader, Panel } from "@/components/ui/page";
import { server } from "@/server";
import { listApiKeys } from "@/server/services/api-keys";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "API" };

export default async function ApiKeysPage() {
  const viewer = await requireViewer();
  const isOwner = viewer.role === "owner";
  const base = `${server().env.appUrl}/api/v1`;

  return (
    <>
      <PageHeader title="API" description="Manage monitors and read incidents from scripts and CI." />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        {isOwner ? (
          <ApiKeys keys={await listApiKeys(viewer)} />
        ) : (
          <Panel title="Keys">
            <p className="text-sm text-mist">Only workspace owners can create or revoke keys.</p>
          </Panel>
        )}
        <Panel title="Using the API">
          <p className="text-sm text-mist">Send a key as a bearer token. Each key may make 120 requests a minute.</p>
          <pre className="mt-4 overflow-x-auto rounded-control border border-line bg-sumi p-4 font-mono text-xs leading-relaxed">{`# List monitors
curl -H "Authorization: Bearer $KEY" ${base}/monitors

# Add a monitor (write key)
curl -X POST -H "Authorization: Bearer $KEY" \\
  -d '{"name":"API","url":"https://example.com"}' \\
  ${base}/monitors

# Pause, resume or delete
curl -X PATCH -H "Authorization: Bearer $KEY" \\
  -d '{"paused":true}' ${base}/monitors/<id>
curl -X DELETE -H "Authorization: Bearer $KEY" ${base}/monitors/<id>

# Open incidents
curl -H "Authorization: Bearer $KEY" "${base}/incidents?state=active"`}</pre>
        </Panel>
      </div>
    </>
  );
}
