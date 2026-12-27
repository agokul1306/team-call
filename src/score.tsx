import { useCallback, useEffect, useRef, useState } from "react";
import { mark, overs, play, rate, verdict, type Ball, type Extra, type Innings, type Out } from "./engine";
import { isDemo } from "./phone";
import type { Backend, Match, State } from "./types";
import { msg, pname, runs as canRun, scores, Seg, Sure, usFirst, type Act } from "./ui";

/* ---------- balls: from the server, plus the ones still waiting for signal ---------- */
type Op = { add?: Ball; undo?: { inn: 1 | 2 } };
const key = (mid: string) => `tc-out-${mid}`;
const load = (mid: string): Op[] => { try { return JSON.parse(localStorage.getItem(key(mid)) || "[]"); } catch { return []; } };
const save = (mid: string, ops: Op[]) => { try { if (ops.length) localStorage.setItem(key(mid), JSON.stringify(ops)); else localStorage.removeItem(key(mid)); } catch { /* private mode */ } };
const apply = (balls: Ball[], op: Op) => (op.add ? [...balls, op.add] : balls.slice(0, -1));

export function useBalls(mid: string, backend: Backend, playing: boolean) {
  const [base, setBase] = useState<Ball[] | null>(null);
  const [ops, setOps] = useState<Op[]>(() => (isDemo ? [] : load(mid)));
  const [error, setError] = useState(""), [offline, setOffline] = useState(false);
  const cur = useRef({ base, ops, busy: false }); cur.current.base = base; cur.current.ops = ops;
  const put = (o: Op[]) => { cur.current.ops = o; setOps(o); if (!isDemo) save(mid, o); };

  const pull = useCallback(async () => {
    try { const b = await backend.live(mid); if (!cur.current.ops.length) { cur.current.base = b; setBase(b); } else if (!cur.current.base) setBase(b); setOffline(false); }
    catch (e) { if (/^No internet/.test(msg(e))) setOffline(true); else setError(msg(e)); }
  }, [backend, mid]);

  // Sends waiting balls one by one, in order. Bad signal: keep them and try again. Anything else: start fresh from the server.
  const flush = useCallback(async () => {
    const c = cur.current;
    if (c.busy || !c.base) return;
    c.busy = true;
    try {
      while (c.ops.length && c.base) {
        const op = c.ops[0], inn = op.add?.inn ?? op.undo!.inn, n = c.base.filter((b) => b.inn === inn).length;
        if (op.add) await backend.addBall(mid, n + 1, op.add); else await backend.undoBall(mid, inn, n);
        c.base = apply(c.base, op); setBase(c.base); put(c.ops.slice(1)); setOffline(false);
      }
    } catch (e) {
      if (/^No internet/.test(msg(e))) setOffline(true);
      else { put([]); setError(msg(e)); await pull(); }
    } finally { c.busy = false; }
  }, [backend, mid, pull]);

  useEffect(() => { void pull().then(flush); }, [pull, flush]);
  useEffect(() => {
    const t = setInterval(() => { if (document.hidden) return; if (cur.current.ops.length) void flush(); else if (playing) void pull(); }, 5000);
    const on = () => void flush(); addEventListener("online", on);
    return () => { clearInterval(t); removeEventListener("online", on); };
  }, [playing, pull, flush]);

  const balls = base ? ops.reduce(apply, base) : null;
  const push = (op: Op) => { setError(""); put([...cur.current.ops, op]); void flush(); };
  return { balls, waiting: ops.length, offline, error, add: (b: Ball) => push({ add: b }), undo: () => { const l = balls?.[balls.length - 1]; if (l) push({ undo: { inn: l.inn } }); } };
}

export function innings(m: Match, balls: Ball[]) {
  const us = Math.min(m.side, m.xi?.length ?? m.side), first = usFirst(m);
  // A total typed in replaces what the balls add up to.
  const whole = (I: Innings, k: 1 | 2): Innings => { const t = m.totals[k]; return t ? { ...I, runs: t.r, wkts: t.w, balls: t.b, done: "total" } : I; };
  const a = whole(play(balls, 1, { overs: m.overs, size: first ? us : m.side, closed: m.closed >= 1 || !!m.totals[2] || balls.some((b) => b.inn === 2) }), 1);
  const b = whole(play(balls, 2, { overs: m.overs, size: first ? m.side : us, target: a.runs + 1, closed: m.closed >= 2 }), 2);
  return { a, b, now: (a.done ? 2 : 1) as 1 | 2, end: a.done ? verdict(a, b, first, first ? m.side : us) : null };
}

