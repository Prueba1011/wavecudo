"use client";
import dynamic from "next/dynamic";
import { useT } from "../i18n/provider";

const Map3DPage = dynamic(() => import("./Map3DPage").then((m) => m.Map3DPage), {
  ssr: false,
  loading: () => <Loading />,
});

function Loading() {
  const { t } = useT();
  return (
    <div className="loading" role="status">
      <p>{t("common.loading")}</p>
    </div>
  );
}

export function Map3DClient({ search }: { search: Record<string, string> }) {
  return <Map3DPage search={search} />;
}
