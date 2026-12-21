import {pageMetadata} from "../../lib/site-metadata";
import {getChallenge} from "../../lib/draft";
import {CricketApp} from "../cricket-app";

export function generateMetadata() {
  return pageMetadata("/play", "Solo IPL draft", "Roll a squad from a past IPL season and pick one player per round in Classic or Blind draft.");
}

export const dynamic = "force-dynamic";

export default function PlayPage() {
  return <CricketApp mode="solo" initialChallenge={getChallenge()} />;
}
