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
  return {address, prefix, accepts: peer => subnet.check(peer)};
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
  return {name, network: wifiNetwork(name, networkInterfaces())};
}

// A DHCP renewal can move both Wi-Fi ports. Stay on the adapter and subnet
// selected at launch, even if a VPN or another network becomes available.
export function wifiBindings(port, {name, network: original}, env, bind = listen) {
  const active = new Map();
  return async function refresh(interfaces) {
    const desired = new Map();
    let network;
    try {
      network = wifiNetwork(name, interfaces);
    } catch {
      // A sleeping or disconnected adapter may temporarily have no private address.
    }
    const add = (target, number) => desired.set(target.address + "/" + number, {target, number});
    if (network && original.prefix === network.prefix && original.accepts(network.address)) {
      add(network, port);
      if (env.CRICKET_WIFI_FALLBACK === "1" && port !== 8080) add(network, 8080);
      const v6 = env.CRICKET_WIFI_ORIGIN && wifiLinkLocal(name, interfaces);
      if (v6) add(v6, port);
    }
    for (const [key, close] of active) {
      if (desired.has(key)) continue;
      close();
      active.delete(key);
    }
    if (!desired.size) {
      if (env.CRICKET_WIFI_SHARE) console.warn("Wi-Fi sharing paused. Waiting for the original private subnet.");
      env.CRICKET_WIFI_SHARE = "";
      return;
    }
    for (const [key, {target, number}] of desired) {
      if (active.has(key)) continue;
      const primary = target === network && number === port;
      if (primary) env.CRICKET_WIFI_SHARE = "";
      try {
        active.set(key, await bind(target, number, port));
        if (primary) env.CRICKET_WIFI_SHARE = "http://" + target.address + ":" + number;
      } catch (error) {
        if (primary) throw error;
        console.warn("Optional Wi-Fi listener unavailable on port", number, error.code);
      }
    }
  };
}

export async function shareWifi(port, targets) {
  const refresh = wifiBindings(port, targets, process.env);
  await refresh(networkInterfaces());
  if (process.env.CRICKET_WIFI_ORIGIN) {
    try {
      await listen({address: "::1", accepts: peer => peer === "::1"}, port, port);
    } catch (error) {
      console.warn("IPv6 loopback unavailable:", error.code);
    }
    console.log("Local name: " + process.env.CRICKET_WIFI_ORIGIN + "/");
  }
  // Schedule after each refresh so a slow rebind cannot overlap another one.
  async function checkAddress() {
    try {
      await refresh(networkInterfaces());
    } catch (error) {
      console.warn("Could not refresh Wi-Fi address, retrying:", error.code);
    }
    setTimeout(checkAddress, 5000).unref();
  }
  setTimeout(checkAddress, 5000).unref();
}

async function listen(network, port, appPort) {
  const clients = new Set();
  const server = createServer(client => {
    const allowed = client.remoteAddress && network.accepts(client.remoteAddress);
    if (process.env.CRICKET_WIFI_DEBUG === "1" && client.remoteAddress !== network.address) {
      console.log(new Date().toISOString(), "Wi-Fi", port, allowed ? "connected" : "outside subnet");
    }
    if (!allowed) return client.destroy();
    clients.add(client);
    const app = createConnection({host: "127.0.0.1", port: appPort});
    const close = () => { clients.delete(client); client.destroy(); app.destroy(); };
    client.on("error", close).on("close", close);
    app.on("error", close);
    client.pipe(app).pipe(client);
  });
  server.listen(port, network.address);
  await once(server, "listening");
  server.unref();
  if (!network.address.includes(":")) console.log("Open on the same Wi-Fi: http://" + network.address + ":" + port + "/");
  return () => {
    server.close();
    for (const client of clients) client.destroy();
  };
}
