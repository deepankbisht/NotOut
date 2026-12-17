import {test} from "node:test";
import assert from "node:assert/strict";
import {freeDraftLink} from "../../lib/lineup-link";
import {readSharedXI} from "../../lib/draft";
import {practiceLineup} from "../lineups";

test("shared XIs preserve the batting and bowling order without carrying a name, seed or rank", () => {
  const lineup = {...practiceLineup("Private name"), draft: {seed: "private-seed", picks: []}};
  const link = freeDraftLink(lineup);
  const code = new URL(link, "https://example.test").searchParams.get("xi")!;
  assert.equal(link.includes("Private"), false);
  assert.equal(link.includes("private-seed"), false);
  assert.deepEqual(readSharedXI(code), practiceLineup("My IPL XI"));
  assert.equal(readSharedXI(code.replace(lineup.ids[0], lineup.ids[1])), null);
  assert.equal(readSharedXI(code + "x"), null);
  assert.equal(readSharedXI([code, code]), null);
});
