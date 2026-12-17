import {getChallenge} from "../../lib/draft";
import {CricketApp} from "../cricket-app";

export const metadata = {title: "Solo IPL draft"};

export const dynamic = "force-dynamic";

export default function PlayPage() {
  return <CricketApp mode="solo" initialChallenge={getChallenge()} />;
}
