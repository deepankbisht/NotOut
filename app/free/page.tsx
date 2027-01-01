import {pageMetadata} from "../../lib/site-metadata";
import {getChallenge, readChallengeXI, readSharedXI} from "../../lib/draft";
import {CricketApp} from "../cricket-app";

export function generateMetadata() {
  return pageMetadata("/free", "Free IPL draft", "Roll a random IPL squad for each pick in an unranked playing XI. Choose a formation, set your bowling order and try your team.");
}

export const dynamic = "force-dynamic";

type Query = Partial<Record<"xi" | "challenge" | "invite", string | string[]>>;

export default async function FreePage({searchParams}: {searchParams: Promise<Query>}) {
  const {xi, challenge, invite} = await searchParams;
  const rival = challenge === undefined ? undefined : xi === undefined ? readChallengeXI(challenge) : null;
  const sharedXI = xi === undefined || challenge !== undefined ? undefined : readSharedXI(xi);
  return <CricketApp key={JSON.stringify([xi, challenge, invite])} mode="practice" initialChallenge={getChallenge()}
    sharedXI={sharedXI}
    rival={rival} inviting={invite === "1" && challenge === undefined && xi === undefined} />;
}
