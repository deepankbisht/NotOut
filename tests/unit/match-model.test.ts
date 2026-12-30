import assert from "node:assert/strict";
import {test} from "node:test";
import {practiceLineup} from "../lineups";
import {simulateDuel, simulateTournament} from "../../lib/simulation";
import {battingEdge, bowlerWeight, captainInfluence, chasePressure, deliveryWeights, drawDelivery,
  matchupEdge, momentumAfter, samplePrior} from "../../lib/match-model";
import {drawConditions, historicalPair, seasonForm} from "../../lib/match-history";
import {matchPlayback} from "../../lib/match-playback";
import {matchReport} from "../../lib/match-report";
import {playersById, preferredRatedPlayer} from "../../lib/draft";

test("a bowler leads at gaps of zero or one in either direction, never at two",()=>{
  for(const gap of [0,1]) {
    assert.equal(bowlerWeight(85,85-gap),.58);
    assert.equal(bowlerWeight(85,85+gap),.58);
  }
  for(const gap of [2,3,4,5,6,10]) {
    assert.equal(bowlerWeight(85,85-gap),.47);
    assert.equal(bowlerWeight(85,85+gap),.47);
  }
  assert.equal(bowlerWeight(undefined,88),.47);
  const neutral = [.4,.3,.08,.01,.12,0,.04,.05];
  const close = deliveryWeights(neutral,neutral,90,89,0);
  const regular = deliveryWeights(neutral,neutral,90,88,0);
  assert.deepEqual(regular,deliveryWeights(neutral,neutral,90,85,0));
  assert.ok(close[7] > regular[7] && close[4] < regular[4]);
  const sample = (weights:number[], pressure:number) => {
    let wickets=0, runs=0, boundaries=0;
    // Identical, evenly spaced draws compare normalized outcomes without sampling noise.
    for (let i=0; i<10000; i++) {
      const outcome = drawDelivery(weights, 0, pressure, (i+.5)/10000);
      if (outcome===7) wickets++;
      else {
        runs+=outcome;
        if (outcome>=4) boundaries++;
      }
    }
    return {wickets, runs, boundaries};
  };
  const near=sample(close,0), base=sample(regular,0), pressure=sample(regular,1);
  assert.ok(near.wickets>base.wickets && near.runs<base.runs);
  assert.ok(pressure.wickets>base.wickets && pressure.boundaries>base.boundaries);
});

test("automatic picks prefer a bowler one point behind a batter but not two",()=>{
  const players=[...playersById.values()];
  const batter=players.find(p=>p.role==="BAT")!;
  const bowler=players.find(p=>p.role==="BOWL")!;
  for (const gap of [0,1,2,3,4]) {
    const pick=preferredRatedPlayer([batter,bowler],p=>p===batter ? 90 : 90-gap);
    assert.equal(pick?.id,gap<2 ? bowler.id : batter.id);
  }
});

test("chasing pressure, settled partnerships and wickets change the next delivery",()=>{
  assert.equal(chasePressure(Infinity,60,3),0);
  assert.ok(chasePressure(30,12,6)>chasePressure(12,12,6));
  assert.ok(chasePressure(20,12,8)>chasePressure(20,12,2));
  assert.ok(momentumAfter(0,6)>momentumAfter(0,0));
  assert.ok(momentumAfter(1,7)<0);
  assert.ok(battingEdge(50,0)>battingEdge(0,0));
  assert.equal(battingEdge(50,0),battingEdge(150,0));
  assert.ok(samplePrior(2,5)>samplePrior(15,100));
  assert.ok(captainInfluence(90,14)>captainInfluence(65,14));
  assert.ok(captainInfluence(90,14)>captainInfluence(90,2));
});

test("the toss is independent of the ground and dew only benefits the chase",()=>{
  const draw = (dew:number, toss:number, pitch=.5, decision=.5) => {
    const numbers=[.1,pitch,dew,toss,decision];
    return drawConditions(()=>numbers.shift()!);
  };
  const dry=draw(.1,.49), light=draw(.6,.49), heavy=draw(.9,.5);
  assert.equal(dry.conditions.toss,"ours");
  assert.equal(heavy.conditions.toss,"theirs");
  assert.equal(dry.surface,heavy.surface);
  assert.equal(dry.conditions.venue,heavy.conditions.venue);
  assert.equal(dry.chaseEdge,0);
  assert.ok(light.chaseEdge>0 && heavy.chaseEdge>light.chaseEdge);
  assert.ok(draw(.1,.5,.99).surface>draw(.1,.5,.01).surface);
  assert.equal(draw(.1,.5,.5,0).conditions.decision,"field");
  assert.equal(draw(.1,.5,.5,.99).conditions.decision,"bat");
});

