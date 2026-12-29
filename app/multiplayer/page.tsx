import {pageMetadata} from "../../lib/site-metadata";
import {Multiplayer} from "./room";

export function generateMetadata() {
  return pageMetadata("/multiplayer", "IPL multiplayer", "Take turns drafting IPL players with friends. Play a two-team final or a knockout cup for up to 16 teams.");
}

export default async function MultiplayerPage({searchParams}: {searchParams: Promise<{room?: string}>}) {
  const {room} = await searchParams;
  const code = typeof room === "string" ? room.trim().toUpperCase().slice(0, 7) : "";
  return <Multiplayer key={code} initialCode={code} />;
}
