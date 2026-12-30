// Imported only by the simulation worker. The draft and scorecard pages
// need the match's selected conditions, never the full matchup database.
import data from "../data/ipl-match-context.json";
import type {Player} from "./draft";
import type {Conditions} from "./match-model";

type Season = Pick<Player, "year"|"person">;
const people = new Map(data.people.map((person,i)=>[person,i]));
const count = data.people.length;
const pairKey = (year:number,a:number,b:number)=>(year*count+a)*count+b;
const records = new Map(data.pairs.map(row=>[pairKey(row[0],row[1],row[2]),row]));
const forms = new Map(data.form.map(([year,person,bat,bowl])=>[year*count+person,{bat,bowl}]));

export function seasonForm(player:Season) {
  const id=people.get(player.person);
  return (id===undefined ? undefined : forms.get(player.year*count+id)) ?? {bat:.5,bowl:.5};
}

export function historicalPair(batter:Season,bowler:Season) {
  const a=people.get(batter.person), b=people.get(bowler.person);
  const totals={balls:0,runs:0,wickets:0};
  if(a===undefined || b===undefined || a===b) return totals;
  function add(row?: number[]) {
    if (!row) return;
    totals.balls+=row[3];
    totals.runs+=row[4];
    totals.wickets+=row[5];
  }
  add(records.get(pairKey(batter.year,a,b)));
  if (bowler.year!==batter.year) add(records.get(pairKey(bowler.year,a,b)));
  return totals;
}

export function drawConditions(random:()=>number) {
  let pick = random()*data.matches;
  const ground=data.venues.find(g=>(pick-=g.games)<0)!;
  // Ground pace is legal-ball scoring relative to the same season and phase.
  // The day-specific surface and dew are simulated independently of the XIs.
  const surface = Math.max(-.06, Math.min(.06, ground.pace*.55 + (random()-.5)*.054));
  const moisture = random();
  const dew = moisture<.5 ? 0 : moisture<.85 ? 1 : 2;
  const fieldRate = (ground.field+6)/(ground.games+10) + (dew-1)*.1 + surface;
  const conditions: Conditions = {
    venue:ground.name,
    pitch:surface>.018 ? "Batting-friendly" : surface<-.018 ? "Bowling-friendly" : "Balanced",
    dew:dew===2 ? "Heavy" : dew===1 ? "Light" : "None",
    toss:random()<.5 ? "ours" : "theirs",
    decision:random()<Math.max(.1,Math.min(.9,fieldRate)) ? "field" : "bat",
  };
  return {conditions, surface, chaseEdge:dew*.018};
}