/* ---------- live score ---------- */
export function Live({ m, s, backend, act, onOver, pickXi }: { m: Match; s: State; backend: Backend; act: Act; onOver: () => void; pickXi: () => void }) {
  const can = scores(s, m) && !m.result && !m.cancelled;
  const { balls, waiting, offline, error, add, undo } = useBalls(m.id, backend, !m.result);
  const [oops, setOops] = useState("");
  const [seen, setSeen] = useState<1 | 2 | 0>(0), [how, setHow] = useState<{ inn: number; by: "balls" | "total" } | null>(null);
  if (!balls) return <p>{offline ? "No internet. The score will load when you are back online." : "Loading the score…"}</p>;
  const { a, b, now, end } = innings(m, balls);
  const first = usFirst(m), I = now === 1 ? a : b, usBat = (now === 1) === first;
  const bat = usBat ? s.team.name : m.opponent, left = m.overs * 6 - b.balls, need = a.runs + 1 - b.runs;
  const run = async (p: Promise<void>) => { setOops(""); try { await act(p); return true; } catch (e) { setOops(msg(e)); return false; } };
  // Each innings is scored in its own way: every ball, or one total at the end. You can switch from balls to a total halfway.
  const by = how?.inn === now ? how.by : I.batters.length ? "balls" : "", typed = m.totals[now === 2 ? 1 : 2];
  const total = async (inn: 1 | 2, t: { runs: number; wkts: number; balls: number } | null) => { if (await run(backend.setTotal(m.id, inn, t))) setHow(null); };
  const last = balls[balls.length - 1], canUndo = last && !m.totals[last.inn];
  const show = seen || now;
  return <>
    <div className="score">
      <p>{bat}{now === 2 && ", chasing"}</p>
      <div className="big"><strong>{I.runs}/{I.wkts}</strong><span>{overs(I.balls)}<small> of {m.overs} overs</small></span></div>
      {now === 2 ? <p>{end ? `${end.text}` : <>Need <b>{need}</b> from <b>{left}</b> balls. {first ? s.team.name : m.opponent} made {a.runs}/{a.wkts}</>}</p> : <p>Run rate {rate(I.runs, I.balls)}</p>}
      {!I.done && I.over.length > 0 && <div className="over" aria-label="This over">{I.over.map((x, i) => <i key={i} className={x.w ? "w" : x.r >= 4 ? "four" : ""}>{mark(x)}</i>)}</div>}
    </div>
    {(offline || waiting > 0) && <p className="saved" role="status">{offline ? `No signal. ${waiting ? `${waiting} ${waiting === 1 ? "ball is" : "balls are"} saved on this phone and will be sent later. Keep scoring.` : "Showing the last score."}` : "Saving…"}</p>}
    {(error || oops) && <p role="alert">{error || oops}</p>}
    {can && (end ? <div className="acts"><button className="main" onClick={onOver}>Announce the winner</button>{m.totals[2] ? <button className="btn" onClick={() => total(2, null)}>Change this total</button> : canUndo && <button className="btn" onClick={undo}>Undo last ball</button>}</div>
      : by === "total" ? <TotalForm key={now} m={m} team={bat} target={now === 2 ? a.runs + 1 : undefined} from={I} save={(t) => total(now, t)} cancel={() => setHow(null)} />
      : by === "" ? <section className="box"><h3>{now === 1 ? `${bat} bat first` : `${bat} bat second`}. How do you want to score?</h3>
          <div className="types"><button onClick={() => (m.xi ? setHow({ inn: now, by: "balls" }) : pickXi())}><b>Ball by ball</b><small>{m.xi ? "Tap every ball. Full scorecard and player stats." : canRun(s) ? "Pick the playing XI first. Tap to do it now." : "The captain has to pick the playing XI first."}</small></button>
            <button onClick={() => setHow({ inn: now, by: "total" })}><b>Enter the total</b><small>Just runs, wickets and overs when the innings ends.</small></button></div>
          {now === 2 && (typed ? <button className="btn" onClick={() => total(1, null)}>Change the first innings total</button> : a.done === "closed" && m.closed === 1 ? <button className="btn" onClick={() => run(backend.closeInnings(m.id, 0))}>Go back to the first innings</button> : canUndo && <button className="btn" onClick={undo}>Undo last ball</button>)}</section>
      : <><Pad key={now} m={m} s={s} I={I} inn={now} usBat={usBat} add={add} last={canUndo ? last : undefined} undoLast={undo} end={() => run(backend.closeInnings(m.id, now))} />
          {waiting === 0 && <button className="btn" onClick={() => setHow({ inn: now, by: "total" })}>Enter the total instead</button>}</>)}
    {balls.length > 0 && <section className="cardwrap">{b.batters.length > 0 && <Seg label="Innings" items={[[1, first ? s.team.name : m.opponent], [2, first ? m.opponent : s.team.name]]} value={show} pick={(v) => setSeen(v as 1 | 2)} />}
      {m.totals[show] && <p><small>The score was entered as a total, so this card shows only the balls that were scored.</small></p>}
      <Card I={play(balls, show, { overs: m.overs, size: 99 })} m={m} s={s} /></section>}
  </>;
}

