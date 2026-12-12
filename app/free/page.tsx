import {getChallenge} from "../../lib/draft";
import {CricketApp} from "../cricket-app";

export const dynamic = "force-dynamic";

export default async function FreePage({searchParams}: {searchParams: Promise<{squad?: string}>}) {
  const {squad} = await searchParams;
  return <CricketApp mode="practice" initialChallenge={getChallenge()} initialSquad={squad} />;
}
