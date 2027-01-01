import {useEffect, useRef, useState} from "react";
import {Trophy} from "lucide-react";
import {anonymous, namingLimit, teamNameIssue, teamNameLength} from "../../lib/team-name";
import {gameRequest} from "../game-request";

export function TeamNameDialog({day, daily, all, onDecide}: {
  day: string; daily?: number; all?: number; onDecide: (name: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [closed, setClosed] = useState(false);
  const ranks = [daily && daily <= namingLimit && "Daily #" + daily,
    all && all <= namingLimit && "All-time #" + all].filter(Boolean).join(" · ");

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => {
      request.current?.abort();
      element.close();
    };
  }, []);

  async function decide(value: string) {
    if (request.current) return;
    const choice = value.trim();
    const issue = teamNameIssue(choice || anonymous);
    if (issue) return setError(issue);
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setError("");
    try {
      const {response, data} = await gameRequest<{name?: string; error?: string}>(
        controller.signal, "?name=1", {day, name: choice}, 10000);
      if (controller.signal.aborted) return;
      if (data.name && (response.ok || response.status === 409)) return onDecide(data.name);
      if (response.status === 409) setClosed(true);
      setError(data.error || "Couldn’t save your name. Try again.");
    } catch {
      if (controller.signal.aborted) return;
      // A new score is already anonymous. A disconnected player can still dismiss the prompt.
      if (!choice) return onDecide(anonymous);
      setError("Couldn’t confirm your choice. Check your connection and try again.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return <dialog className="dialog ranking-name" ref={dialog} aria-labelledby="ranking-name-title"
    aria-describedby="ranking-name-note" onCancel={event => {
      event.preventDefault();
      if (saving) return;
      if (closed) onDecide(anonymous);
      else void decide("");
    }}>
    <form onSubmit={event => {event.preventDefault(); if (!closed) void decide(name);}}>
      <div className="eyebrow"><Trophy size={17} aria-hidden="true" /> {ranks}</div>
      <h2 id="ranking-name-title">What would you like to name your team?</h2>
      <p id="ranking-name-note">Your XI made the top 100. This name will be public on both boards. Leave out personal details.</p>
      {!closed && <label>Team name
        <input autoComplete="off" maxLength={teamNameLength} value={name} disabled={saving}
          onChange={e => {setName(e.target.value); setError("");}} />
      </label>}
      {error && <p role="alert">{error}</p>}
      <div className="confirm-actions">
        {!closed && <button className="primary" disabled={saving || !name.trim()}>{saving ? "Saving…" : "Save name"}</button>}
        <button className="outline" type="button" disabled={saving} onClick={() => closed ? onDecide(anonymous) : void decide("")}>
          {closed ? "Close" : "Stay anonymous"}
        </button>
      </div>
    </form>
  </dialog>;
}
