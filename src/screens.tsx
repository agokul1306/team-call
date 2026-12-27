import { useState } from "react";
import { APK_URL, APP_NAME } from "./config";
import { getLook, setLook, type Look } from "./look";
import { isAndroidApp, isDemo, ring, stopRing, testAlert } from "./phone";
import type { Backend, Color, Member, Question, Skill, State } from "./types";
import { byStart, COLORS, current, I, MatchRow, Seg, Shirt, Sure, Ticket, useDo, wa, type Act } from "./ui";

type P = { s: State; backend: Backend; act: Act };

export function Matches({ s }: { s: State }) {
  const next = s.matches.filter(current).sort(byStart), past = s.matches.filter((m) => !current(m)), { won, lost, tied } = s.record;
  return <><header className="top"><h1>Matches</h1></header><div className="page">
    <dl className="board"><div><dt>Won</dt><dd>{won}</dd></div><div><dt>Lost</dt><dd>{lost}</dd></div><div><dt>Tied</dt><dd>{tied}</dd></div></dl>
    {s.me.role === "admin" && <a className="main" href="#new"><I n="plus" />Create a match</a>}
    {s.series.length > 0 && <section><h3>Series and tournaments</h3><div className="rows">{s.series.map((x) => { const l = s.matches.filter((m) => m.seriesId === x.id); return <a key={x.id} className="row" href={`#series-${x.id}`}><span className="chip other"><I n="list" /></span><span><b>{x.name}</b><small>{l.filter((m) => m.result === "won").length} won, {l.filter((m) => m.result === "lost").length} lost, {l.filter((m) => !m.result && !m.cancelled).length} to play</small></span><I n="next" /></a>; })}</div></section>}
    <section><h3>Coming up</h3>{next.length ? next.map((m) => <Ticket key={m.id} m={m} s={s} />) : <p>No match planned yet.</p>}</section>
    {past.length > 0 && <section><h3>Played</h3><div className="rows">{past.map((m) => <MatchRow key={m.id} m={m} />)}</div></section>}
  </div></>;
}

export function AnswerFor({ q, s, send }: { q: Question; s: State; send: (member: string, pick: number) => void }) {
  const [who, setWho] = useState("");
  return <details><summary>Answer for a player</summary><p>Use this when someone phones you instead.</p>
    <select id="for-who" aria-label="Player" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose a player</option>{s.members.map((m) => <option key={m.id} value={m.id}>{m.name}{q.answers?.[m.id] !== undefined ? ` (${q.options[q.answers[m.id]]})` : ""}</option>)}</select>
    <div className="acts">{q.options.map((o, i) => <button key={i} className="btn" disabled={!who} onClick={() => { send(who, i); setWho(""); }}>{o}</button>)}</div></details>;
}

