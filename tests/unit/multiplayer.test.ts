import assert from "node:assert/strict";
import {test} from "node:test";
import {newFriendDraft, newRoom, changeRoom, roomView, type Room} from "../../lib/room-engine";
import {playersById, squadsById, validateLineup} from "../../lib/draft";
import {simulateDuel} from "../../lib/simulation";
import {matchMargin,matchReport} from "../../lib/match-report";

const duel = async (...args: Parameters<typeof simulateDuel>) => simulateDuel(...args);
const play = (room: Room, seat: number, action: string, data = {}) => changeRoom(room, seat, {action, ...data}, duel);
function create(size = 2) {
  return newRoom("ABCDEFG", "secret-host", {size, seconds: 20, name: "Wankhede", blind: true});
}

test("room numbers ignore early team names and stay distinct from CPU labels", async () => {
  const room = create(4);
  await changeRoom(room, -1, {action:"join", name:"cpu xi 3"}, duel, "friend");
  for (const i of [0,1]) await play(room, i, "ready", {plan:"balanced"});
  await play(room,0,"start");
  assert.deepEqual(room.seats.map(s=>s.lineup.name), ["Player 1","Player 2","CPU XI 3","CPU XI 4"]);
});

test("a new turn draws a fresh squad even if the last squad has eligible players", async () => {
  const room = create();
  room.seed = "repeat-squad";
  await changeRoom(room, -1, {action:"join", name:"Eden"}, duel, "friend");
  for (const i of [0,1]) await play(room, i, "ready", {plan:"balanced"});
  await play(room, 0, "start");
  const shown = [new Set<string>(), new Set<string>()];
  for (let n = 0; n < 10; n++) {
    const i = n % 2;
    await play(room, i, "roll");
    assert.ok(!shown[i].has(room.squad!), "Repeated " + room.squad);
    shown[i].add(room.squad!);
    const [[id,[position]]] = Object.entries(room.options!);
    await play(room, i, "pick", {id,position});
  }
});

async function rollingRoom(seed:string) {
  const room=create();
  room.seed=seed;
  await changeRoom(room,-1,{action:"join",name:"Eden"},duel,"guest");
  for (const i of [0,1]) await play(room,i,"ready",{plan:"balanced"});
  await play(room,0,"start");
  return room;
}

test("a pick locks every season and franchise of that cricketer even with stale options", async () => {
  const room = await rollingRoom("locked-0");
  const csk = "csk-2021-4a8a2e3b", pune = "rps-2017-4a8a2e3b";
  await play(room, 0, "roll");
  await play(room, 0, "pick", {id: csk, position: 4});
  await play(room, 1, "roll");
  assert.equal(room.squad, "rps-2017");
  assert.equal(room.options![pune], undefined);
  // Even an older saved roster offering the Pune card cannot assign Dhoni twice.
  const stale = structuredClone(room);
  stale.options![pune] = [4];
  const before = structuredClone(stale);
  await assert.rejects(play(stale, 1, "pick", {id: pune, position: 4}),
    {status: 409, message: /Player 1 already picked MS Dhoni/});
  assert.deepEqual(stale, before);
  const [[id, [position]]] = Object.entries(room.options!);
  await play(room, 1, "pick", {id, position});
  assert.equal(room.seats[1].lineup.ids[position - 1], id);
  assert.equal(room.seats[0].lineup.ids[3], csk);
  assert.equal(room.seats[1].rerolls, 3);
  const otherRoom = await rollingRoom("locked-0");
  await play(otherRoom, 0, "roll");
  assert.ok(otherRoom.options![csk].includes(4));
});

test("team and year changes share three uses across picks, separately for each captain",async()=>{
  const room=await rollingRoom("change2");
  await assert.rejects(play(room,0,"roll",{squad:"mi-2016"}));
  await play(room,0,"roll");
  const current=()=>squadsById.get(room.squad!)!;
  const first=current();
  const before=structuredClone(room);
  await assert.rejects(play(room,0,"roll"));
  await assert.rejects(play(room,0,"reroll"));
  await assert.rejects(play(room,0,"reroll",{change:"both"}));
  await assert.rejects(play(room,0,"reroll",{change:"year",year:2024}));
  assert.deepEqual(room,before);
  await play(room,0,"reroll",{change:"year"});
  const second=current();
  assert.equal(first.short,second.short);
  assert.notEqual(first.year,second.year);
  await play(room,0,"reroll",{change:"team"});
  assert.notEqual(current().short,second.short);
  assert.equal(current().year,second.year);
  assert.equal(room.seats[0].rerolls,1);
  for (const i of [0,1]) {
    const [[id,[position]]]=Object.entries(room.options!);
    assert.equal(playersById.get(id)?.squad,room.squad);
    await play(room,i,"pick",{id,position});
    assert.equal(room.changes,undefined);
    await play(room,room.turn,"roll");
  }
  await play(room,0,"reroll",{change:"team"});
  assert.deepEqual(room.seats.map(s=>s.rerolls),[0,3]);
  assert.deepEqual(room.changes,{team:false,year:false});
  await assert.rejects(play(room,0,"reroll",{change:"team"}));
  await assert.rejects(play(room,0,"reroll",{change:"year"}));
});

