import {execFileSync} from "node:child_process";
import {once} from "node:events";
import {BlockList, createConnection, createServer} from "node:net";
import {networkInterfaces} from "node:os";

// Use the name macOS advertises via Bonjour. The IPv4 link works without it.
export function localWifiOrigin(port) {
  if (process.platform !== "darwin") return;
  try {
    const name = execFileSync("/usr/sbin/scutil", ["--get", "LocalHostName"],
      {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}).trim();
    if (/^[a-z0-9-]{1,63}$/i.test(name)) return new URL("http://" + name + ".local:" + port).origin;
  } catch {
    // Some Macs have no local computer name.
  }
}

function wifiInterface() {
  if (process.env.CRICKET_WIFI_INTERFACE) return process.env.CRICKET_WIFI_INTERFACE;
  if (process.platform === "darwin") {
    const ports = execFileSync("/usr/sbin/networksetup", ["-listallhardwareports"], {encoding: "utf8"});
    return ports.match(/Hardware Port: (?:Wi-Fi|AirPort)\s+Device: (\S+)/)?.[1];
  }
}

export function wifiNetwork(name, interfaces) {
  const entry = interfaces[name]?.find(item => item.family === "IPv4" && item.cidr);
  if (!entry) throw new Error("Connect to Wi-Fi or set CRICKET_WIFI_INTERFACE to the Wi-Fi interface name.");
  const [address, mask] = entry.cidr.split("/");
  const [a, b] = address.split(".").map(Number);
  const prefix = Number(mask);
  const privateSubnet = (a === 10 && prefix >= 8) ||
    (a === 172 && b >= 16 && b <= 31 && prefix >= 12) ||
    (a === 192 && b === 168 && prefix >= 16);
  if (!privateSubnet) throw new Error("Wi-Fi sharing requires a private IPv4 subnet.");
  const subnet = new BlockList();
  subnet.addSubnet(address, prefix);
  return {address, accepts: peer => subnet.check(peer)};
}

// Bonjour can return a link-local IPv6 address before IPv4. Scope it to the Wi-Fi adapter.
export function wifiLinkLocal(name, interfaces) {
  const entry = interfaces[name]?.find(item => item.family === "IPv6" && /^fe80::/i.test(item.address));
  if (!entry) return;
  const address = entry.address.split("%")[0] + "%" + name;
  return {address, accepts(peer) {
    const [host, zone] = peer.split("%");
    return /^fe80::/i.test(host) && (!zone || zone === name || zone === String(entry.scopeid));
  }};
}

export function wifiTargets() {
  const name = wifiInterface();
  const interfaces = networkInterfaces();
  return {network: wifiNetwork(name, interfaces), linkLocal: wifiLinkLocal(name, interfaces)};
}

// Publish the same address in the app and on the listener, even with other adapters active.
export async function shareWifi(port, {network, linkLocal}) {
  await listen(network, port, port);
  if (process.env.CRICKET_WIFI_ORIGIN) {
    const loopback = {address: "::1", accepts: peer => peer === "::1"};
    for (const v6 of [loopback, linkLocal]) {
      if (!v6) continue;
      try {
        await listen(v6, port, port);
      } catch (error) {
        console.warn("Local IPv6 listener unavailable:", error.code);
      }
    }
    console.log("Local name: " + process.env.CRICKET_WIFI_ORIGIN + "/");
  }
  if (process.env.CRICKET_WIFI_FALLBACK === "1" && port !== 8080) {
    try {
      await listen(network, 8080, port);
    } catch (error) {
      console.warn("Wi-Fi fallback unavailable on port 8080:", error.code);
    }
  }
}

async function listen(network, port, appPort) {
  const server = createServer(client => {
    const allowed = client.remoteAddress && network.accepts(client.remoteAddress);
    if (process.env.CRICKET_WIFI_DEBUG === "1" && client.remoteAddress !== network.address) {
      console.log(new Date().toISOString(), "Wi-Fi", port, allowed ? "connected" : "outside subnet");
    }
    if (!allowed) return client.destroy();
    const app = createConnection({host: "127.0.0.1", port: appPort});
    const close = () => { client.destroy(); app.destroy(); };
    client.on("error", close).on("close", close);
    app.on("error", close);
    client.pipe(app).pipe(client);
  });
  server.listen(port, network.address);
  await once(server, "listening");
  server.unref();
  if (!network.address.includes(":")) console.log("Open on the same Wi-Fi: http://" + network.address + ":" + port + "/");
}