/* ---------- one innings as a total ---------- */
function TotalForm({ m, team, target, from, save, cancel }: { m: Match; team: string; target?: number; from: Innings; save: (t: { runs: number; wkts: number; balls: number }) => void; cancel: () => void }) {
  const [r, setR] = useState(from.runs ? String(from.runs) : ""), [w, setW] = useState(from.wkts ? String(from.wkts) : ""), [o, setO] = useState(String(from.balls ? Math.floor(from.balls / 6) : m.overs)), [b, setB] = useState(String(from.balls % 6));
  const num = (v: string) => v.replace(/\D/g, "").slice(0, 3);
  return <form className="box" onSubmit={(e) => { e.preventDefault(); save({ runs: +r, wkts: +w, balls: +o * 6 + +b }); }}><h3>{team}: innings total</h3>
    {target !== undefined && <p>They need <b>{target}</b> to win.</p>}
    <div className="two"><label>Runs<input id="tot-r" className="huge" inputMode="numeric" required value={r} onChange={(e) => setR(num(e.target.value))} /></label><label>Wickets<input id="tot-w" className="huge" inputMode="numeric" required value={w} onChange={(e) => setW(num(e.target.value))} /></label>
      <label>Overs<input id="tot-o" inputMode="numeric" required value={o} onChange={(e) => setO(num(e.target.value))} /></label><label>And balls<select id="tot-b" value={b} onChange={(e) => setB(e.target.value)}>{[0, 1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></label></div>
    <div className="acts"><button className="main">Save the total</button><button type="button" className="btn" onClick={cancel}>Back</button></div></form>;
}

/* ---------- the pad ---------- */
const EXTRA: Record<Extra, string> = { wd: "Wide", nb: "No ball", b: "Bye", lb: "Leg bye" };
const OUTS: Out[] = ["bowled", "caught", "lbw", "run out", "stumped", "hit wicket"];
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

function Pad({ m, s, I, inn, usBat, add, last, undoLast, end }: { m: Match; s: State; I: Innings; inn: 1 | 2; usBat: boolean; add: (b: Ball) => void; last?: Ball; undoLast: () => void; end: () => void }) {
  // Picked by the scorer but not part of a ball yet.
  const [pick, setPick] = useState<{ s?: string; n?: string; b?: string }>({});
  const [flip, setFlip] = useState(false), [x, setX] = useState<Extra | null>(null), [wicket, setWicket] = useState(false), [swap, setSwap] = useState<"" | "s" | "n" | "b">("");
  const count = I.balls + I.extras.wd + I.extras.nb + I.wkts;
  // After an undo, the same people are still in.
  const back = useRef<typeof pick>({});
  const undo = last && (() => { if (last.inn === inn) back.current = { s: last.s, n: last.n, b: last.b }; undoLast(); });
  useEffect(() => { setPick(back.current); back.current = {}; setFlip(false); }, [I.runs, count]);
  const nm = (id: string | null | undefined) => pname(id ?? null, m, s);
  let st = pick.s ?? I.striker, nst = pick.n ?? I.nonStriker; const bw = pick.b ?? I.bowler;
  if (flip) [st, nst] = [nst, st];
  const out = I.batters.filter((p) => p.out).map((p) => p.id), field = m.xi ?? [];
  const setEnd = (e: "s" | "n", id: string) => setPick({ ...pick, [flip ? (e === "s" ? "n" : "s") : e]: id });

  const batters = (not: string | null) => usBat ? field.filter((id) => !out.includes(id) && id !== not) : I.batters.filter((p) => !p.out && p.id !== not).map((p) => p.id);
  const bowlers = usBat ? I.bowlers.map((p) => p.id) : field;
  const ask = swap || (!st ? "s" : !nst ? "n" : !bw ? "b" : "");
  if (ask) {
    const other = ask === "s" ? nst : st, isBat = ask !== "b";
    const label = ask === "b" ? (I.balls ? "Who bowls the next over?" : "Who opens the bowling?") : I.balls || I.wkts ? "Who comes in to bat?" : ask === "s" ? "Who faces the first ball?" : "Who is at the other end?";
    const list = (isBat ? batters(other) : bowlers.filter((id) => id !== I.lastBowler || swap === "b"));
    return <Pick key={ask + I.wkts + I.balls} label={swap ? "Change to" : label} list={list} name={nm} info={(id) => { const p = isBat ? I.batters.find((q) => q.id === id) : undefined, q = I.bowlers.find((z) => z.id === id); return p ? `${p.runs} (${p.balls})` : !isBat && q ? `${overs(q.balls)}-${q.runs}-${q.wkts}` : ""; }}
      type={isBat ? !usBat : usBat} hint={isBat ? `Batter ${I.batters.length + (ask === "n" && pick.s ? 1 : 0) + 1}` : `Bowler ${I.bowlers.length + 1}`}
      done={(id) => { if (ask === "b") setPick({ ...pick, b: id }); else setEnd(ask, id); setSwap(""); }}
      cancel={swap ? () => setSwap("") : undefined} undo={undo} />;
  }
  const base = { inn, s: st!, n: nst!, b: bw!, w: null, o: null, f: null } as const;
  const runs = (n: number) => { add(!x ? { ...base, r: n, x: null, xr: 0 } : x === "nb" ? { ...base, r: n, x, xr: 1 } : x === "wd" ? { ...base, r: 0, x, xr: n + 1 } : { ...base, r: 0, x, xr: n }); setX(null); };
  if (wicket) return <Wicket x={x} st={st!} nst={nst!} name={nm} fielders={usBat ? [] : field} cancel={() => setWicket(false)} done={(w) => {
    const r = w.how === "run out" ? w.runs : 0;
    add({ ...base, ...(x === "wd" ? { r: 0, x, xr: r + 1 } : x === "nb" ? { r, x, xr: 1 } : { r, x: null, xr: 0 }), w: w.how, o: w.who, f: w.f }); setWicket(false); setX(null);
  }} />;
  const B = I.bowlers.find((p) => p.id === bw), line = (id: string) => { const p = I.batters.find((q) => q.id === id); return `${p?.runs ?? 0} (${p?.balls ?? 0})`; };
  const nums = x === "b" || x === "lb" ? [1, 2, 3, 4] : [0, 1, 2, 3, 4, 5, 6];
  return <div className="pad">
    <div className="crease"><button onClick={() => setSwap("s")}><I2 />{nm(st)}<b>{line(st!)}</b></button><button onClick={() => setSwap("n")}>{nm(nst)}<b>{line(nst!)}</b></button><button onClick={() => setSwap("b")}><span>{nm(bw)}<small>bowling</small></span><b>{B ? `${overs(B.balls)}-${B.maidens}-${B.runs}-${B.wkts}` : "0.0-0-0-0"}</b></button></div>
    <Seg label="Extras" items={(Object.keys(EXTRA) as Extra[]).map((k) => [k, EXTRA[k]])} value={x} pick={(k) => setX(k === x ? null : k)} />
    {x && <p className="hint">{x === "wd" ? "Wide: how many did they run? Tap 0 for just the wide." : x === "nb" ? "No ball: tap the runs off the bat." : `${EXTRA[x]}: tap the runs.`}</p>}
    <div className="nums">{nums.map((n) => <button key={n} className={n === 4 || n === 6 ? "hit" : ""} onClick={() => runs(n)}>{n}</button>)}{x !== "b" && x !== "lb" && <button className="out" onClick={() => setWicket(true)}>Out</button>}</div>
    <div className="acts"><button className="btn" disabled={!undo} onClick={undo}>Undo</button><button className="btn" onClick={() => setFlip(!flip)}>Swap ends</button><Sure label="End innings" yes="Yes, end this innings" no="Keep going" run={end} /></div>
  </div>;
}
const I2 = () => <i className="facing" aria-label="Facing" />;

function Pick({ label, list, name, info, type, hint, done, cancel, undo }: { label: string; list: string[]; name: (id: string) => string; info: (id: string) => string; type: boolean; hint: string; done: (id: string) => void; cancel?: () => void; undo?: () => void }) {
  const [t, setT] = useState("");
  return <div className="pad"><h3>{label}</h3>
    {list.length > 0 && <div className="picklist">{list.map((id) => <button key={id} onClick={() => done(id)}>{name(id)}<small>{info(id)}</small></button>)}</div>}
    {type && <form className="inline" onSubmit={(e) => { e.preventDefault(); done("o:" + (t.trim() || hint)); }}><label>{list.length ? "Or someone new" : "Their name"}<input id="opp" maxLength={30} value={t} placeholder={hint} onChange={(e) => setT(e.target.value)} /></label><button className="main">Add</button></form>}
    <div className="acts">{cancel && <button className="btn" onClick={cancel}>Back</button>}{!cancel && undo && <button className="btn" onClick={undo}>Undo last ball</button>}</div></div>;
}

function Wicket({ x, st, nst, name, fielders, done, cancel }: { x: Extra | null; st: string; nst: string; name: (id: string) => string; fielders: string[]; done: (w: { how: Out; who: string; runs: number; f: string | null }) => void; cancel: () => void }) {
  const [how, setHow] = useState<Out | null>(null), [who, setWho] = useState(st), [runs, setRuns] = useState(0), [f, setF] = useState("");
  const can = OUTS.filter((o) => (x === "nb" ? o === "run out" : x === "wd" ? ["run out", "stumped", "hit wicket"].includes(o) : true));
  return <div className="pad"><h3>How were they out?</h3><Seg cls="wrap" label="How out" items={can.map((o) => [o, cap(o)])} value={how} pick={setHow} />
    {how === "run out" && <><p className="lab">Who is out?</p><Seg label="Who is out" items={[[st, name(st)], [nst, name(nst)]]} value={who} pick={setWho} /><p className="lab">Runs completed</p><Seg label="Runs completed" items={[0, 1, 2, 3].map((n) => [n, n])} value={runs} pick={setRuns} /></>}
    {how && how !== "bowled" && how !== "lbw" && how !== "hit wicket" && fielders.length > 0 && <label>{how === "caught" ? "Caught by" : how === "stumped" ? "Stumped by" : "Run out by"} (optional)<select id="fielder" value={f} onChange={(e) => setF(e.target.value)}><option value="">Not sure</option>{fielders.map((id) => <option key={id} value={id}>{name(id)}</option>)}</select></label>}
    <div className="acts"><button className="main" disabled={!how} onClick={() => done({ how: how!, who: how === "run out" ? who : st, runs, f: f || null })}>Save wicket</button><button className="btn" onClick={cancel}>Back</button></div></div>;
}

/* ---------- scorecard ---------- */
export function Card({ I, m, s }: { I: Innings; m: Match; s: State }) {
  const nm = (id: string | null) => pname(id, m, s), e = I.extras, total = e.wd + e.nb + e.b + e.lb;
  const how = (o: Innings["batters"][number]["out"]) => !o ? "not out" : o.how === "caught" ? (o.f === o.b ? `c and b ${nm(o.b)}` : `${o.f ? `c ${nm(o.f)}` : "caught"} b ${nm(o.b)}`) : o.how === "stumped" ? `${o.f ? `st ${nm(o.f)}` : "stumped"} b ${nm(o.b)}` : o.how === "run out" ? `run out${o.f ? ` (${nm(o.f)})` : ""}` : `${o.how === "bowled" ? "" : `${o.how} `}b ${nm(o.b)}`;
  return <div className="card">
    <table><thead><tr><th>Batting</th><th>R</th><th>B</th><th>4s</th><th>6s</th></tr></thead><tbody>{I.batters.map((p) => <tr key={p.id}><td>{nm(p.id)}<small>{how(p.out)}</small></td><td><b>{p.runs}</b></td><td>{p.balls}</td><td>{p.fours}</td><td>{p.sixes}</td></tr>)}
      <tr><td>Extras<small>{`wd ${e.wd}, nb ${e.nb}, b ${e.b}, lb ${e.lb}`}</small></td><td><b>{total}</b></td><td colSpan={3} /></tr></tbody></table>
    <table><thead><tr><th>Bowling</th><th>O</th><th>M</th><th>R</th><th>W</th></tr></thead><tbody>{I.bowlers.map((p) => <tr key={p.id}><td>{nm(p.id)}</td><td>{overs(p.balls)}</td><td>{p.maidens}</td><td>{p.runs}</td><td><b>{p.wkts}</b></td></tr>)}</tbody></table>
    {I.fow.length > 0 && <p><small>Wickets: {I.fow.map((f) => `${f.runs}/${f.wkt} ${nm(f.id)} (${overs(f.balls)})`).join(", ")}</small></p>}
  </div>;
}
