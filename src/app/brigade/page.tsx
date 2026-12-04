import { BrigadeClient } from "@/ui/brigade/BrigadeClient";
import { resolveLang } from "@/ui/i18n/server";
import { PageShell } from "@/ui/shell/PageShell";

export const dynamic = "force-dynamic";

export default async function BrigadePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const lang = await resolveLang(params.lang);
  const search: Record<string, string> = {};
  for (const key of ["route", "date", "brigade", "c"]) {
    const v = params[key];
    if (typeof v === "string") search[key] = v;
  }
  return (
    <PageShell lang={lang} role="brigade" narrow>
      <BrigadeClient search={search} />
    </PageShell>
  );
}
