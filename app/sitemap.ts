import type {MetadataRoute} from "next";
import {archiveMatchHref, archiveSeasons} from "../lib/ipl-history";
import {siteOrigin} from "../lib/site-metadata";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin();
  if (!origin) return [];
  const pages = ["/", "/play", "/daily", "/free", "/multiplayer", "/rankings", "/how-to-play", "/about", "/squads"];
  for (const season of archiveSeasons) {
    pages.push(`/seasons/${season.year}`);
    for (const team of season.teams) pages.push(`/squads/${team.id}`);
    for (const match of season.matches) pages.push(archiveMatchHref(season.year, match));
  }
  return pages.map(path => ({url: origin + path}));
}
