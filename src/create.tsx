import { useState, type FormEvent, type ReactNode } from "react";
import type { Backend, Draft, Format, Kind, Match, MatchSpec, NewMatch, State } from "./types";
import { byStart, future, go, Head, I, KINDS, MatchRow, msg, runs, Seg, Ticket, current, when } from "./ui";

/** The last match, to play the same again. */
const before = (s: State) => { const l = s.matches.filter((m) => !m.cancelled && m.startsAt).sort((a, b) => -byStart(a, b)); return l.find((m) => m.result || !future(m.startsAt)) ?? l[0]; };
export function Plus({ s }: { s: State }) {
  const m = before(s);
  return <><Head>What do you want to do?</Head><div className="page choices">
    <a href="#new"><I n="bat" /><span><b>Create a match</b><small>Single match, best of 3 or 5, or a tournament</small></span></a>
    {m && <a href="#new-again"><I n="list" /><span><b>Play {m.opponent} again</b><small>Same {m.overs} overs{m.place && `, ${m.place}`}. Just pick the time.</small></span></a>}
    <a href="#alert"><I n="horn" /><span><b>Send an alert</b><small>Collection, update or question that is not about a match</small></span></a></div></>;
}

const TYPES: [Format, string, string][] = [["single", "Single match", "One match, on its own"], ["bo3", "Best of 3", "Creates 3 matches against one team"], ["bo5", "Best of 5", "Creates 5 matches against one team"], ["tournament", "Tournament", "Different teams. Add each match as you go"]];
const COUNT: Record<Format, number> = { single: 1, bo3: 3, bo5: 5, tournament: 1 };
const local = (d: Date) => new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
const GAPS = { games: "Same day", day: "Every day", week: "Every week" } as const;
const last = () => { try { return JSON.parse(localStorage.getItem("tc-last") || "{}") as Partial<NewMatch>; } catch { return {}; } };

/** The next Saturday and Sunday, at the hour the team usually plays. */
const weekend = (m?: Match) => [6, 0].map((day) => {
  const d = new Date(), at = m?.startsAt ? new Date(m.startsAt) : null;
  d.setHours(at?.getHours() ?? 7, at?.getMinutes() ?? 0, 0, 0); d.setDate(d.getDate() + ((day - d.getDay() + 7) % 7));
  if (+d < Date.now() + 36e5) d.setDate(d.getDate() + 7);
  return d;
}).sort((a, b) => +a - +b);
const Quick = ({ list, pick }: { list: string[]; pick: (x: string) => void }) => list.length ? <div className="quick">{list.map((x) => <button type="button" key={x} onClick={() => pick(x)}>{x}</button>)}</div> : null;

