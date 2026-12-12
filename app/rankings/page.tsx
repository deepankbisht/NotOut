import {getChallenge} from "../../lib/draft";
import {Rankings} from "./board";

export const dynamic = "force-dynamic";

export default function RankingsPage() {
  return <main className="shell"><Rankings day={getChallenge().day} /></main>;
}
