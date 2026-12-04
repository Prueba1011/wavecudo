"use client";
import { useT } from "../i18n/provider";

export function SkipLink() {
  const { t } = useT();
  return (
    <a className="sr-only" href="#main">
      {t("common.skip")}
    </a>
  );
}