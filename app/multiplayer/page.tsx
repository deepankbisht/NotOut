import {pageMetadata} from "../../lib/site-metadata";
import {validRoomCode} from "../../lib/multiplayer";
import {Multiplayer} from "./room";

export function generateMetadata() {
  return pageMetadata("/multiplayer", "IPL multiplayer", "Take turns drafting IPL players with friends. Play a two-team final or a knockout cup for up to 16 teams.");
}

export default async function MultiplayerPage({searchParams}: {searchParams: Promise<{room?: string | string[]}>}) {
  const {room} = await searchParams;
  const code = typeof room === "string" ? room.trim().toUpperCase() : "";
  const invalid = room !== undefined && !validRoomCode.test(code);
  return <Multiplayer key={invalid ? "invalid" : code} initialCode={invalid ? "" : code} invalidInvite={invalid} />;
}