/** Four short steps: type, rules and ground, times, ask the team. "again" starts at the third. */
export function NewMatchPage({ s, backend, cup, again, made }: { s: State; backend: Backend; cup?: string; again?: boolean; made: (id: string) => Promise<void> }) {
  const prev = before(s), same = again ? prev : undefined, was = same ?? last(), recent = (k: "opponent" | "place") => [...new Set([...s.matches].sort((a, b) => -byStart(a, b)).map((m) => m[k]).filter(Boolean))].slice(0, 4);
  const series = s.series.find((x) => x.id === cup);
  const [n, setN] = useState(same ? 3 : 1), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [f, set] = useState<NewMatch>({ format: series ? "tournament" : "single", name: "", opponent: same?.opponent ?? "", overs: was.overs ?? 20, side: was.side ?? 11, place: was.place || s.team.ground, detail: "", round: "", starts: [""], ask: true, unsure: false, remind: 60, series: cup ?? null });
  const up = (p: Partial<NewMatch>) => set((o) => ({ ...o, ...p }));
  const [gap, setGap] = useState<keyof typeof GAPS>("games");
  const count = COUNT[f.format], many = count > 1;
  const fill = (first: string, g: keyof typeof GAPS, k = count) => {
    if (!first) return up({ starts: Array(k).fill("") });
    // same day: the length of two innings at about 4 minutes an over, plus a break, rounded to 15 minutes
    const step = g === "week" ? 7 * 1440 : g === "day" ? 1440 : Math.ceil((f.overs * 8 + 30) / 15) * 15;
    up({ starts: Array.from({ length: k }, (_, i) => local(new Date(+new Date(first) + i * step * 6e4))) });
  };
  const next = async (e: FormEvent) => {
    e.preventDefault(); setError("");
    if (n < 4) { if (n === 2 && f.starts.length !== count) fill(f.starts[0], gap); setN(n + 1); return scrollTo(0, 0); }
    setBusy(true);
    try {
      const id = await backend.createMatch({ ...f, starts: f.starts.map((x) => new Date(x).toISOString()) });
      try { localStorage.setItem("tc-last", JSON.stringify({ overs: f.overs, side: f.side, place: f.place })); } catch { /* private mode */ }
      await made(id);
    } catch (x) { setError(msg(x)); setBusy(false); }
  };
  const now = local(new Date());
  const steps: [string, ReactNode][] = [
    ["What are you playing?", <>
      {!series && <div className="types" role="group" aria-label="Match type">{TYPES.map(([k, t, d]) => <button type="button" key={k} aria-pressed={f.format === k} onClick={() => up({ format: k })}><b>{t}</b><small>{d}</small></button>)}</div>}
      {f.format === "tournament" && !series && <label>Tournament name<input id="new-name" required minLength={2} maxLength={60} placeholder="Pongal Cup" value={f.name} onChange={(e) => up({ name: e.target.value })} /></label>}
      <label>{f.format === "tournament" && !series ? "First opponent" : "Opponent"}<input id="new-opp" required maxLength={60} placeholder="Royals CC" value={f.opponent} onChange={(e) => up({ opponent: e.target.value })} /></label>
      {!f.opponent && <Quick list={recent("opponent")} pick={(x) => up({ opponent: x })} />}
      {f.format === "tournament" && <div><p className="lab">Round</p><Seg cls="wrap" label="Round" items={["League", "Quarter-final", "Semi-final", "Final"].map((r) => [r, r])} value={f.round} pick={(r) => up({ round: r === f.round ? "" : r })} /></div>}</>],
    ["Overs and ground", <>
      <div><p className="lab">Overs</p><Seg label="Overs" items={[6, 8, 10, 12, 15, 20].map((o) => [o, o])} value={f.overs} pick={(o) => up({ overs: o })} /></div>
      <div className="two"><label>Other overs<input id="new-overs" type="number" inputMode="numeric" min={1} max={90} required value={f.overs || ""} onChange={(e) => up({ overs: +e.target.value })} /></label>
        <label>Players a side<input id="new-side" type="number" inputMode="numeric" min={2} max={15} required value={f.side || ""} onChange={(e) => up({ side: +e.target.value })} /></label></div>
      <label>Ground (optional)<input id="new-place" maxLength={80} value={f.place} onChange={(e) => up({ place: e.target.value })} /></label>
      <Quick list={recent("place").filter((x) => x !== f.place)} pick={(x) => up({ place: x })} />
      <label>Details (optional)<textarea id="new-detail" rows={2} maxLength={400} placeholder="Reach by 6:30 am. White kit." value={f.detail} onChange={(e) => up({ detail: e.target.value })} /></label></>],
    [many ? `When are the ${count} matches?` : same ? `When do you play ${f.opponent}?` : "When is it?", <>
      <div className="quick">{weekend(prev).map((d) => <button type="button" key={+d} aria-pressed={f.starts[0] === local(d)} onClick={() => fill(local(d), gap)}>{when(d.toISOString())}</button>)}</div>
      <label>{many ? "Match 1 starts" : "Match starts"}<input id="new-start-1" type="datetime-local" required min={now} value={f.starts[0]} onChange={(e) => fill(e.target.value, gap)} /></label>
      {many && <div><p className="lab">The others</p><Seg label="The others" items={(Object.keys(GAPS) as (keyof typeof GAPS)[]).map((g) => [g, GAPS[g]])} value={gap} pick={(g) => { setGap(g); fill(f.starts[0], g); }} /></div>}
      {many && f.starts.slice(1).map((t, i) => <label key={i}>Match {i + 2} starts<input id={`new-start-${i + 2}`} type="datetime-local" required min={now} value={t} onChange={(e) => up({ starts: f.starts.map((x, k) => (k === i + 1 ? e.target.value : x)) })} /></label>)}</>],
    ["Tell the team", <>
      <div className="box sum"><h3>{f.format === "tournament" ? `${f.round || "Match"} vs ${f.opponent}` : `${TYPES.find((t) => t[0] === f.format)![1]} vs ${f.opponent}`}</h3><p>{f.overs} overs, {f.side} a side{f.place && `, ${f.place}`}</p><ul>{f.starts.map((t, i) => <li key={i}>{many && `Match ${i + 1}: `}{t && when(new Date(t).toISOString())}</li>)}</ul></div>
      <label className="tick"><input type="checkbox" id="new-ask" checked={f.ask} onChange={(e) => up({ ask: e.target.checked })} />Ask everyone "In or Out?" now</label>
      {f.ask ? <><label className="tick"><input type="checkbox" id="new-unsure" checked={f.unsure} onChange={(e) => up({ unsure: e.target.checked })} />Also allow "Not sure yet"</label>
        <label>Remind until they answer<select id="new-remind" value={f.remind} onChange={(e) => up({ remind: +e.target.value })}><option value={30}>Every 30 minutes</option><option value={60}>Every hour</option><option value={180}>Every 3 hours</option><option value={0}>No reminders</option></select></label>
        {many && <p><small>Players answer for each match separately.</small></p>}</> : <p><small>You can ask later from the match page.</small></p>}</>],
  ];
  return <><header className="top"><button className="up" aria-label="Back" onClick={() => (n > 1 ? setN(n - 1) : go(series ? `series-${series.id}` : "plus"))}><I n="back" /></button><h1>{series ? series.name : "New match"}</h1><span>{n} of 4</span></header>
    <div className="progress" aria-hidden="true"><i style={{ width: `${n * 25}%` }} /></div>
    <form className="page" onSubmit={next}><h2>{steps[n - 1][0]}</h2>{steps[n - 1][1]}
      {error && <p role="alert">{error}</p>}
      <button className="main" disabled={busy}>{n < 4 ? "Next" : busy ? "Creating…" : many ? `Create ${count} matches` : "Create the match"}</button></form></>;
}

