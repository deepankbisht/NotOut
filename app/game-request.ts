import type {Challenge} from "../lib/draft";
import type {RunResult} from "../lib/simulation";

// Include the response body in the timeout. A dropped mobile connection may stall after headers.
export async function gameRequest<T>(parent: AbortSignal, query = "", submission?: object) {
  const request = new AbortController();
  const cancel = () => request.abort();
  if (parent.aborted) cancel();
  parent.addEventListener("abort", cancel, {once: true});
  const timeout = window.setTimeout(cancel, submission ? 30_000 : 12_000);
  try {
    const response = await fetch("/api/game" + query, {
      signal: request.signal,
      ...(submission && {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(submission)}),
    });
    const data: T = await response.json();
    return {response, data};
  } catch {
    throw new Error("Connection interrupted. Your picks are safe. Try again.");
  } finally {
    parent.removeEventListener("abort", cancel);
    window.clearTimeout(timeout);
  }
}

// A write may commit after the browser loses its POST response. Never resubmit automatically.
export async function recoverDaily(signal: AbortSignal, day: string) {
  for (const ms of [0, 1000, 2000, 4000, 6000]) {
    if (signal.aborted || !navigator.onLine) return;
    if (ms) await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", finish);
        resolve();
      };
      const timer = window.setTimeout(finish, ms);
      signal.addEventListener("abort", finish, {once: true});
    });
    if (signal.aborted) return;
    const {response, data} = await gameRequest<{challenge: Challenge; result: RunResult | null}>(signal);
    if (!response.ok || data.challenge.day !== day) return;
    if (data.result) return data.result;
  }
}
