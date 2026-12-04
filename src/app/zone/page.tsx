import { resolveLang } from "@/ui/i18n/server";
import { PageShell } from "@/ui/shell/PageShell";
import { ZoneClient } from "@/ui/zone/ZoneClient";

export const dynamic = "force-dynamic";

export default async function ZonePage({ searchParams }: { searchParams: Promise<{ lang?: string; z?: string }> }) {
  const params = await searchParams;
  const lang = await resolveLang(params.lang);
  const id = typeof params.z === "string" ? params.z : null;
  return (
    <PageShell lang={lang} role="zone">
      <ZoneClient zoneId={id} />
    </PageShell>
  );
}