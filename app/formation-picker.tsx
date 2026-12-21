import {useRef, useState} from "react";
import {Check, Minus, Plus, SlidersHorizontal, X} from "lucide-react";
import {battingPositions, lowerOrderSize, roleCounts, roleNames, roles, type Formation, type Player, type Role} from "../lib/draft";
import {minimumBowlingOptions} from "../lib/rules";

const presets: {name: string; counts: Formation}[] = [
  {name: "Balanced", counts: {BAT: 4, WK: 1, AR: 2, BOWL: 4}},
  {name: "Bat deep", counts: {BAT: 5, WK: 1, AR: 2, BOWL: 3}},
  {name: "All-round", counts: {BAT: 3, WK: 1, AR: 4, BOWL: 3}},
];
const size = battingPositions.length;
const total = (counts: Formation) => roles.reduce((sum, role) => sum + counts[role], 0);

function initialMix(picked: Formation) {
  const mix = {...picked, WK: Math.max(1, picked.WK)};
  for (const role of ["BOWL", "AR", "BAT"] as const) {
    mix[role] += Math.min(size - total(mix), Math.max(0, presets[0].counts[role] - mix[role]));
  }
  return mix;
}

export function FormationPicker({formation, players, onApply}: {
  formation?: Formation; players: Player[]; onApply: (next?: Formation) => string | undefined;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState(presets[0].counts);
  const [error, setError] = useState("");
  const picked = roleCounts(players);
  const count = total(target);
  const extra = count - size;
  const lowerOrderIssue = target.BOWL + target.AR < lowerOrderSize ? "Reserve slots 8–11 for bowlers and all-rounders. Pick at least four combined." : "";
  const adjustment = extra === 0 ? lowerOrderIssue : `${extra > 0 ? "Remove" : "Add"} ${Math.abs(extra)} ${Math.abs(extra) === 1 ? "place" : "places"} to make 11.`;
  const fits = (value: Formation) => roles.every(role => picked[role] <= value[role]);
  function change(role: Role, delta: number) {
    setError("");
    setTarget({...target, [role]: target[role] + delta});
  }
  function apply(value?: Formation) {
    const issue = onApply(value);
    if (issue) setError(issue);
    else dialog.current?.close();
  }
  return <div className="formation-picker">
    <div className="formation-strip">
      {formation ? <div className="formation-progress" role="group" aria-label="Formation progress">
        {roles.map(role => <span key={role} data-role={role} data-met={picked[role] === formation[role]}>
          {role} <b>{picked[role]}/{formation[role]}</b>
        </span>)}
      </div> : <span><b>Flexible XI</b><span className="formation-explainer"> · Pick any role mix</span></span>}
      <button className="quiet" aria-haspopup="dialog" onClick={() => {
        setTarget(formation ?? initialMix(picked));
        setError("");
        dialog.current?.showModal();
      }}><SlidersHorizontal size={15} />{formation ? "Edit formation" : "Set formation"}</button>
    </div>
    <dialog ref={dialog} className="dialog formation-dialog" aria-labelledby="formation-title">
      <div className="dialog-header"><h2 id="formation-title">Set your formation</h2>
        <button className="icon-action" aria-label="Close formation" onClick={() => dialog.current?.close()}><X size={20} /></button>
      </div>
      <p>Keep at least one wicketkeeper. Nos. 8–11 are open to any bowler or all-rounder who played that season.</p>
      <div className="formation-presets">
        {presets.map(({name, counts}) => <button key={name} type="button" disabled={!fits(counts)}
          aria-pressed={roles.every(role => counts[role] === target[role])}
          onClick={() => { setError(""); setTarget(counts); }}>{name}</button>)}
      </div>
      <div className="formation-total"><strong>{count} / {size} places</strong>
        <span className="formation-bar" aria-hidden>{roles.flatMap(role =>
          Array.from({length: target[role]}, (_, index) => <i key={role + index} data-role={role} />))}</span>
      </div>
      {roles.map(role => {
        const label = roleNames[role] + "s";
        const minimum = Math.max(picked[role], role === "WK" ? 1 : 0);
        const maximum = role === "WK" ? size - minimumBowlingOptions : size - 1;
        return <div className="formation-row" key={role} data-role={role}>
          <div><strong>{label}</strong><small>{picked[role]} picked</small></div>
          <button type="button" className="icon-action" disabled={target[role] <= minimum}
            aria-label={"Decrease " + label.toLowerCase()} onClick={() => change(role, -1)}><Minus size={18} /></button>
          <output aria-label={label}>{target[role]}</output>
          <button type="button" className="icon-action" disabled={target[role] >= maximum}
            aria-label={"Increase " + label.toLowerCase()} onClick={() => change(role, 1)}><Plus size={18} /></button>
        </div>;
      })}
      <p className="formation-hint" aria-live="polite" data-error={Boolean(error || adjustment)}>
        {error || adjustment || "Five players must be able to bowl. Eligible all-rounders and part-time bowlers count."}
      </p>
      <div className="confirm-actions">
        {formation && <button className="quiet" onClick={() => apply()}>Use flexible XI</button>}
        <button className="primary" disabled={Boolean(adjustment)} onClick={() => apply(target)}><Check size={16} /> Apply formation</button>
      </div>
    </dialog>
  </div>;
}
