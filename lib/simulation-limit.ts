// One Node process backs the SQLite deployment. Also cap traffic without a persistent cookie.
export function simulationLimiter(limit = 1000, perBrowser = 20) {
  const sessions = new Map<string, number>();
  let expires = 0;
  let started = 0;
  return (browser: string, now = Date.now()) => {
    if (now >= expires) {
      expires = now + 60_000;
      started = 0;
      sessions.clear();
    }
    const runs = sessions.get(browser) ?? 0;
    if (runs >= perBrowser || started >= limit) return Math.ceil((expires - now) / 1000);
    sessions.set(browser, runs + 1);
    started++;
    return 0;
  };
}
