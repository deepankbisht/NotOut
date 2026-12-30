import assert from "node:assert/strict";
import {test} from "node:test";
import {newRoom, changeRoom, roomView, type Room} from "../../lib/room-engine";
import {playersById, validateLineup} from "../../lib/draft";
import {simulateDuel} from "../../lib/simulation";
import {matchMargin,matchReport} from "../../lib/match-report";

const duel = async (...args: Parameters<typeof simulateDuel>) => simulateDuel(...args);
const play = (room: Room, seat: number, action: string, data = {}) => changeRoom(room, seat, {action, ...data}, duel);
function create(size = 2) {
  return newRoom("ABCDEFG", "secret-host", {size, seconds: 20, name: "Wankhede", blind: true});
}

test("CPU teams respect the same case-insensitive name uniqueness as guests", async () => {
  const room = create(4);
  await changeRoom(room, -1, {action:"join", name:"cpu xi 3"}, duel, "friend");
  for (const i of [0,1]) await play(room, i, "ready", {plan:"balanced"});
  await play(room,0,"start");
  assert.equal(new Set(room.seats.map(s=>s.lineup.name.toLowerCase())).size, 4);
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
  await play(room, 0, "reroll");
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
    await play(room, i, "confirm", {captain:lineup.ids[0], keeper:lineup.keeper, ids:lineup.ids});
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
