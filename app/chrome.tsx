"use client";

import Link from "next/link";
import {usePathname} from "next/navigation";
import {CalendarDays, CircleHelp, LibraryBig, Trophy, Zap} from "lucide-react";

const links = [
  {href: "/play", label: "Play"},
  {href: "/daily", label: "Daily", icon: CalendarDays},
  {href: "/rankings", label: "Rankings", icon: Trophy},
  {href: "/squads", label: "Squads", icon: LibraryBig},
];

export function SiteHeader() {
  const path = usePathname();
  return <header className="site-header">
    <div className="header-inner">
      <Link className="wordmark" href="/" aria-label="100xCricket home">
        <span className="brand-icon"><Zap size={20} fill="currentColor" strokeWidth={2.5} /></span>
        <span>100<span className="brand-x">x</span>Cricket</span>
      </Link>
      <nav aria-label="Main navigation">
        {links.map(({href, label, icon: Icon}) => <Link key={href} href={href}
          aria-current={(path.startsWith(href) || href === "/play" && path === "/free") ? "page" : undefined}>
          {Icon && <Icon size={16} />}<span>{label}</span>
        </Link>)}
      </nav>
      <Link href="/how-to-play" className="quiet help-button" aria-label="How to play"><CircleHelp size={18} /><span>How to play</span></Link>
    </div>
  </header>;
}

export function SiteFooter() {
  return <footer className="shell">
    <span>100xCricket</span>
    <span>Historical match data by <a href="https://cricsheet.org/licensing/" target="_blank" rel="noreferrer">Cricsheet · ODC-By 1.0</a></span>
  </footer>;
}
