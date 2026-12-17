import {getChallenge, readSharedXI} from "../../lib/draft";
import {CricketApp} from "../cricket-app";

export const metadata = {title: "Free IPL draft"};

export const dynamic = "force-dynamic";

export default async function FreePage({searchParams}: {searchParams: Promise<{squad?: string; xi?: string}>}) {
  const {squad, xi} = await searchParams;
  return <CricketApp key={xi} mode="practice" initialChallenge={getChallenge()} initialSquad={squad}
    sharedXI={xi === undefined ? undefined : readSharedXI(xi)} />;
}
