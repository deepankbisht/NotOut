"use client";

import Link from "next/link";
import {usePathname} from "next/navigation";
import {CircleHelp} from "lucide-react";
import {BrandLogo} from "./brand-logo";

const links = [
  {href: "/play", label: "Play"},
  {href: "/daily", label: "Daily"},
  {href: "/rankings", label: "Rankings"},
  {href: "/squads", label: "Archive"},
];

export function SiteHeader() {
  const path = usePathname();
  return <header className="site-header">
    <div className="header-inner">
      <Link className="wordmark" href="/" aria-label="100xCricket home">
        <BrandLogo />
      </Link>
      <nav aria-label="Main navigation">
        {links.map(({href, label}) => <Link key={href} href={href}
          aria-current={(path.startsWith(href) || href === "/play" && path === "/free"
            || href === "/squads" && path.startsWith("/seasons/")) ? "page" : undefined}>{label}</Link>)}
      </nav>
      <Link href="/how-to-play" className="quiet help-button" aria-label="How to play"><CircleHelp size={17} /><span>How to play</span></Link>
    </div>
  </header>;
}

export function SiteFooter() {
  return <footer className="shell">
    <span>100xCricket</span>
    <span>Match data from <a href="https://cricsheet.org/licensing/" target="_blank" rel="noreferrer">Cricsheet</a></span>
  </footer>;
}
