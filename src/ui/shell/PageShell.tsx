import type { ReactNode } from "react";
import type { Lang } from "@/model/types";
import { LangProvider } from "../i18n/provider";
import { Header, type Role } from "./Header";
import { SkipLink } from "./SkipLink";

/** The frame of a page, rendered on the server: the language, the header and the main area. */
export function PageShell({ lang, role, narrow, bar, children }: { lang: Lang; role: Role; narrow?: boolean; bar?: ReactNode; children: ReactNode }) {
  return (
    <LangProvider initial={lang}>
      <SkipLink />
      {bar ?? <Header role={role} />}
      <main id="main" className={`page${narrow ? " page-narrow" : ""}`}>
        {children}
      </main>
    </LangProvider>
  );
}