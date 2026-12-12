import {ResultsScreen} from "./screen";

export default async function ResultsPage({searchParams}: {searchParams: Promise<{mode?: string; summary?: string}>}) {
  const {mode, summary} = await searchParams;
  return <ResultsScreen key={mode} mode={mode === "daily" || mode === "practice" ? mode : "solo"} summary={summary === "1"} />;
}
