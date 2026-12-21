import type {Metadata} from "next";
import {publicOrigin} from "./game-origin";

// Never build public URLs from a visitor's Host header or the local preview address.
export function siteOrigin() {
  if (process.env.CRICKET_WIFI_SHARE !== undefined) return;
  return publicOrigin(process.env.CRICKET_ORIGIN)?.origin;
}

export function pageMetadata(path: string, title: string, description: string): Metadata {
  const origin = siteOrigin();
  return {
    title, description,
    ...(origin ? {alternates: {canonical: origin + path}} : {robots: {index: false, follow: false}}),
  };
}