test("a one-season franchise disables year changes without charging the captain",async()=>{
  const room=await rollingRoom("change162");
  await play(room,0,"roll");
  assert.equal(room.squad,"ktk-2011");
  assert.deepEqual(room.changes,{team:true,year:false});
  const before=structuredClone(room);
  await assert.rejects(play(room,0,"reroll",{change:"year"}));
  assert.deepEqual(room,before);
  await play(room,0,"reroll",{change:"team"});
  assert.equal(squadsById.get(room.squad!)?.year,2011);
  assert.equal(room.seats[0].rerolls,2);
});

test("both advertised changes leave a legal eleventh pick in a custom challenge formation", async () => {
  const formation = {BAT:4, WK:1, AR:2, BOWL:4};
  const room = newFriendDraft("ABCDEFG","owner",formation);
  await assert.rejects(changeRoom(room,-1,{action:"join",name:"Guest"},duel,"guest"));
  for (let i=0; i<10; i++) {
    const [[id,[position]]] = Object.entries(room.options!);
    await play(room,0,"pick",{id,position});
    await play(room,0,"roll");
  }
  for (const change of ["team","year"] as const) {
    const copy = structuredClone(room);
    if (!room.changes![change]) {
      await assert.rejects(play(copy,0,"reroll",{change}));
      assert.deepEqual(copy,room);
    } else {
      await play(copy,0,"reroll",{change});
      assert.equal(copy.seats[0].rerolls,2);
      assert.notEqual(copy.squad,room.squad);
    }
    const [[id,[position]]] = Object.entries(copy.options!);
    assert.equal(playersById.get(id)?.squad,copy.squad);
    await play(copy,0,"pick",{id,position});
    const xi = copy.seats[0].lineup;
    assert.equal(copy.phase,"confirm");
    assert.equal(validateLineup({...xi,captain:xi.ids[0]},"practice",""),null);
  }
});

test("only ready teams start, only the active seat can roll, and the clock never picks", async () => {
  const room = create();
  await assert.rejects(play(room, 0, "start"));
  await changeRoom(room, -1, {action: "join", name: "Eden"}, duel, "secret-friend");
  await assert.rejects(play(room, 1, "start"));
  await assert.rejects(play(room, 0, "start"));
  for (const seat of [0, 1]) await play(room, seat, "ready", {plan: "balanced"});
  await play(room, 0, "start");
  room.turnAt -= 90000;
  assert.equal(roomView(room, 1).turn, 0);
  await assert.rejects(play(room, 1, "roll"));
  await play(room, 0, "roll");
  const first = room.squad;
  await play(room, 0, "reroll", {change:"team"});
  assert.notEqual(room.squad, first);
  assert.equal(room.seats[0].rerolls, 2);
  await assert.rejects(play(room, 0, "pick", {id:"forged", position:1}));
  assert.ok(Object.keys(room.options!).length);
  assert.ok(!JSON.stringify(roomView(room, 0)).includes("secret-"));
});

for (const size of [2,4,8,16]) test("unique XIs, captain locks and a single champion for " + size + " seats", async () => {
  const room = create(size);
  await changeRoom(room, -1, {action:"join", name:"Eden"}, duel, "secret-friend");
  await play(room, 0, "ready", {plan:"death", formation: {BAT:4, WK:1, AR:2, BOWL:4}});
  await play(room, 1, "ready", {plan:"powerplay"});
  await play(room, 0, "start");
  const taken = new Set<string>();
  for (let i = 0; i < 22; i++) {
    const active = i % 2;
    await play(room, active, "roll");
    const [[id, positions]] = Object.entries(room.options!);
    const person = playersById.get(id)!.person;
    assert.ok(!taken.has(person));
    taken.add(person);
    await play(room, active, "pick", {id, position:positions[0]});
    await assert.rejects(play(room, active, "pick", {id, position:positions[0]}));
  }
  assert.equal(room.phase, "confirm");
  await assert.rejects(play(room, 1, "confirm", {captain:"forged"}));
  for (const i of [0,1]) {
    const lineup = room.seats[i].lineup;
    const ids = [...lineup.ids];
    [ids[0], ids[1]] = [ids[1], ids[0]];
    await play(room, i, "confirm", {captain:lineup.ids[0], keeper:lineup.keeper, ids});
    assert.deepEqual(room.seats[i].lineup.ids, ids);
  }
  assert.equal(room.phase, "finished");
  assert.equal(room.fixtures.length, size - 1);
  assert.equal(room.fixtures.at(-1)?.round, "Final");
  for (const {winner,result} of room.fixtures) {
    const match = result.matches[0];
    const name = room.seats[winner].lineup.name;
    const margin = matchMargin(match,name);
    assert.ok(margin.startsWith(name + " won "));
    assert.equal(matchReport(result,match,name).split("\n")[2],margin);
    assert.equal(matchMargin({...match,margin:"Super Over"},name),name+" won in the Super Over");
    assert.equal(matchMargin({...match,margin:"Higher bracket seed"},name),name+" won on bracket seeding");
  }
  assert.equal(new Set(room.seats.flatMap(s => s.lineup.ids.map(id => playersById.get(id)!.person))).size, size * 11);
  for (const s of room.seats) assert.equal(validateLineup(s.lineup, "practice", ""), null);
  await assert.rejects(play(room, 0, "confirm"));
});
