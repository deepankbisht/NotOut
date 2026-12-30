import {conditionsText} from "../../lib/match-report";
import type {Match} from "../../lib/simulation";

export function MatchConditions({match,team}: {match:Match;team:string}) {
  const context=conditionsText(match,team);
  if (!context) return null;
  return <div className="match-conditions">
    <strong>{context.venue}</strong>
    <span>{context.pitch} · {context.dew}</span>
    <span>{context.toss}</span>
  </div>;
}
