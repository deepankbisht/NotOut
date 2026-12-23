"use client";

import dynamic from "next/dynamic";
import {createContext, useCallback, useContext, useEffect, useState} from "react";
import {Check, Copy, Swords, Wifi} from "lucide-react";
import {brandName} from "../lib/brand";

const InviteCode = dynamic(() => import("qrcode.react").then(module => module.QRCodeSVG));
export const WifiOrigin = createContext<string | null>(null);
export const wifiUnavailable = "Wi-Fi sharing is unavailable. Reconnect to the same network and try again.";

// Only outgoing links change. Keep the player's current URL and browser session intact.
export function useShareLink() {
  const wifi = useContext(WifiOrigin);
  return useCallback(async (path: string) => {
    const current = window.location;
    if (wifi === null) return new URL(path, current.origin).href;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch("/api/wifi", {cache: "no-store", redirect: "error", signal: controller.signal});
      if (!response.ok) return null;
      const {origin} = await response.json();
      // Keep the fallback port for a guest already using the current IP address.
      return new URL(path, new URL(origin).hostname === current.hostname ? current.origin : origin).href;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timeout);
    }
  }, [wifi]);
}

export function WifiInvite() {
  return useContext(WifiOrigin) !== null ? <ShareButton path="/" kind="wifi" /> : null;
}

export function ShareButton({path, kind}: {path: string; kind: "wifi" | "challenge"}) {
  const wifi = kind === "wifi";
  const shareLink = useShareLink();
  const [link, setLink] = useState<string | null>("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const InviteIcon = wifi ? Wifi : Swords;
  const Icon = link ? (copied ? Check : Copy) : InviteIcon;
  const initialLabel = wifi ? "Share Wi-Fi link" : "Challenge a friend";
  const copyLabel = wifi ? "Copy Wi-Fi link" : "Copy challenge link";

  // A host may leave the QR visible while its Wi-Fi address changes.
  useEffect(() => {
    if (!wifi || !link || busy) return;
    let active = true;
    let pending = false;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      const current = await shareLink(path);
      pending = false;
      if (active && current !== link) {
        setCopied(false);
        setLink(current);
      }
    }
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [busy, link, path, shareLink, wifi]);

  async function copy() {
    setBusy(true);
    try {
      const url = await shareLink(path);
      setLink(url);
      if (!url) return;
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <button type="button" className={wifi ? "quiet" : "outline"} onClick={copy} disabled={busy}>
      <Icon size={16} />
      {link ? copyLabel : initialLabel}
    </button>
    {link === null && <p className="challenge-share" role="status">{wifiUnavailable}</p>}
    {link && <div className={wifi ? "challenge-share wifi-invite" : "challenge-share"}>
      {wifi && <InviteCode value={link} size={148} level="M" marginSize={4} title={`Scan to open ${brandName}`} />}
      <div>
        {wifi && <strong>Play on the same Wi-Fi</strong>}
        <p role="status">{copied ? "Link copied. " : ""}
          {wifi ? "Scan the code with your phone or open the link below."
            : (copied ? "" : "Select and copy the link. ") + "Your friend drafts a team to face this XI in one unranked T20. The link leaves out your team name."}</p>
        <input aria-label={wifi ? "Wi-Fi game link" : "Challenge link"} readOnly value={link} onFocus={event => event.currentTarget.select()} />
        {wifi && <button type="button" className="quiet" disabled={busy} onClick={() => {setLink(""); setCopied(false);}}>Hide link</button>}
      </div>
    </div>}
  </>;
}
