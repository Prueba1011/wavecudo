import { PageShell } from "@/ui/shell/PageShell";
import { ComingSoon } from "@/ui/shell/ComingSoon";
import { resolveLang } from "@/ui/i18n/server";

export const dynamic = "force-dynamic";

// Replaced by a later step of the project.
export default async function Page({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const lang = await resolveLang((await searchParams).lang);
  return (
    <PageShell lang={lang} role="brigade" narrow>
      <ComingSoon />
    </PageShell>
  );
}