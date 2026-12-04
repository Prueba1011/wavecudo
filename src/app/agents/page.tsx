import path from "node:path";
import { AgentsClient } from "@/ui/agents/AgentsClient";
import { resolveLang } from "@/ui/i18n/server";
import { PageShell } from "@/ui/shell/PageShell";

export const dynamic = "force-dynamic";

export default async function AgentsPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const lang = await resolveLang((await searchParams).lang);
  // the real path of the built stdio entry on this server, for the assistant's config
  const stdioPath = path.join(/*turbopackIgnore: true*/ process.cwd(), "dist", "mcp", "stdio.js").replace(/\\/g, "/");
  return (
    <PageShell lang={lang} role="agents" narrow>
      <AgentsClient stdioPath={stdioPath} />
    </PageShell>
  );
}
