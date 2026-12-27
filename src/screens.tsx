import { useState } from "react";
import { APK_URL, APP_NAME } from "./config";
import { getLook, setLook, type Look } from "./look";
import { isAndroidApp, isDemo, isIphone, ring, stopRing, testAlert } from "./phone";
import type { Backend, Boss, Color, Member, Question, Role, Skill, State } from "./types";
import { byStart, COLORS, Crest, current, go, Head, I, isAdmin, isCap, MatchRow, msg, plural, ROLE, roleOf, runs, Seg, Shirt, Sure, Ticket, useDo, wa, type Act } from "./ui";

type P = { s: State; backend: Backend; act: Act };

export function Matches({ s }: { s: State }) {
  const next = s.matches.filter(current).sort(byStart), past = s.matches.filter((m) => !current(m)), { won, lost, tied } = s.record;
  return <><header className="top"><h1>Matches</h1></header><div className="page">
    <dl className="board"><div><dt>Won</dt><dd>{won}</dd></div><div><dt>Lost</dt><dd>{lost}</dd></div><div><dt>Tied</dt><dd>{tied}</dd></div></dl>
    {runs(s) && <a className="main" href="#new"><I n="plus" />Create a match</a>}
    {s.series.length > 0 && <section><h3>Series and tournaments</h3><div className="rows">{s.series.map((x) => { const l = s.matches.filter((m) => m.seriesId === x.id); return <a key={x.id} className="row" href={`#series-${x.id}`}><span className="chip other"><I n="list" /></span><span><b>{x.name}</b><small>{l.filter((m) => m.result === "won").length} won, {l.filter((m) => m.result === "lost").length} lost, {l.filter((m) => !m.result && !m.cancelled).length} to play</small></span><I n="next" /></a>; })}</div></section>}
    <section><h3>Coming up</h3>{next.length ? next.map((m) => <Ticket key={m.id} m={m} s={s} />) : <p>No match planned yet.</p>}</section>
    <Leaders s={s} />
    {past.length > 0 && <section><h3>Played</h3><div className="rows">{past.map((m) => <MatchRow key={m.id} m={m} />)}</div></section>}
  </div></>;
}

