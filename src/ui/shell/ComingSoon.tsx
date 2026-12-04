"use client";
import Link from "next/link";
import { useT } from "../i18n/provider";

export function ComingSoon() {
  const { t } = useT();
  return (
    <div className="notice">
      <h1>{t("soon.title")}</h1>
      <p>{t("soon.text")}</p>
      <Link className="btn" href="/">
        {t("nav.home")}
      </Link>
    </div>
  );
}