test("the scorecard counts only legal balls for the actual striker and bowler",()=>{
  const run=simulateDuel(practiceLineup("A"),practiceLineup("B"),"count-matchups");
  const match=run.matches[0];
  assert.equal(match.bowlingPreferenceMargin,2);
  for (const side of ["ours","theirs"] as const) {
    const innings=match[side];
    const batting=side==="ours" ? match.stats : match.opponentStats!;
    const bowling=side==="ours" ? match.opponentStats! : match.stats;
    let striker=0, partner=1, next=2, balls=0, close=0, history=0;
    for (const event of innings.deliveries!) {
      if (event==="wide") continue;
      const batter=playersById.get(batting[striker].id)!;
      const bowler=playersById.get(bowling[innings.overBowlers![Math.floor(balls/6)]].id)!;
      if (Math.abs(batter.rating!.overall-bowler.rating!.overall)<2) close++;
      if (historicalPair(batter,bowler).balls>0) history++;
      if (event==="wicket") striker=next++;
      else if (event%2) [striker,partner]=[partner,striker];
      if (++balls%6===0) [striker,partner]=[partner,striker];
    }
    assert.equal(balls,innings.balls);
    assert.equal(close,innings.factors!.closeBalls);
    assert.equal(history,innings.factors!.historyBalls);
  }
});

test("one seed reproduces conditions and deliveries, while captain choice changes cricket",()=>{
  const a=practiceLineup("A"), b=practiceLineup("B");
  let changed=0;
  for(let i=0;i<20;i++){
    const key="conditions-"+i;
    const first=simulateDuel(a,b,key);
    assert.deepEqual(first,simulateDuel(a,b,key));
    const m=first.matches[0];
    const other=simulateDuel({...a,captain:a.ids[10]},b,key).matches[0];
    assert.equal(other.conditions?.venue,m.conditions?.venue);
    assert.equal(other.conditions?.toss,m.conditions?.toss);
    assert.equal(other.conditions?.dew,m.conditions?.dew);
    if(JSON.stringify(m.ours.deliveries)!==JSON.stringify(other.ours.deliveries)) changed++;
    const c=m.conditions!;
    assert.ok(c.venue && c.pitch);
    assert.equal(m.battingFirst===c.toss,c.decision==="bat");
    assert.ok(matchReport(first,m).includes(c.venue));
  }
  assert.ok(changed>0);
  const solo=simulateTournament(a,"solo-conditions");
  assert.ok(solo.matches.every(m=>m.conditions?.venue));
  assert.ok(solo.matches.every(m=>m.bowlingPreferenceMargin===2));
  assert.ok(new Set(solo.matches.map(m=>m.conditions?.venue)).size>1);
  const innings = solo.matches.flatMap(m=>[m.ours,m.theirs]);
  assert.ok(innings.some(s=>s.factors!.closeBalls>0));
  assert.ok(innings.some(s=>s.factors!.historyBalls>0));
  for (const s of innings) {
    assert.ok(s.factors!.closeBalls<=s.balls && s.factors!.historyBalls<=s.balls);
    assert.equal(Boolean(s.factors!.example),s.factors!.historyBalls>0);
  }
  const frames=matchPlayback(solo.matches[0]);
  for(const f of frames) {
    if(f.pace==="start" || f.recent?.at(-1)==="wicket") assert.equal(f.partnership,0);
    assert.ok((f.partnership??0)<=f.score.runs);
  }
});

test("historical matchup records follow the selected seasons without counting a year twice",()=>{
  const find=(name:string,year:number)=>[...playersById.values()].find(p=>p.name===name&&p.year===year)!;
  const kohli=find("Virat Kohli",2016), bumrah=find("Jasprit Bumrah",2016);
  const same=historicalPair(kohli,bumrah);
  assert.deepEqual(same,{balls:4,runs:6,wickets:0});
  assert.deepEqual(historicalPair(kohli,kohli),{balls:0,runs:0,wickets:0});
  const newer=find("Jasprit Bumrah",2024);
  const other=historicalPair(find("Virat Kohli",2024),newer);
  assert.deepEqual(other,{balls:3,runs:0,wickets:1});
  assert.ok(matchupEdge(other)<0 && matchupEdge(same)>0);
  assert.equal(matchupEdge({balls:0,runs:0,wickets:0}),0);
  assert.ok(matchupEdge({balls:40,runs:60,wickets:0})>matchupEdge(same));
  assert.equal(historicalPair(kohli,newer).balls,same.balls+other.balls);
  assert.ok(seasonForm(kohli).bat>0 && seasonForm(newer).bowl>0);
});
