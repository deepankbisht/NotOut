import type {Metadata, Viewport} from "next";
import {connection} from "next/server";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource-variable/dm-sans";
import "./styles.css";
import "./arena.css";
import "./competition.css";
import "./devices.css";
import "./results/scorebook.css";
import {SiteFooter, SiteHeader} from "./chrome";
import {WifiOrigin} from "./share";

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#142d24",
};

export const metadata: Metadata = {
  title: {default: "100xCricket | IPL Draft Challenge", template: "%s | 100xCricket"},
  description: "Roll historical IPL squads, draft your XI, and see if your team can win the final.",
};

export default async function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  // Each HTML document needs its own script nonce, including the IPL archive.
  await connection();
  return <html lang="en" data-scroll-behavior="smooth"><body>
    <a className="skip-link" href="#content">Skip to content</a>
    <SiteHeader />
    <WifiOrigin value={process.env.CRICKET_WIFI_SHARE}>
      <div id="content" tabIndex={-1}>{children}</div>
    </WifiOrigin>
    <SiteFooter />
  </body></html>;
}
