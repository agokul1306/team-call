import { useState } from "react";
import { APP_NAME } from "./config";
import { overs, type Batter } from "./engine";
import { innings, Live, useBalls } from "./score";
import { AnswerFor } from "./screens";
import type { Backend, Match, Question, Result, State } from "./types";
import { Badge, DateBlock, future, go, Head, I, isAdmin, plural, pname, Row, runs, scores, ScoreLine, Seg, Shirt, stage, Sure, Tally, time, useDo, usFirst, wa, when, type Act } from "./ui";

type P = { m: Match; s: State; backend: Backend; act: Act };
type Step = "in" | "xi" | "toss" | "score" | "result";
const NAMES: Record<Step, string> = { in: "Who's in", xi: "Playing XI", toss: "Toss", score: "Score", result: "Result" };

export function MatchPage({ m, s, backend, act, open }: P & { open?: string }) {
  const admin = runs(s), st = stage(m), q = s.questions.find((x) => x.id === m.qid), series = s.series.find((x) => x.id === m.seriesId);
  const done: Record<Step, boolean> = { in: !!m.xi || (!!q && (!q.open || q.answered >= s.members.length)), xi: !!m.xi, toss: m.tossUs !== null, score: m.innings.length > 1 && !!m.result, result: !!m.result };
  // Where the match stands now. The tabs let anyone look back.
  const at: Step = m.result ? "result" : m.tossUs !== null ? "score" : m.xi && (scores(s, m) || st === "late") ? "toss" : m.xi ? "xi" : q && admin && q.answered >= s.members.length ? "xi" : "in";
  const [step, setStep] = useState<Step>(open && open in NAMES ? open as Step : at);
  const { note, run } = useDo(act);
  const linked = s.questions.filter((x) => x.matchId === m.id && x.kind !== "match");
  const p = { m, s, backend, act };
  return <><Head back={m.seriesId ? `series-${m.seriesId}` : "matches"}>{series ? series.name : "Match"}</Head>
    <div className="page match">
      <div className="lead"><h2>{m.title}</h2><Badge m={m} />
        {m.startsAt && <div className="fixture"><DateBlock iso={m.startsAt} /><p><b>{time(m.startsAt)}</b>, {m.overs} overs{m.side !== 11 && `, ${m.side} a side`}{m.place && <><br /><a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(m.place)}`}><I n="pin" />{m.place}</a></>}</p></div>}
        {m.detail && <p>{m.detail}</p>}</div>
      {!m.cancelled && <>
        <nav className="flow" aria-label="Match steps">{(Object.keys(NAMES) as Step[]).map((k, i) => <button key={k} aria-current={step === k ? "step" : undefined} className={done[k] ? "done" : k === at ? "now" : ""} onClick={() => setStep(k)}><i>{done[k] ? <I n="yes" /> : i + 1}</i>{NAMES[k]}</button>)}</nav>
        {step === "in" && <WhoIsIn q={q} {...p} next={() => setStep("xi")} />}
        {step === "xi" && <Eleven q={q} {...p} next={() => setStep("toss")} />}
        {step === "toss" && <Toss key={String(m.tossUs)} {...p} next={() => setStep("score")} />}
        {step === "score" && (m.tossUs === null ? <p>{scores(s, m) ? <>Say who won the toss first, so the app knows who batted. <button className="link" onClick={() => setStep("toss")}>Go to the toss</button></> : "The score shows here once the match starts."}</p> : <Live {...p} onOver={() => setStep("result")} pickXi={() => runs(s) && setStep("xi")} />)}
        {step === "result" && <ResultStep {...p} />}
      </>}
      {(linked.length > 0 || admin) && !m.cancelled && step !== "score" && <section><h3>Updates for this match</h3>{linked.length > 0 && <div className="rows">{linked.map((x) => <Row key={x.id} q={x} s={s} />)}</div>}
        {admin && !m.result && <a className="btn" href={`#alert-${m.id}`}><I n="horn" />Send an alert about this match</a>}</section>}
      {st === "next" && step !== "score" && m.startsAt && <a className="btn" target="_blank" rel="noreferrer" href={`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`${s.team.name}: ${m.title}`)}&dates=${stamp(m.startsAt)}/${stamp(m.startsAt, 108e5)}&location=${encodeURIComponent(m.place)}`}>Add to Google Calendar</a>}
      {note}
      {admin && !m.cancelled && !m.result && m.innings.length === 0 && step !== "score" && <section className="tools"><a className="btn" href={`#edit-${m.id}`}>Change time, ground or details</a>
        <Sure label="Cancel this match" yes="Yes, cancel and tell everyone" no="Keep the match" run={() => run(backend.cancelMatch(m.id), "Cancelled. Everyone has been told.")} /></section>}
      {isAdmin(s) && st !== "live" && <Sure label="Delete this match" yes="Yes, delete it with its answers and score" no="Keep the match" run={async () => { if (await run(backend.deleteMatch(m.id))) go("matches"); }} />}
    </div></>;
}
const stamp = (iso: string, plus = 0) => new Date(+new Date(iso) + plus).toISOString().replace(/[-:]|\.\d+/g, "");

/* ---------- 1. who's in ---------- */
function WhoIsIn({ q, m, s, backend, act, next }: P & { q?: Question; next: () => void }) {
  const { note, run } = useDo(act);
  const admin = runs(s);
  const [mine, setMine] = useState(q?.notes[s.me.id] ?? ""), [unsure, setUnsure] = useState(false);
  if (!q) return admin ? future(m.startsAt) ? <section className="box"><h3>Ask the team who's in</h3><p>Every player gets an alert and has to answer.</p><label className="tick"><input type="checkbox" id="ask-unsure" checked={unsure} onChange={(e) => setUnsure(e.target.checked)} />Also allow "Not sure yet"</label>{note}
    <button className="main" onClick={() => run(backend.askMatch(m.id, unsure, 60))}>Send the alert</button></section> : <p>The team was not asked for this match. You can still pick the playing XI.</p> : <p>The captain has not asked who is in yet.</p>;
  const a = q.answers!, waiting = s.members.filter((x) => a[x.id] === undefined);
  const people = (list: State["members"]) => <ul className="people">{list.map((x) => <li key={x.id}><Shirt m={x} /><span>{x.name}{q.notes[x.id] && <small>{q.notes[x.id]}</small>}</span></li>)}</ul>;
  return <>
    <Tally q={q} total={s.members.length} side={m.side} />
    {q.open && <Seg cls="answer" label="Your answer" items={q.options.map((o, i) => [i, o])} value={q.mine} pick={(i) => run(backend.answer(q.id, i), "Answer changed.")} />}
    {q.open && q.mine !== null && <form className="inline" onSubmit={(e) => { e.preventDefault(); void run(backend.note(q.id, mine), "Note saved."); }}><label>Your note (optional)<input id="note" maxLength={80} placeholder="Coming 10 minutes late" value={mine} onChange={(e) => setMine(e.target.value)} /></label><button className="btn">Save</button></form>}
    {note}
    {admin && !m.xi && <button className="main" onClick={next}>Next: pick the playing XI</button>}
    {waiting.length > 0 && q.open && <section><h3>Waiting ({waiting.length})</h3>{people(waiting)}
      {admin && <div className="acts"><button className="btn" onClick={() => run(backend.remind(q.id), "Reminder sent.")}>Remind them now</button><a className="btn" target="_blank" rel="noreferrer" href={wa(`${m.title}\nStill waiting for: ${waiting.map((x) => x.name).join(", ")}\nPlease open the ${APP_NAME} app and answer.`)}>Share on WhatsApp</a></div>}</section>}
    {q.options.map((o, i) => { const l = s.members.filter((x) => a[x.id] === i); return l.length > 0 && <section key={i}><h3>{o} ({l.length})</h3>{people(l)}</section>; })}
    {admin && q.open && <section className="tools"><AnswerFor q={q} s={s} send={(x, i) => run(backend.answerFor(q.id, x, i), "Saved.")} /><button className="btn" onClick={() => run(backend.close(q.id))}>Stop taking answers</button></section>}
  </>;
}

/* ---------- 2. playing XI, with guests ---------- */
function Eleven({ q, m, s, backend, act, next }: P & { q?: Question; next: () => void }) {
  const admin = runs(s), { note, run } = useDo(act);
  const [edit, setEdit] = useState(!m.xi);
  const nm = (id: string) => pname(id, m, s), tag = (id: string) => [id === m.cap && "Captain", id === m.keeper && "Keeper", id.startsWith("g:") && "Guest"].filter(Boolean).join(", ");
  if (admin && !m.result && edit) return <PickXi q={q} m={m} s={s} note={note} skip={next} cancel={m.xi ? () => setEdit(false) : undefined} save={async (ids, cap, keeper, tell) => { if (await run(backend.setXi(m.id, ids, cap, keeper, tell), tell ? "Saved. Everyone has been told." : "Saved.")) setEdit(false); }} />;
  if (!m.xi) return <p>The captain has not picked the team yet.</p>;
  return <section className="squad"><h3>Playing XI</h3><ol>{m.xi.map((id, i) => { const x = s.members.find((z) => z.id === id), out = q?.answers && x && q.answers[id] !== undefined && q.answers[id] !== 0;
      return <li key={id}>{x ? <Shirt m={x} /> : <span className="shirt guest" aria-hidden="true">G</span>}<span>{nm(id)}{i === m.side && " (extra)"}<small>{out ? <b>Dropped out</b> : tag(id) || x?.skill}</small></span></li>; })}</ol>
    {note}
    <div className="acts">{admin && !m.result && <><button className="main" onClick={next}>{m.tossUs === null ? "Next: the toss" : "See the toss"}</button><button className="btn" onClick={() => setEdit(true)}>Change the team</button></>}
      <a className="btn" target="_blank" rel="noreferrer" href={wa(`Playing XI: ${m.title}\n${m.startsAt ? when(m.startsAt) : ""}${m.place ? `, ${m.place}` : ""}\n\n${m.xi.map((id, i) => `${i + 1}. ${nm(id)}${id === m.cap ? " (c)" : ""}${id === m.keeper ? " (wk)" : ""}`).join("\n")}`)}>Share on WhatsApp</a></div></section>;
}
function PickXi({ q, m, s, note, save, cancel, skip }: { skip: () => void; q?: Question; m: Match; s: State; note: React.ReactNode; save: (ids: string[], cap: string | null, keeper: string | null, tell: boolean) => void; cancel?: () => void }) {
  const said = (id: string) => q?.answers?.[id], ins = s.members.filter((x) => said(x.id) === 0), rest = s.members.filter((x) => said(x.id) !== 0);
  const [ids, setIds] = useState<string[]>(m.xi?.filter((id) => id.startsWith("g:") || (s.members.some((x) => x.id === id) && !(said(id)! > 0))) ?? ins.slice(0, m.side).map((x) => x.id));
  const [guests, setGuests] = useState<string[]>(ids.filter((i) => i.startsWith("g:"))), [guest, setGuest] = useState(""), [bad, setBad] = useState("");
  const [cap, setCap] = useState(m.cap ?? ""), [keeper, setKeeper] = useState(m.keeper ?? ""), [tell, setTell] = useState(!m.xi);
  const nm = (id: string) => pname(id, m, s), flip = (id: string) => setIds(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  const box = (id: string, extra: string) => { const x = s.members.find((z) => z.id === id); return <label key={id}><input type="checkbox" id={`xi-${id}`} checked={ids.includes(id)} disabled={ids.length >= 15 && !ids.includes(id)} onChange={() => flip(id)} />{x ? <Shirt m={x} /> : <span className="shirt guest" aria-hidden="true">G</span>}<span>{nm(id)}<small>{extra}</small></span></label>; };
  const addGuest = () => { const n = guest.trim().replace(/\s+/g, " "), id = "g:" + n; if (n.length < 2) return setBad("Enter the guest's name."); if (guests.includes(id) || s.members.some((x) => x.name.toLowerCase() === n.toLowerCase())) return setBad("That name is already here."); setBad(""); setGuests([...guests, id]); setIds([...ids, id]); setGuest(""); };
  const why = (id: string) => (!q ? "" : said(id) === undefined ? "Has not answered" : `Said ${q.options[said(id)!]}${q.notes[id] ? `: ${q.notes[id]}` : ""}`);
  return <section className="box"><h3>Pick the playing XI</h3>
    {!!m.xi?.some((id) => said(id)! > 0) && <p role="alert">{m.xi.filter((id) => said(id)! > 0).map(nm).join(", ")} dropped out and is no longer picked.</p>}
    <p><b className="n">{ids.length}</b> of {m.side} picked{ids.length > m.side && `, ${ids.length - m.side} extra`}</p>
    {ins.length > 0 && <><p className="lab">Said In</p><div className="checks">{ins.map((x) => box(x.id, [x.skill, x.runs > 0 && plural(x.runs, "run"), x.wickets > 0 && plural(x.wickets, "wicket")].filter(Boolean).join(", ")))}</div></>}
    {rest.length > 0 && <details open={!ins.length}><summary>{q ? "Not In or not answered" : "All players"} ({rest.length})</summary><div className="checks">{rest.map((x) => box(x.id, why(x.id)))}</div></details>}
    {guests.length > 0 && <><p className="lab">Guests</p><div className="checks">{guests.map((g) => box(g, "For this match only"))}</div></>}
    <form className="inline" onSubmit={(e) => { e.preventDefault(); addGuest(); }}><label>Add a guest player<input id="guest" maxLength={30} placeholder="Someone without the app" value={guest} onChange={(e) => setGuest(e.target.value)} /></label><button className="btn">Add</button></form>
    {bad && <p role="alert">{bad}</p>}
    <div className="two"><label>Captain<select id="xi-cap" value={ids.includes(cap) ? cap : ""} onChange={(e) => setCap(e.target.value)}><option value="">Not set</option>{ids.map((id) => <option key={id} value={id}>{nm(id)}</option>)}</select></label>
      <label>Keeper<select id="xi-wk" value={ids.includes(keeper) ? keeper : ""} onChange={(e) => setKeeper(e.target.value)}><option value="">Not set</option>{ids.map((id) => <option key={id} value={id}>{nm(id)}</option>)}</select></label></div>
    <label className="tick"><input type="checkbox" id="xi-tell" checked={tell} onChange={(e) => setTell(e.target.checked)} />Send the team to everyone</label>
    {note}
    <div className="acts"><button className="main" disabled={!ids.length} onClick={() => save(ids, ids.includes(cap) ? cap : null, ids.includes(keeper) ? keeper : null, tell)}>Save the team</button>{cancel ? <button className="btn" onClick={cancel}>Back</button> : <button className="btn" onClick={skip}>Skip to the toss</button>}</div></section>;
}

/* ---------- 3. toss ---------- */
function Toss({ m, s, backend, act, next }: P & { next: () => void }) {
  const can = scores(s, m) && !m.result && m.innings.length === 0;
  const { note, run } = useDo(act);
  const [us, setUs] = useState<string | null>(m.tossUs === null ? null : m.tossUs ? "us" : "them"), [bat, setBat] = useState<string | null>(m.tossBat === null ? null : m.tossBat ? "bat" : "bowl"), [coin, setCoin] = useState("");
  const said = m.tossUs !== null && <p className="lead"><b>{m.tossUs ? s.team.name : m.opponent} won the toss and chose to {m.tossBat ? "bat" : "bowl"}.</b></p>;
  if (!can) return said || <p>The toss has not been done yet.</p>;
  return <section className="box"><h3>The toss</h3>
    <div className="coin"><button type="button" className={coin} onClick={() => { setCoin(""); setTimeout(() => setCoin(crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? "heads" : "tails"), 30); }}>{coin ? coin[0].toUpperCase() + coin.slice(1) : "Flip"}</button><p>{coin ? "Tap to flip again." : "No coin? Tap to flip one."}</p></div>
    <p className="lab">Who won it?</p><Seg label="Who won the toss" items={[["us", s.team.name], ["them", m.opponent]]} value={us} pick={setUs} />
    <p className="lab">They chose to</p><Seg label="They chose to" items={[["bat", "Bat"], ["bowl", "Bowl"]]} value={bat} pick={setBat} />
    {!m.xi && <p><small>No playing XI yet. That's fine if you only enter totals. To score ball by ball, pick the team first.</small></p>}
    {note}
    <button className="main" disabled={!us || !bat} onClick={async () => { if (await run(backend.setToss(m.id, us === "us", bat === "bat"))) next(); }}>Next: the score</button></section>;
}

/* ---------- 5. result ---------- */
function ResultStep({ m, s, backend, act }: P) {
  const { balls } = useBalls(m.id, backend, false);
  const { note, run } = useDo(act);
  const can = scores(s, m);
  if (!balls) return <p>Loading…</p>;
  const any = balls.length > 0 || !!m.totals[1], x = m.tossUs !== null && any ? innings(m, balls) : null;
  const mine = x && !m.totals[1] && !m.totals[2] ? (usFirst(m) ? [x.a.batters, x.b.bowlers] as const : [x.b.batters, x.a.bowlers] as const) : null;
  const best = mine && [...mine[0]].sort((p: Batter, q: Batter) => q.runs - p.runs)[0], bowl = mine && [...mine[1]].sort((p, q) => q.wkts - p.wkts || p.runs - q.runs)[0];
  const nm = (id: string | null) => pname(id, m, s);
  const lines = x && (usFirst(m) ? [[s.team.name, x.a], [m.opponent, x.b]] as const : [[m.opponent, x.a], [s.team.name, x.b]] as const);
  return <>
    {m.result && <section className={`final ${m.result}`}><h3>{{ won: "We won", lost: "We lost", tied: "It's a tie", off: "No result" }[m.result]}</h3>{m.score && <p>{m.score}</p>}<ScoreLine m={m} s={s} />
      {m.potm && <p>Player of the match: <b>{nm(m.potm)}</b></p>}
      <a className="btn" target="_blank" rel="noreferrer" href={wa(`${s.team.name}: ${m.title}\n${{ won: "Won", lost: "Lost", tied: "Tied", off: "No result" }[m.result]}${m.score ? `. ${m.score}` : ""}${lines ? "\n" + lines.map(([n, i]) => `${n} ${i.runs}/${i.wkts} (${overs(i.balls)})`).join("\n") : ""}${m.potm ? `\nPlayer of the match: ${nm(m.potm)}` : ""}`)}>Share on WhatsApp</a></section>}
    {best && best.runs > 0 && <p>Top batter: <b>{nm(best.id)}</b>, {best.runs} from {best.balls} balls{bowl && bowl.wkts > 0 && <>. Top bowler: <b>{nm(bowl.id)}</b>, {bowl.wkts} for {bowl.runs}</>}</p>}
    {can ? !future(m.startsAt) || any ? <ResultForm key={m.result ?? "new"} m={m} s={s} auto={x?.end ?? null} note={note} save={(r, t, b, tell) => run(backend.finish(m.id, r, t, b, tell), tell ? "Saved. Everyone has been told." : "Result saved.")} reopen={m.result && any ? () => run(backend.finish(m.id, null, "", null, false), "Scoring is open again.") : undefined} />
      : <p>You can add the result once the match has started.</p> : !m.result && <p>The result shows here after the match.</p>}
  </>;
}
function ResultForm({ m, s, auto, save, reopen, note }: { m: Match; s: State; auto: { result: Result; text: string } | null; save: (r: Result, text: string, best: string | null, tell: boolean) => void; reopen?: () => void; note: React.ReactNode }) {
  const [r, setR] = useState<Result | null>(m.result ?? auto?.result ?? null), [text, setText] = useState(m.score || auto?.text || ""), [best, setBest] = useState(m.potm ?? ""), [tell, setTell] = useState(!m.result);
  const form = <form onSubmit={(e) => { e.preventDefault(); if (r) save(r, text, best || null, tell); }}>
    <Seg label="Result" items={[["won", "Won"], ["lost", "Lost"], ["tied", "Tied"], ["off", "No result"]]} value={r} pick={setR} />
    <label>Score (optional)<input id="score" maxLength={80} placeholder="142/6, beat 138 all out" value={text} onChange={(e) => setText(e.target.value)} /></label>
    {m.xi && <label>Player of the match (optional)<select id="potm" value={best} onChange={(e) => setBest(e.target.value)}><option value="">Not set</option>{m.xi.map((id) => <option key={id} value={id}>{pname(id, m, s)}</option>)}</select></label>}
    <label className="tick"><input type="checkbox" id="res-tell" checked={tell} onChange={(e) => setTell(e.target.checked)} />Tell the whole team</label>
    <button className="main" disabled={!r}>{tell ? "Announce the result" : "Save the result"}</button>{note}</form>;
  return m.result ? <details><summary>Change the result</summary>{form}{reopen && <button className="btn" onClick={reopen}>Open scoring again</button>}</details>
    : <section className="box"><h3>{!auto ? "How did it go?" : auto.result === "tied" ? "It's a tie" : `${auto.result === "won" ? s.team.name : m.opponent} won`}</h3>{!auto && <p>Just pick the result if you did not keep the score here.</p>}{form}</section>;
}
