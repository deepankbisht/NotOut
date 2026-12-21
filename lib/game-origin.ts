import {isIP} from "node:net";

export function publicOrigin(value: string | undefined) {
  if (!value) return;
  const url = URL.parse(value);
  if (!url || url.protocol !== "https:" || url.origin !== value) {
    throw new Error("CRICKET_ORIGIN must be a canonical HTTPS origin");
  }
  return url;
}

// Permit HTTP previews on a laptop and phones on the same private network.
function localHost(hostname: string) {
  if (hostname === "localhost" || hostname === "[::1]") return true;
  if (isIP(hostname) !== 4) return false;
  const [first, second] = hostname.split(".").map(Number);
  return first === 127 || first === 10 || (first === 192 && second === 168)
    || (first === 172 && second >= 16 && second <= 31);
}

export function gameOrigin(headers: Headers, protocol: string, configured: URL | undefined, wifiOrigin?: string) {
  const site = headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return;
  const host = headers.get("host");
  if (!host || /[\s,/?#@\\]/.test(host)) return;
  const target = URL.parse((configured?.protocol ?? protocol) + "//" + host);
  if (!target || (configured && configured.origin !== target.origin)) return;
  const wifiName = target.hostname.endsWith(".local") && target.origin === wifiOrigin;
  // A public host must be explicitly configured, including behind TLS termination.
  if (!configured && !localHost(target.hostname) && !wifiName) return;
  const source = headers.get("origin");
  if (source !== null && source !== target.origin) return;
  return target;
}
