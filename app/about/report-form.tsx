"use client";

import {useRef, useState, type FormEvent} from "react";
import {retryInstruction} from "../game-request";
import {useRetryDelay} from "../use-retry-delay";

export function ReportForm({today}: {today: string}) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const {waiting, retry, waitForRetry} = useRetryDelay();
  const sending = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || waiting) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (!String(data.team).trim()) {
      setError("Enter the team name as it appears in the rankings.");
      return;
    }
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/report", {method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify(data), signal: AbortSignal.timeout(12000)});
      const instruction = retryInstruction(res);
      if (instruction) {
        waitForRetry(instruction);
      } else if (res.status === 400) {
        setError("Check the name and ranking date in India, then try again.");
      } else if (res.status === 202 && (await res.json()).accepted === true) {
        setSent(true);
      } else {
        setError("Reports are temporarily unavailable. Try again shortly.");
      }
    } catch {
      setError("Couldn’t confirm delivery. You can safely retry the same report.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (sent) return <div className="report-form">
    <p role="status">Sent for private review. The operator will check the entry before taking action.</p>
    <button className="outline" type="button" onClick={() => setSent(false)}>Send another report</button>
  </div>;
  return <form className="report-form" method="post" onSubmit={submit}>
    <label>Request
      <select name="kind" disabled={busy}>
        <option value="name">Report an abusive name</option>
        <option value="remove">Remove my entry</option>
      </select>
    </label>
    <label>Ranked team name
      <input name="team" required maxLength={32} autoComplete="off" disabled={busy} />
    </label>
    <label>Leaderboard
      <select name="board" disabled={busy}>
        <option value="daily">Daily</option><option value="all">All-time</option>
        <option value="previous">Previous format</option>
      </select>
    </label>
    <label>Ranking date in India
      <input name="day" type="date" required defaultValue={today} min="2008-01-01" disabled={busy} />
    </label>
    {error && <p role="alert">{error}</p>}
    {retry && <p role="alert">{retry.message} Please wait until {new Date(retry.until).toLocaleTimeString()} to send another report.</p>}
    <button className="primary" type="submit" disabled={busy || waiting}>{busy ? "Sending…" : "Send report"}</button>
  </form>;
}
