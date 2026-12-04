import { resolveLang } from "@/ui/i18n/server";
import { PageShell } from "@/ui/shell/PageShell";
import { TeamClient } from "@/ui/team/TeamClient";

export const dynamic = "force-dynamic";

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const lang = await resolveLang((await searchParams).lang);
  return (
    <PageShell lang={lang} role="team">
      <TeamClient />
    </PageShell>
  );
}
