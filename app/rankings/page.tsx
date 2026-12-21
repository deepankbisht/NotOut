import {pageMetadata} from "../../lib/site-metadata";
import {Rankings} from "./board";

export function generateMetadata() {
  return pageMetadata("/rankings", "Daily and all-time IPL rankings", "Compare Daily Draft results by wins, team rating and net run rate.");
}

export default async function RankingsPage({searchParams}: {searchParams: Promise<{view?: string}>}) {
  const {view} = await searchParams;
  const tab = view === "all" || view === "previous" ? view : "daily";
  return <main className="shell"><Rankings key={tab} initialTab={tab} /></main>;
}