function Leaders({ s }: { s: State }) {
  const top = (k: "runs" | "wickets") => s.members.filter((m) => m[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 3), bat = top("runs"), bowl = top("wickets");
  if (!bat.length && !bowl.length) return null;
  const col = (title: string, list: Member[], k: "runs" | "wickets") => <div><h3>{title}</h3><ol>{list.map((m) => <li key={m.id}><span>{m.name}</span><b>{m[k]}</b></li>)}</ol></div>;
  return <section className="leaders">{bat.length > 0 && col("Most runs", bat, "runs")}{bowl.length > 0 && col("Most wickets", bowl, "wickets")}</section>;
}

/** A one-time code to move to another phone. For yourself, or by the admin for a player who lost theirs. */
function MoveCode({ backend, m }: { backend: Backend; m?: Member }) {
  const [code, setCode] = useState(""), [error, setError] = useState("");
  const get = async () => { setError(""); try { setCode(await backend.moveCode(m?.id)); } catch (e) { setError(msg(e)); } };
  return code ? <div className="move"><strong>{code.slice(0, 4)}-{code.slice(4)}</strong><p><small>{m ? `Give this to ${m.name}. It works once, for a day.` : "It works once, for 30 minutes. Don't share it."} On the new phone: open the app, then tap "I changed my phone".{!m && " This phone then leaves the team."}</small></p></div>
    : <><button className="btn" onClick={get}>{m ? "Code for a new phone" : "Get a code"}</button>{error && <p role="alert">{error}</p>}</>;
}

export function AnswerFor({ q, s, send }: { q: Question; s: State; send: (member: string, pick: number) => void }) {
  const [who, setWho] = useState("");
  return <details><summary>Answer for a player</summary><p>Use this when someone phones you instead.</p>
    <select id="for-who" aria-label="Player" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose a player</option>{s.members.map((m) => <option key={m.id} value={m.id}>{m.name}{q.answers?.[m.id] !== undefined ? ` (${q.options[q.answers[m.id]]})` : ""}</option>)}</select>
    <div className="acts">{q.options.map((o, i) => <button key={i} className="btn" disabled={!who} onClick={() => { send(who, i); setWho(""); }}>{o}</button>)}</div></details>;
}

export function Team({ s, backend, act }: P) {
  const { note, run } = useDo(act);
  const admin = isAdmin(s), t = s.team;
  const link = !isDemo && APK_URL ? `\nAndroid: ${APK_URL}\niPhone (open in Safari): ${APK_URL.replace(/^https:\/\/github\.com\/([^/]+)\/([^/]+).*/, "https://$1.github.io/$2/")}` : "";
  const of = (r: Role) => s.members.filter((m) => m.role === r).map((m) => m.name).join(", ");
  const cap = s.members.find(isCap);
  const line = (m: Member) => <><Shirt m={m} /><span>{m.name}{m.id === s.me.id && " (you)"}<small>{[m.role !== "player" && roleOf(m), m.skill, m.runs > 0 && plural(m.runs, "run"), m.wickets > 0 && plural(m.wickets, "wicket")].filter(Boolean).join(", ")}</small></span>
    {m.alerts === false && <em className="badge">Alerts off</em>}
    {m.matches > 0 && <span className="avail">{m.in}/{m.matches}<i style={{ width: `${(m.in / m.matches) * 100}%` }} /></span>}</>;
  const role = (m: Member, r: Role) => { const was = s.members.find(isCap); void run(backend.setRole(m.id, r), r === "captain" && was && was.id !== m.id ? `${m.name} is the captain now.` : `${m.name} is now ${r === "admin" ? "an admin" : `a ${r}`}.`); };
  return <><header className="top homehead"><a href="#" aria-label="Back"><I n="back" /></a><Crest name={t.name} us /><h1>{t.name}</h1>{admin && <a href="#team-edit">Edit</a>}</header><div className="page">
    {(t.town || t.ground || t.about) && <section className="about">{t.about && <p>{t.about}</p>}{t.town && <p><I n="pin" />{t.town}</p>}{t.ground && <p><I n="home" />Home ground: {t.ground}</p>}</section>}
    <dl className="crew"><div><dt>Admin</dt><dd>{of("admin")}</dd></div><div><dt>Captain</dt><dd>{admin ? <select id="team-cap" aria-label="Captain" value={cap?.id ?? ""} onChange={(e) => { const x = s.members.find((m) => m.id === e.target.value); if (x) void run(backend.setCaptain(x.id), `${x.name} is the captain now.`); }}>{!cap && <option value="">Choose the captain</option>}{s.members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.role === "admin" && " (admin)"}</option>)}</select> : cap?.name ?? "Not chosen"}</dd></div><div><dt>Scorers</dt><dd>{of("scorer") || "Not chosen"}</dd></div></dl>
    <section className="code"><p>Team code</p><strong>{t.code}</strong>
      <div className="acts"><a className="btn" target="_blank" rel="noreferrer" href={wa(`Join the ${t.name} team in the ${APP_NAME} app.${link}\nTeam code: ${t.code}`)}>Invite on WhatsApp</a>
        {admin && <button className="btn" onClick={() => run(backend.newCode(), "New code made. The old one no longer works.")}>Change code</button>}</div></section>
    {note}
    <section><h3>{s.members.length} {s.members.length === 1 ? "player" : "players"}</h3>
      {admin && s.members.length > 1 && <p><small>Tap a player to give them a role or remove them. The captain runs matches and alerts, and can also be an admin. Scorers keep the score.</small></p>}
      <ul className="roster">{s.members.map((m) => <li key={m.id}>{admin && m.id !== s.me.id
        ? <details><summary>{line(m)}</summary><Seg label={`Role of ${m.name}`} items={(["player", "scorer", "captain", "admin"] as Role[]).map((r) => [r, ROLE[r]])} value={m.role} pick={(r) => r !== m.role && role(m, r)} />{m.alerts === false && <p><small>{m.name} won't get any alert. Ask them to open the app and tap Allow in the yellow box.</small></p>}<MoveCode backend={backend} m={m} /><div className="acts"><Sure label="Remove from the team" yes={`Remove ${m.name}`} no="Keep" run={() => run(backend.remove(m.id))} /></div></details>
        : <div className="line">{line(m)}</div>}</li>)}</ul></section>
  </div></>;
}

