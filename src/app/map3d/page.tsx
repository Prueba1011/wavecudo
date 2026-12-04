import { Map3DClient } from "@/ui/map3d/Map3DClient";
import { resolveLang } from "@/ui/i18n/server";
import { PageShell } from "@/ui/shell/PageShell";
export const dynamic = "force-dynamic";
export default async function Map3DPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const lang = await resolveLang(params.lang);
  const search: Record<string, string> = {};
  for (const key of ["engine", "test", "day"]) {
    const v = params[key];
    if (typeof v === "string") search[key] = v;
  }
  return (
    <PageShell lang={lang} role="map3d">
      <Map3DClient search={search} />
    </PageShell>
  );
}