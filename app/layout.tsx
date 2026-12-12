import type {Metadata} from "next";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource-variable/dm-sans";
import "./styles.css";

export const metadata: Metadata = {
  title: "100xCricket | Build your IPL XI",
  description: "Draft from real IPL seasons, name your captain, and take your playing XI to the final.",
};

export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}