export function Team({ s, backend, act }: P) {
  const { note, run } = useDo(act);
  const admin = s.me.role === "admin";
  const link = !isDemo && APK_URL ? `\nAndroid: ${APK_URL}\niPhone (open in Safari): ${APK_URL.replace(/^https:\/\/github\.com\/([^/]+)\/([^/]+).*/, "https://$1.github.io/$2/")}` : "";
  const line = (m: Member) => <><Shirt m={m} /><span>{m.name}{m.id === s.me.id && " (you)"}<small>{[m.role === "admin" && "Captain", m.skill, m.runs > 0 && `${m.runs} runs`, m.wickets > 0 && `${m.wickets} wickets`].filter(Boolean).join(", ")}</small></span>
    {m.matches > 0 && <span className="avail">{m.in}/{m.matches}<i style={{ width: `${(m.in / m.matches) * 100}%` }} /></span>}</>;
  return <><header className="top"><h1>{s.team.name}</h1></header><div className="page">
    <section className="code"><p>Team code</p><strong>{s.team.code}</strong>
      <div className="acts"><a className="btn" target="_blank" rel="noreferrer" href={wa(`Join the ${s.team.name} app.${link}\nTeam code: ${s.team.code}`)}>Invite on WhatsApp</a>
        {admin && <button className="btn" onClick={() => run(backend.newCode(), "New code made. The old one no longer works.")}>Change code</button>}</div></section>
    {note}
    <section><h3>{s.members.length} {s.members.length === 1 ? "player" : "players"}</h3>{s.members.some((m) => m.matches > 0) && <p><small>The bar shows how many matches each player said In to.</small></p>}
      {admin && s.members.length > 1 && <p><small>Tap a player to make them captain or remove them.</small></p>}
      <ul className="roster">{s.members.map((m) => <li key={m.id}>{admin && m.id !== s.me.id
        ? <details><summary>{line(m)}</summary><div className="acts"><button className="btn" onClick={() => run(backend.setRole(m.id, m.role === "admin" ? "player" : "admin"))}>{m.role === "admin" ? "Make player" : "Make captain"}</button><Sure label="Remove" yes={`Remove ${m.name}`} no="Keep" run={() => run(backend.remove(m.id))} /></div></details>
        : <div className="line">{line(m)}</div>}</li>)}</ul></section>
    {admin && <section><h3>Team colour</h3><div className="colors" role="group" aria-label="Team colour">{(Object.keys(COLORS) as Color[]).map((c) => <button key={c} aria-label={c} aria-pressed={s.team.color === c} style={{ background: COLORS[c] }} onClick={() => run(backend.setColor(c))} />)}</div><p><small>Changes the app for the whole team.</small></p></section>}
  </div></>;
}

export function Me({ s, backend, act }: P) {
  const { note, run } = useDo(act);
  const me = s.members.find((m) => m.id === s.me.id)!;
  const [name, setName] = useState(me.name), [shirt, setShirt] = useState(me.shirt === null ? "" : String(me.shirt)), [skill, setSkill] = useState<Skill>(me.skill), [look, setL] = useState<Look>(getLook);
  const [playing, setPlaying] = useState(false);
  return <><header className="top"><h1>{me.name}</h1></header><div className="page">
    {me.matches + me.runs + me.wickets > 0 && <dl className="board"><div><dt>Played</dt><dd>{me.picked}</dd></div><div><dt>Runs</dt><dd>{me.runs}</dd></div><div><dt>Wickets</dt><dd>{me.wickets}</dd></div></dl>}
    <form onSubmit={(e) => { e.preventDefault(); void run(backend.saveMe(name, shirt === "" ? null : Number(shirt), skill), "Saved."); }}>
      <label>Your name<input id="me-name" required minLength={2} maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Shirt number (optional)<input id="me-shirt" inputMode="numeric" pattern="[0-9]{0,3}" maxLength={3} value={shirt} onChange={(e) => setShirt(e.target.value.replace(/\D/g, ""))} /></label>
      <div><p className="lab">You play as</p><Seg cls="wrap" label="You play as" items={(["Batter", "Bowler", "All-rounder", "Keeper"] as Skill[]).map((k) => [k, k])} value={skill} pick={(k) => setSkill(k === skill ? "" : k)} /></div>
      <button className="main">Save</button></form>
    {note}
    <section><h3>Appearance</h3><Seg label="Appearance" items={[["auto", "Same as phone"], ["light", "Light"], ["dark", "Dark"]]} value={look} pick={(l) => { setL(l); setLook(l); }} /></section>
    {!isDemo && <section><h3>Alert sound</h3><button className="btn" onClick={() => { if (isAndroidApp) void testAlert(); else if (playing) stopRing(); else ring(); setPlaying(!playing); }}>{playing && !isAndroidApp ? "Stop the horn" : "Test the horn"}</button></section>}
    <Sure label="Leave the team" yes="Yes, leave the team" no="Stay" run={() => run(backend.leave())} />
    <p><small>{APP_NAME}, version 3</small></p>
  </div></>;
}
