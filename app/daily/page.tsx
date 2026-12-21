import {pageMetadata} from "../../lib/site-metadata";
import {getChallenge} from "../../lib/draft";
import {CricketApp} from "../cricket-app";

export function generateMetadata() {
  return pageMetadata("/daily", "Daily IPL draft", "Play the same draw as everyone else. Enter one ranked XI per browser before the midnight reset in India.");
}

export const dynamic = "force-dynamic";

export default function DailyPage() {
  return <CricketApp mode="daily" initialChallenge={getChallenge()} />;
}
