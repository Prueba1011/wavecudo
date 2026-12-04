"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { LanguageButton } from "./LanguageButton";
import { Mark } from "./Mark";

export type Role = "zone" | "team" | "map3d" | "agents" | "brigade" | null;

const LINKS: { href: string; label: Key; role?: Role }[] = [
  { href: "/", label: "nav.home" },
  { href: "/how-it-works", label: "nav.how" },
  { href: "/team", label: "nav.team", role: "team" },
  { href: "/map3d", label: "nav.map3d", role: "map3d" },
  { href: "/agents", label: "nav.agents", role: "agents" },
];

/** The shared header: the mark, the page's role, the links and the language button. Home and How it works show the mark alone. */
export function Header({ role }: { role: Role }) {
  const { t, lang } = useT();
  const pathname = usePathname();
  const links = LINKS.filter((l) => !(role && l.role === role));
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Mark />
        {role ? <span className="role">{t(`role.${role}` as Key)}</span> : null}
        <nav className="nav" aria-label={t("nav.label")}>
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined} lang={lang}>
              {t(l.label)}
            </Link>
          ))}
        </nav>
        <LanguageButton />
      </div>
    </header>
  );
}