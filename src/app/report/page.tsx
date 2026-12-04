import { resolveLang } from "@/ui/i18n/server";
import { ReportBar } from "@/ui/report/ReportBar";
import { ReportFlow } from "@/ui/report/ReportFlow";
import { PageShell } from "@/ui/shell/PageShell";

export const dynamic = "force-dynamic";

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ lang?: string; z?: string; type?: string }> }) {
  const params = await searchParams;
  const lang = await resolveLang(params.lang);
  const zone = typeof params.z === "string" && /^[A-Za-z][1-9]\d*$/.test(params.z) ? params.z.toUpperCase() : null;
  const type = params.type === "water" || params.type === "containers" || params.type === "dried" ? params.type : null;
  return (
    <PageShell lang={lang} role={null} narrow bar={<ReportBar zoneId={zone} />}>
      <ReportFlow zoneId={zone} initialType={type} />
    </PageShell>
  );
}