export function EditMatch({ m, send }: { m: Match; send: (x: MatchSpec, again: boolean) => Promise<void> }) {
  const [f, set] = useState<MatchSpec>({ opponent: m.opponent, overs: m.overs, side: m.side, place: m.place, detail: m.detail, starts: m.startsAt ? local(new Date(m.startsAt)) : "", round: m.round }), [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), up = (p: Partial<MatchSpec>) => set({ ...f, ...p });
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setError(""); try { await send({ ...f, starts: new Date(f.starts).toISOString() }, again); } catch (x) { setError(msg(x)); setBusy(false); } };
  return <><Head back={"match-" + m.id}>Change the match</Head><form className="page" onSubmit={submit}>
    <label>Opponent<input id="edit-title" required maxLength={60} value={f.opponent} onChange={(e) => up({ opponent: e.target.value })} /></label>
    <label>Match starts<input id="edit-starts" type="datetime-local" required value={f.starts} onChange={(e) => up({ starts: e.target.value })} /></label>
    <div className="two"><label>Overs<input id="edit-overs" type="number" min={1} max={90} required value={f.overs || ""} onChange={(e) => up({ overs: +e.target.value })} /></label><label>Players a side<input id="edit-side" type="number" min={2} max={15} required value={f.side || ""} onChange={(e) => up({ side: +e.target.value })} /></label></div>
    <label>Ground (optional)<input id="edit-place" maxLength={80} value={f.place} onChange={(e) => up({ place: e.target.value })} /></label>
    <label>Details (optional)<textarea id="edit-detail" rows={3} maxLength={400} value={f.detail} onChange={(e) => up({ detail: e.target.value })} /></label>
    <label className="tick"><input type="checkbox" id="edit-again" checked={again} onChange={(e) => setAgain(e.target.checked)} />Ask everyone again</label>
    <p><small>{again ? "Clears every answer and the playing XI, then asks the whole team again." : "Answers stay. Everyone gets an update if the time, ground, opponent or overs change."}</small></p>
    {error && <p role="alert">{error}</p>}
    <button className="main" disabled={busy}>{busy ? "Saving…" : "Save"}</button></form></>;
}

export function SeriesPage({ id, s }: { id: string; s: State }) {
  const x = s.series.find((z) => z.id === id), list = s.matches.filter((m) => m.seriesId === id).sort((a, b) => a.no - b.no);
  if (!x) return <><Head back="matches">Series</Head><div className="page"><p>This series was removed.</p></div></>;
  const won = list.filter((m) => m.result === "won").length, lost = list.filter((m) => m.result === "lost").length, to = x.kind === "bo3" ? 2 : x.kind === "bo5" ? 3 : 99;
  const left = list.filter((m) => !m.result && !m.cancelled).length, opp = list[0]?.opponent;
  const line = x.kind === "tournament" ? `${won} won, ${lost} lost` : won >= to ? `We won the series ${won}-${lost}` : lost >= to ? `${opp} won the series ${lost}-${won}` : won === lost ? (won ? `Level at ${won}-${lost}` : `First to win ${to}`) : won > lost ? `We lead ${won}-${lost}` : `${opp} lead ${lost}-${won}`;
  return <><Head back="matches">{x.name}</Head><div className="page"><p className="lead"><b>{line}</b></p>
    {(won >= to || lost >= to) && left > 0 && <p>The series is decided. You can still play the remaining {left === 1 ? "match" : `${left} matches`}, or open and cancel {left === 1 ? "it" : "them"}.</p>}
    {list.filter(current).sort(byStart).map((m) => <Ticket key={m.id} m={m} s={s} />)}
    {list.some((m) => !current(m)) && <div className="rows">{list.filter((m) => !current(m)).map((m) => <MatchRow key={m.id} m={m} />)}</div>}
    {x.kind === "tournament" && runs(s) && <a className="main" href={`#add-${x.id}`}>Add the next match</a>}</div></>;
}

