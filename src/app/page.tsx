import { HomeClient } from "@/ui/home/HomeClient";
import { resolveLang } from "@/ui/i18n/server";
import { PageShell } from "@/ui/shell/PageShell";

export const dynamic = "force-dynamic";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const lang = await resolveLang((await searchParams).lang);
  return (
    <PageShell lang={lang} role={null}>
      <HomeClient />
    </PageShell>
  );
}