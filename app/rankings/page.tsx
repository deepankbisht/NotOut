import {Rankings} from "./board";

export const metadata = {title: "Daily and all-time IPL rankings"};

export default async function RankingsPage({searchParams}: {searchParams: Promise<{view?: string}>}) {
  const {view} = await searchParams;
  const tab = view === "all" || view === "previous" ? view : "daily";
  return <main className="shell"><Rankings key={tab} initialTab={tab} /></main>;
}
