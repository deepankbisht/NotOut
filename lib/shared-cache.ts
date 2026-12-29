import {createClient} from "@redis/client";
import {leagueVersion} from "./rules";
import {simulationSettings} from "./simulation-settings";

const prefix = "cricket:{" + (process.env.CRICKET_NAMESPACE || "default") + "}:" + leagueVersion + ":";
function connect() {
  const client = createClient({
    url: process.env.CRICKET_REDIS_URL, disableOfflineQueue: true,
    socket: {reconnectStrategy: false, connectTimeout: 3000},
    commandOptions: {timeout: 5000, rejectInFlight: true},
  });
  client.on("error", () => console.error("Redis connection unavailable"));
  return client.connect();
}
let connecting: ReturnType<typeof connect> | undefined;
async function shared() {
  connecting ??= connect().catch((error) => { connecting = undefined; throw error; });
  const client = await connecting;
  if (!client.isReady) {
    connecting = undefined;
    throw new Error("Redis is unavailable");
  }
  return client;
}

export async function checkCache() {
  if (process.env.CRICKET_REDIS_URL) await (await shared()).ping();
}

// Both counters and the decision must execute together across every Node replica.
const reserve = `
  local total = tonumber(redis.call('GET', KEYS[1]) or '0')
  local mine = tonumber(redis.call('GET', KEYS[2]) or '0')
  if total >= tonumber(ARGV[1]) then return math.max(1, redis.call('TTL', KEYS[1])) end
  if mine >= tonumber(ARGV[2]) then return math.max(1, redis.call('TTL', KEYS[2])) end
  if redis.call('INCR', KEYS[1]) == 1 then redis.call('EXPIRE', KEYS[1], 60) end
  if redis.call('INCR', KEYS[2]) == 1 then redis.call('EXPIRE', KEYS[2], 60) end
  return 0
`;

export async function reserveShared(browser: string) {
  const {limit} = simulationSettings();
  return Number(await (await shared()).eval(reserve, {
    keys: [prefix + "runs", prefix + "browser:" + browser], arguments: [String(limit), "20"],
  }));
}

export async function reserveReport(browser: string) {
  return Number(await (await shared()).eval(reserve, {
    keys: [prefix + "reports", prefix + "reporter:" + browser], arguments: ["120", "5"],
  }));
}

export async function reserveRoomAction(browser: string, entry: boolean) {
  const bucket = prefix + (entry ? "room-entry:" : "room-write:");
  return Number(await (await shared()).eval(reserve, {
    keys:[bucket + "all", bucket + browser], arguments:entry ? ["600","20"] : ["12000","100"],
  }));
}

export async function sharedRoom(code: string) {
  return (await shared()).get(prefix + "room:" + code);
}

// The expiry stays anchored to creation, including across replicas and retries.
export async function saveSharedRoom(code: string, previous: string | null, snapshot: string, expires: number) {
  if (expires <= Date.now()) return false;
  return Number(await (await shared()).eval(`
    if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end
    redis.call('SET', KEYS[1], ARGV[2], 'PXAT', ARGV[3])
    return 1
  `, {keys:[prefix + "room:" + code], arguments:[previous ?? "", snapshot, String(expires)]})) === 1;
}

const generation = prefix + "generation";
export async function invalidateBoards() {
  if (!process.env.CRICKET_REDIS_URL) return;
  // A committed run must remain retrievable even if Redis drops during this call.
  try { await (await shared()).incr(generation); }
  catch { console.error("Board cache could not be refreshed. Entries expire in 10 seconds."); }
}

const reads = new Map<string, Promise<unknown>>();

// Cache only the common top rows. Mark ownership and append a personal rank after this step.
export async function boardCache<T>(name: string, read: () => Promise<T>): Promise<T> {
  if (!process.env.CRICKET_REDIS_URL) return read();
  let client: Awaited<ReturnType<typeof shared>>;
  let key: string;
  try {
    client = await shared();
    const version = await client.get(generation);
    key = prefix + "board:" + (version ?? "0") + ":" + name;
  } catch { return read(); }
  const pending = reads.get(key);
  if (pending) return pending as Promise<T>;
  const task = (async () => {
    const cached = await client.get(key).catch(() => null);
    if (cached) return JSON.parse(cached) as T;
    const data = await read();
    await client.set(key, JSON.stringify(data), {EX: 10}).catch(() => {});
    return data;
  })();
  reads.set(key, task);
  try { return await task; }
  finally { reads.delete(key); }
}

export async function closeCache() {
  const client = await connecting?.catch(() => undefined);
  if (client?.isOpen) client.destroy();
  connecting = undefined;
}
