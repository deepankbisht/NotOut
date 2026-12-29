import type {Metadata, Viewport} from "next";
import {cookies} from "next/headers";
import {brandName, homeTitle} from "../lib/brand";
import "@fontsource-variable/dm-sans";
import "./styles.css";
import "./arena.css";
import "./competition.css";
import "./devices.css";
import "./results/scorebook.css";
import "./home.css";
import "./reimagined.css";
import "./motion.css";
import "./multiplayer/rooms.css";
import {PageMotion} from "./page-motion";
import {SiteFooter, SiteHeader} from "./chrome";
import {WifiOrigin} from "./share";

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
};

export const metadata: Metadata = {
  applicationName: brandName,
  title: {default: homeTitle, template: `%s | ${brandName}`},
  description: "Roll historical IPL squads, draft your XI, and see if your team can win the final.",
};

export default async function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  // Reading the preference at request time also keeps every document's CSP nonce fresh.
  const theme = (await cookies()).get("cricket_theme")?.value === "pavilion" ? "pavilion" : "night";
  return <html lang="en" data-scroll-behavior="smooth" data-theme={theme}><body>
    <a className="skip-link" href="#content">Skip to content</a>
    <SiteHeader initialTheme={theme} />
    <WifiOrigin value={process.env.CRICKET_WIFI_SHARE ?? null}>
      <div id="content" tabIndex={-1}><PageMotion>{children}</PageMotion></div>
    </WifiOrigin>
    <SiteFooter />
  </body></html>;
}