export function TeamEdit({ s, backend, act }: P) {
  const { note, run } = useDo(act);
  const [t, set] = useState({ name: s.team.name, town: s.team.town, ground: s.team.ground, about: s.team.about }), up = (p: Partial<typeof t>) => set({ ...t, ...p });
  return <><Head back="team">Team details</Head><form className="page" onSubmit={async (e) => { e.preventDefault(); if (await run(backend.saveTeam(t))) go("team"); }}>
    <label>Team name<input id="team-name" required minLength={2} maxLength={40} value={t.name} onChange={(e) => up({ name: e.target.value })} /></label>
    <label>Town (optional)<input id="team-town" maxLength={60} value={t.town} onChange={(e) => up({ town: e.target.value })} /></label>
    <label>Home ground (optional)<input id="team-ground" maxLength={80} value={t.ground} onChange={(e) => up({ ground: e.target.value })} /></label>
    <label>About the team (optional)<textarea id="team-about" rows={3} maxLength={200} value={t.about} onChange={(e) => up({ about: e.target.value })} /></label>
    <div><p className="lab">Team colour</p><div className="colors" role="group" aria-label="Team colour">{(Object.keys(COLORS) as Color[]).map((c) => <button type="button" key={c} aria-label={c} aria-pressed={s.team.color === c} style={{ background: COLORS[c] }} onClick={() => run(backend.setColor(c), "Colour changed for the whole team.")} />)}</div></div>
    {note}<button className="main">Save</button></form></>;
}

export function Me({ s, backend, act, boss }: P & { boss: Boss | null }) {
  const { note, run } = useDo(act);
  const me = s.members.find((m) => m.id === s.me.id)!;
  const [name, setName] = useState(me.name), [shirt, setShirt] = useState(me.shirt === null ? "" : String(me.shirt)), [skill, setSkill] = useState<Skill>(me.skill), [look, setL] = useState<Look>(getLook);
  const [playing, setPlaying] = useState(false);
  return <><header className="top me"><Shirt m={me} /><div><h1>{me.name}</h1><p>{[roleOf(me), me.skill].filter(Boolean).join(", ")}</p></div></header><div className="page">
    {boss && <a className="nudge" href="#app"><b>App admin.</b> {boss.requests.length ? `${boss.requests.length} waiting for approval` : `${boss.teams.length} ${boss.teams.length === 1 ? "team" : "teams"}`}</a>}
    {me.matches + me.runs + me.wickets > 0 && <dl className="board"><div><dt>Played</dt><dd>{me.picked}</dd></div><div><dt>Runs</dt><dd>{me.runs}</dd></div><div><dt>Wickets</dt><dd>{me.wickets}</dd></div></dl>}
    <form onSubmit={(e) => { e.preventDefault(); void run(backend.saveMe(name, shirt === "" ? null : Number(shirt), skill), "Saved."); }}>
      <label>Your name<input id="me-name" required minLength={2} maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Shirt number (optional)<input id="me-shirt" inputMode="numeric" pattern="[0-9]{0,3}" maxLength={3} value={shirt} onChange={(e) => setShirt(e.target.value.replace(/\D/g, ""))} /></label>
      <div><p className="lab">You play as</p><Seg cls="wrap" label="You play as" items={(["Batter", "Bowler", "All-rounder", "Keeper"] as Skill[]).map((k) => [k, k])} value={skill} pick={(k) => setSkill(k === skill ? "" : k)} /></div>
      <button className="main">Save</button></form>
    {note}
    <section><h3>Appearance</h3><div className="looks" role="group" aria-label="Appearance">{([["auto", "Same as phone"], ["light", "Day"], ["dark", "Night"], ["lime", "Lime Night"]] as [Look, string][]).map(([l, text]) => <button type="button" key={l} className={l} aria-pressed={look === l} onClick={() => { setL(l); setLook(l); }}><i><b /><b /><b /></i>{text}</button>)}</div><p><small>Only changes your own phone.</small></p></section>
    {!isDemo && <section><h3>Alert sound</h3><button className="btn" onClick={() => { if (isAndroidApp) void testAlert(); else if (playing) stopRing(); else ring(); setPlaying(!playing); }}>{playing && !isAndroidApp ? "Stop the horn" : "Test the horn"}</button> <button className="btn" onClick={() => { setPlaying(false); if (isAndroidApp) void testAlert(true); else ring(true); }}>Test the soft sound</button><p><small>The horn is for questions you must answer. Updates and reminders use the soft sound.{isIphone && " When the app is closed, your iPhone uses its own sound for both."}</small></p></section>}
    <section><h3>Changing your phone?</h3><p><small>Get a code here, then use it on the new phone. Your name, role and stats move with you.</small></p><MoveCode backend={backend} /></section>
    <Sure label="Leave the team" yes="Yes, leave the team" no="Stay" run={() => run(backend.leave())} />
    <p><small>{APP_NAME}, version 7. Weather by Open-Meteo.com</small></p>
  </div></>;
}
