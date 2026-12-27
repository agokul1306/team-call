// The rules of scoring. Takes the list of balls and works out everything else, so undo is just removing the last ball.
// A player id is a member id, "g:Name" for a guest or "o:Name" for the other team.
export type Extra = "wd" | "nb" | "b" | "lb";
export type Out = "bowled" | "caught" | "lbw" | "run out" | "stumped" | "hit wicket";
/** r: runs off the bat. xr: extra runs, including the one for a wide or no ball. s, n, b: striker, non-striker, bowler. o: who is out. f: fielder. */
export type Ball = { inn: 1 | 2; r: number; x: Extra | null; xr: number; w: Out | null; o: string | null; s: string; n: string; b: string; f: string | null };
export type Batter = { id: string; runs: number; balls: number; fours: number; sixes: number; out: { how: Out; b: string; f: string | null } | null };
export type Bowler = { id: string; balls: number; runs: number; wkts: number; maidens: number };
export type Innings = {
  runs: number; wkts: number; balls: number; extras: Record<Extra, number>; batters: Batter[]; bowlers: Bowler[];
  striker: string | null; nonStriker: string | null; bowler: string | null; lastBowler: string | null;
  over: Ball[]; fow: { runs: number; wkt: number; balls: number; id: string }[]; done: false | "all out" | "overs" | "target" | "closed" | "total";
};
export const legal = (b: Ball) => b.x !== "wd" && b.x !== "nb";
export const overs = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;
export const rate = (runs: number, balls: number) => (balls ? ((runs * 6) / balls).toFixed(2) : "0.00");

/** size: how many can bat. target: runs needed to win, in the second innings. */
export function play(all: Ball[], inn: 1 | 2, o: { overs: number; size: number; target?: number; closed?: boolean }): Innings {
  const I: Innings = { runs: 0, wkts: 0, balls: 0, extras: { wd: 0, nb: 0, b: 0, lb: 0 }, batters: [], bowlers: [], striker: null, nonStriker: null, bowler: null, lastBowler: null, over: [], fow: [], done: false };
  const bat = (id: string) => I.batters.find((x) => x.id === id) ?? (I.batters.push({ id, runs: 0, balls: 0, fours: 0, sixes: 0, out: null }), I.batters[I.batters.length - 1]);
  const bowl = (id: string) => I.bowlers.find((x) => x.id === id) ?? (I.bowlers.push({ id, balls: 0, runs: 0, wkts: 0, maidens: 0 }), I.bowlers[I.bowlers.length - 1]);
  let given = 0; // runs against the bowler in this over
  for (const b of all) {
    if (b.inn !== inn) continue;
    if (I.bowler === null) { I.over = []; given = 0; }
    const s = bat(b.s), B = bowl(b.b); bat(b.n);
    I.runs += b.r + b.xr;
    if (b.x) I.extras[b.x] += b.xr;
    if (b.x !== "wd") s.balls++;
    s.runs += b.r; if (b.r === 4) s.fours++; if (b.r === 6) s.sixes++;
    const cost = b.r + (legal(b) ? 0 : b.xr); // byes and leg byes are not the bowler's
    B.runs += cost; given += cost;
    I.over.push(b);
    if (legal(b)) { I.balls++; B.balls++; }
    // Batters cross on odd runs. The one run for a wide or no ball is not run.
    const ran = b.r + (b.x === "wd" || b.x === "nb" ? b.xr - 1 : b.xr);
    let [p, q]: (string | null)[] = ran % 2 ? [b.n, b.s] : [b.s, b.n];
    if (b.w && b.o) {
      I.wkts++; bat(b.o).out = { how: b.w, b: b.b, f: b.f };
      if (b.w !== "run out") B.wkts++;
      I.fow.push({ runs: I.runs, wkt: I.wkts, balls: I.balls, id: b.o });
      if (p === b.o) p = null; else q = null;
    }
    I.bowler = I.lastBowler = b.b;
    if (legal(b) && I.balls % 6 === 0) { [p, q] = [q, p]; I.bowler = null; if (given === 0) B.maidens++; }
    I.striker = p; I.nonStriker = q;
  }
  I.done = o.target !== undefined && I.runs >= o.target ? "target" : I.wkts >= o.size - 1 ? "all out" : I.balls >= o.overs * 6 ? "overs" : o.closed ? "closed" : false;
  return I;
}

export const mark = (b: Ball) => {
  const w = b.w ? "W" : "";
  if (b.x === "wd") return `${b.xr > 1 ? b.xr : ""}Wd${w}`;
  if (b.x === "nb") return `Nb${b.r || ""}${w}`;
  if (b.x) return `${b.xr}${b.x === "b" ? "B" : "Lb"}${w}`;
  return w ? `W${b.r || ""}` : String(b.r);
};

/** The result once both innings are over, from our side. */
export function verdict(first: Innings, second: Innings, usFirst: boolean, size2: number): { result: "won" | "lost" | "tied"; text: string } | null {
  if (!second.done) return null;
  if (second.runs === first.runs) return { result: "tied", text: "Scores level" };
  const chased = second.runs > first.runs, won = chased !== usFirst;
  const n = chased ? size2 - 1 - second.wkts : first.runs - second.runs;
  return { result: won ? "won" : "lost", text: `${won ? "Won" : "Lost"} by ${n} ${chased ? "wicket" : "run"}${n === 1 ? "" : "s"}` };
}
