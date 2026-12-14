import type {Metadata} from "next";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource-variable/dm-sans";
import "./styles.css";
import "./arena.css";
import {SiteFooter, SiteHeader} from "./chrome";

export const metadata: Metadata = {
  title: "100xCricket | IPL Draft Challenge",
  description: "Roll historical IPL squads, draft your XI, and see if your team can win the final.",
};

export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="en" data-scroll-behavior="smooth"><body><SiteHeader />{children}<SiteFooter /></body></html>;
}