/* ---------- alerts: about one match, or for the whole team ---------- */
const quick = (m: Match): [string, Partial<Draft> & { kind: Kind }][] => {
  const early = m.startsAt ? new Date(+new Date(m.startsAt) - 30 * 6e4).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "";
  return [["Reach by", { kind: "update", title: `Reach the ground by ${early}` }], ["What to bring", { kind: "update", title: "Bring white kit and your own water" }], ["Running late", { kind: "update", title: "The match will start late" }],
    ["Who needs a lift?", { kind: "other", title: "Do you need a lift to the ground?", options: ["I need a lift", "I can drive", "I'm fine"] }], ["Match fee", { kind: "money", title: "Match fee: ₹100 each" }], ["Something else", { kind: "other", title: "", options: ["Yes", "No"] }]];
};
export function AlertPage({ m, send }: { m?: Match; send: (d: Draft) => Promise<void> }) {
  const [kind, setKind] = useState<Kind>("update"), [title, setTitle] = useState(""), [detail, setDetail] = useState(""), [own, setOwn] = useState(["Yes", "No"]), [by, setBy] = useState(""), [remind, setRemind] = useState(60);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try { await send({ kind, title: title.trim(), detail: detail.trim(), remind, matchId: m?.id ?? null, closesAt: by ? new Date(by).toISOString() : null, options: kind === "other" ? own.map((o) => o.trim()).filter(Boolean) : KINDS[kind].options }); }
    catch (x) { setError(msg(x)); setBusy(false); }
  };
  return <><Head back={m ? `match-${m.id}` : "plus"}>Send an alert</Head><form className="page" onSubmit={submit}>
    {m && <><p>About <b>{m.title}</b></p><div className="quick">{quick(m).map(([l, d]) => <button type="button" key={l} onClick={() => { setKind(d.kind); setTitle(d.title!); if (d.options) setOwn(d.options); document.getElementById("ask-title")?.focus(); }}>{l}</button>)}</div></>}
    <Seg cls="kinds" label="Type" items={(["update", "money", "other"] as Kind[]).map((k) => [k, <><I n={KINDS[k].icon} />{k === "other" ? "Question" : KINDS[k].label}</>])} value={kind} pick={setKind} />
    <label>{kind === "update" ? "Update" : "Question"}<input id="ask-title" required minLength={2} maxLength={90} value={title} placeholder={KINDS[kind].hint} onChange={(e) => setTitle(e.target.value)} /></label>
    <label>Details (optional)<textarea id="ask-detail" rows={3} maxLength={400} value={detail} onChange={(e) => setDetail(e.target.value)} /></label>
    {kind === "other" ? <fieldset><legend>Answers they can pick</legend>{own.map((o, i) => <input key={i} id={`ask-o${i}`} aria-label={`Answer ${i + 1}`} required={i < 2} maxLength={30} value={o} onChange={(e) => setOwn(own.map((x, j) => (j === i ? e.target.value : x)))} />)}
      {own.length < 4 && <button type="button" className="link" onClick={() => setOwn([...own, ""])}>Add an answer</button>}</fieldset> : <p>They tap: <b>{KINDS[kind].options.join(" or ")}</b></p>}
    <p><small>{kind === "update" ? "Soft sound. For something urgent, send a question: it rings the horn." : "Rings the loud horn."}</small></p>
    {kind !== "update" && <label>Answer by (optional)<input id="ask-by" type="datetime-local" value={by} onChange={(e) => setBy(e.target.value)} /></label>}
    <label>Remind until they answer<select id="ask-remind" value={remind} onChange={(e) => setRemind(+e.target.value)}><option value={30}>Every 30 minutes</option><option value={60}>Every hour</option><option value={180}>Every 3 hours</option><option value={0}>No reminders</option></select></label>
    {error && <p role="alert">{error}</p>}
    <button className="main" disabled={busy}>{busy ? "Sending…" : "Send to everyone"}</button></form></>;
}
