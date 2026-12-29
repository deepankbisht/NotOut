"use client";

import Link from "next/link";
import {usePathname} from "next/navigation";
import {useState} from "react";
import {CircleHelp, Moon, Sun} from "lucide-react";
import {brandName} from "../lib/brand";
import {BrandLogo} from "./brand-logo";

const links = [
  {href: "/", label: "Home"},
  {href: "/play", label: "Solo"},
  {href: "/daily", label: "Daily"},
  {href: "/free", label: "Free"},
  {href: "/multiplayer", label: "Multiplayer"},
  {href: "/rankings", label: "Rankings"},
  {href: "/squads", label: "Archive"},
];

export function SiteHeader({initialTheme}: {initialTheme: "pavilion" | "night"}) {
  const path = usePathname();
  const [theme, setTheme] = useState(initialTheme);
  const target = theme === "night" ? "Light mode" : "Dark mode";
  function switchTheme() {
    const next = theme === "night" ? "pavilion" : "night";
    document.documentElement.dataset.theme = next;
    setTheme(next);
    try {
      const secure = location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `cricket_theme=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    } catch {
      // The current tab still switches if browser preferences block cookies.
    }
  }
  return <header className="site-header">
    <div className="header-inner">
      <Link className="wordmark" href="/" aria-label={`${brandName} home`}>
        <BrandLogo />
      </Link>
      <nav aria-label="Main navigation">
        {links.map(({href, label}, index) => <Link key={href} href={href}
          aria-current={path === href || path.startsWith(href + "/")
            || (href === "/squads" && path.startsWith("/seasons/")) ? "page" : undefined}><span className="nav-index" aria-hidden="true">0{index + 1}</span>{label}<span className="nav-indicator" aria-hidden="true">↗</span></Link>)}
      </nav>
      <div className="header-tools">
        <Link href="/how-to-play" className="quiet help-button" aria-label="How to play"><CircleHelp size={17} /><span>How to play</span></Link>
        <button className="theme-switch" type="button" onClick={switchTheme} aria-label={`Switch to ${target}`} title={`Switch to ${target}`}>
          {theme === "night" ? <Sun size={17} /> : <Moon size={16} />}<span>{target}</span>
        </button>
      </div>
    </div>
  </header>;
}

export function SiteFooter() {
  return <footer className="shell">
    <span className="footer-brand">{brandName}<small>HISTORY IN YOUR HANDS.</small></span>
    <Link href="/about">About and privacy</Link>
    <span>Match data from <a href="https://cricsheet.org/downloads/" target="_blank" rel="noreferrer">Cricsheet</a>
      {" · "}<a href="https://opendatacommons.org/licenses/by/1-0/" target="_blank" rel="noreferrer">ODC Attribution License</a></span>
  </footer>;
}
