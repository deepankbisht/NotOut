"use client";

import {createContext, useContext, useState} from "react";
import {Check, Copy, Swords, Wifi} from "lucide-react";

export const WifiOrigin = createContext<string | undefined>(undefined);

// Only outgoing links change. Keep the player's current URL and browser session intact.
export function useShareLink() {
  const wifi = useContext(WifiOrigin);
  return (path: string) => {
    const current = window.location;
    // Preserve the fallback port for a guest whose network blocks the primary port.
    const useWifi = wifi && new URL(wifi).hostname !== current.hostname;
    return new URL(path, useWifi ? wifi : current.origin).href;
  };
}

export function WifiInvite() {
  return useContext(WifiOrigin) ? <ShareButton path="/" kind="wifi" /> : null;
}

export function ShareButton({path, kind}: {path: string; kind: "wifi" | "challenge"}) {
  const wifi = kind === "wifi";
  const shareLink = useShareLink();
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const InviteIcon = wifi ? Wifi : Swords;
  const Icon = link ? (copied ? Check : Copy) : InviteIcon;
  const initialLabel = wifi ? "Share Wi-Fi link" : "Challenge a friend";
  const copyLabel = wifi ? "Copy Wi-Fi link" : "Copy challenge link";
  async function copy() {
    const url = shareLink(path);
    setLink(url);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return <>
    <button type="button" className={wifi ? "quiet" : "outline"} onClick={copy}>
      <Icon size={16} />
      {link ? copyLabel : initialLabel}
    </button>
    {link && <div className="challenge-share">
      <p role="status">{copied ? "Link copied. " : "Select and copy the link. "}
        {wifi ? "Send it to players on this Wi-Fi." : "Your friend drafts a team to face this XI in one unranked T20. The link leaves out your team name."}</p>
      <input aria-label={wifi ? "Wi-Fi game link" : "Challenge link"} readOnly value={link} onFocus={event => event.currentTarget.select()} />
    </div>}
  </>;
}
