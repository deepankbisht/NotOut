import {getChallenge} from "../../lib/draft";
import {CricketApp} from "../cricket-app";

export const dynamic = "force-dynamic";

export default function DailyPage() {
  return <CricketApp mode="daily" initialChallenge={getChallenge()} />;
}
