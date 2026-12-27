// node --experimental-strip-types test/engine.test.mjs
import assert from "node:assert/strict";
import { mark, overs, play, verdict } from "../src/engine.ts";
const O = { overs: 2, size: 11 }, B = (o = {}) => ({ inn: 1, r: 0, x: null, xr: 0, w: null, o: null, s: "A", n: "B", b: "X", f: null, ...o });
let i = play([B({ r: 1 })], 1, O); assert.deepEqual([i.striker, i.nonStriker], ["B", "A"], "a single swaps the batters");
i = play([B({ x: "wd", xr: 1 })], 1, O); assert.deepEqual([i.runs, i.balls, i.striker, i.batters[0].balls, i.bowlers[0].runs], [1, 0, "A", 0, 1], "wide: a run, no ball, no swap");
i = play([B({ x: "wd", xr: 2 })], 1, O); assert.deepEqual([i.runs, i.striker], [2, "B"], "wide and one run: they crossed");
i = play([B({ x: "nb", xr: 1, r: 4 })], 1, O); assert.deepEqual([i.runs, i.balls, i.batters[0].runs, i.batters[0].balls, i.bowlers[0].runs, i.extras.nb], [5, 0, 4, 1, 5, 1]);
i = play([B({ x: "nb", xr: 1, r: 1 })], 1, O); assert.equal(i.striker, "B");
i = play([B({ x: "lb", xr: 1 })], 1, O); assert.deepEqual([i.runs, i.balls, i.batters[0].runs, i.batters[0].balls, i.bowlers[0].runs, i.striker], [1, 1, 0, 1, 0, "B"]);
i = play(Array(6).fill(B()), 1, O); assert.deepEqual([i.striker, i.bowler, i.lastBowler, i.bowlers[0].maidens, overs(i.balls)], ["B", null, "X", 1, "1.0"], "end of over");
i = play([...Array(5).fill(B()), B({ r: 1 })], 1, O); assert.deepEqual([i.striker, i.bowlers[0].maidens], ["A", 0], "a single off the last ball keeps the strike");
i = play([...Array(5).fill(B()), B({ x: "lb", xr: 1 })], 1, O); assert.equal(i.bowlers[0].maidens, 1, "leg byes do not spoil a maiden");
i = play([B({ w: "caught", o: "A", f: "F" })], 1, O); assert.deepEqual([i.striker, i.nonStriker, i.wkts, i.bowlers[0].wkts], [null, "B", 1, 1]);
i = play([B({ r: 1, w: "run out", o: "B" })], 1, O); assert.deepEqual([i.striker, i.nonStriker, i.runs, i.bowlers[0].wkts], [null, "A", 1, 0], "non-striker run out going for a second");
i = play([...Array(5).fill(B()), B({ w: "bowled", o: "A" })], 1, O); assert.deepEqual([i.striker, i.nonStriker], ["B", null], "wicket off the last ball: the other batter faces");
assert.equal(play(Array(12).fill(B()), 1, O).done, "overs"); assert.equal(play([B({ w: "bowled", o: "A" })], 1, { overs: 2, size: 2 }).done, "all out");
assert.equal(play([B({ r: 4 })], 1, { ...O, target: 4 }).done, "target"); assert.equal(play([], 1, { ...O, closed: true }).done, "closed");
const f = play([B({ r: 6 })], 1, { ...O, closed: true }), s = (r, o = {}) => play([B({ inn: 2, r })], 2, { overs: 2, size: 11, target: 7, closed: true, ...o });
// 6 all out, then chase
assert.deepEqual(verdict(f, play([B({ inn: 2, r: 4 }), B({ inn: 2, r: 4 })], 2, { ...O, target: 7 }), true, 11), { result: "lost", text: "Lost by 10 wickets" });
assert.deepEqual(verdict(f, s(4), true, 11), { result: "won", text: "Won by 2 runs" }); assert.deepEqual(verdict(f, s(6), false, 11), { result: "tied", text: "Scores level" });
assert.deepEqual(verdict(f, s(5), false, 11), { result: "lost", text: "Lost by 1 run" }); assert.equal(verdict(f, play([], 2, { ...O, target: 7 }), true, 11), null);
assert.deepEqual([B({ x: "wd", xr: 3 }), B({ x: "nb", xr: 1, r: 4 }), B({ x: "lb", xr: 2 }), B({ w: "bowled" }), B({ r: 6 })].map(mark), ["3Wd", "Nb4", "2Lb", "W", "6"]);
console.log("Scoring: all checks passed");
