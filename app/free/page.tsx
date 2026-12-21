import {pageMetadata} from "../../lib/site-metadata";
import {getChallenge, readChallengeXI, readSharedXI} from "../../lib/draft";
import {CricketApp} from "../cricket-app";

export function generateMetadata() {
  return pageMetadata("/free", "Free IPL draft", "Build an unranked playing XI across all IPL seasons. Choose a formation, set your bowling order and try your team.");
}

export const dynamic = "force-dynamic";

type Query = Partial<Record<"squad" | "xi" | "challenge" | "invite", string | string[]>>;

export default async function FreePage({searchParams}: {searchParams: Promise<Query>}) {
  const {squad, xi, challenge, invite} = await searchParams;
  const rival = challenge === undefined ? undefined : xi === undefined ? readChallengeXI(challenge) : null;
  const sharedXI = xi === undefined || challenge !== undefined ? undefined : readSharedXI(xi);
  return <CricketApp key={JSON.stringify([xi, challenge, invite])} mode="practice" initialChallenge={getChallenge()}
    initialSquad={typeof squad === "string" ? squad : undefined} sharedXI={sharedXI}
    rival={rival} inviting={invite === "1" && challenge === undefined && xi === undefined} />;
}
