import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { APK_URL, APP_NAME } from "./config";
import { isAndroidBrowser, isInstalled, isIphone } from "./phone";
import type { Backend, Boss, HomeData } from "./types";
import { Ball, Head, Logo, msg, plural, ROLE, Seg, Sure, useDo, when, type Act } from "./ui";

/* ---------- first screen: join a team, or ask to start one ---------- */
export function Start({ backend, act, boss }: { backend: Backend; act: Act; boss: Boss | null }) {
  const [create, setCreate] = useState(false), [moved, setMoved] = useState(false);
  const [code, setCode] = useState(""), [team, setTeam] = useState(""), [town, setTown] = useState(""), [contact, setContact] = useState(""), [name, setName] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try { await act(moved ? backend.useMoveCode(code) : create ? backend.requestTeam(team, name, town, contact) : backend.joinTeam(code, name)); } catch (x) { setError(msg(x)); }
    if (alive.current) setBusy(false);
  };
  const top = <header className="cover brand"><h1><Logo /></h1><p><b>Your captain is calling.</b><br />Are you in?</p></header>;
  // On iPhone, alerts only work from the Home Screen, and its login is separate from Safari's.
  if (isIphone && !isInstalled) return <>{top}<div className="page"><h2>Add this to your Home Screen</h2>
    <ol className="steps"><li>Open this page in Safari.</li><li>Tap Share.</li><li>Choose Add to Home Screen.</li><li>Open {APP_NAME} from your Home Screen and join there.</li></ol></div></>;
  return <>{top}<form className="page" onSubmit={submit}>
    {boss && <a className="nudge" href="#app"><b>App admin.</b> {boss.requests.length} waiting for approval</a>}
    {isAndroidBrowser && APK_URL && <a className="btn" href={APK_URL}>Get the Android app for full-screen alerts</a>}
    {moved ? <><h2>I changed my phone</h2><p>On your old phone, open <b>Me</b> and get a code. If you lost it, ask your team admin for one.</p>
      <label>Code<input id="move-code" required minLength={8} maxLength={12} autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></label></> : <>
    <Seg label="Start" items={[["join", "Join a team"], ["create", "Start a team"]]} value={create ? "create" : "join"} pick={(v) => { setCreate(v === "create"); setError(""); }} />
    {create ? <><p>The app admin checks each new team. You become its admin once it is approved.</p>
      <label>Team name<input id="join-team" required minLength={2} maxLength={40} autoComplete="off" value={team} onChange={(e) => setTeam(e.target.value)} /></label>
      <label>Town (optional)<input id="join-town" maxLength={60} value={town} onChange={(e) => setTown(e.target.value)} /></label></>
      : <label>Team code<input id="join-code" required minLength={2} maxLength={10} autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></label>}
    <label>Your name<input id="join-name" required minLength={2} maxLength={30} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
    {create && <label>How can the app admin reach you? (optional)<input id="join-contact" maxLength={60} placeholder="Phone number, or a friend they know" value={contact} onChange={(e) => setContact(e.target.value)} /></label>}</>}
    {error && <p role="alert">{error}</p>}
    <button className="main" disabled={busy}>{busy ? "One moment…" : moved ? "Move me to this phone" : create ? "Send the request" : "Join team"}</button>
    <button type="button" className="link" onClick={() => { setMoved(!moved); setCode(""); setError(""); }}>{moved ? "Back" : "I changed my phone"}</button>
  </form></>;
}

export function Waiting({ r, backend, act, children }: { r: NonNullable<HomeData["request"]>; backend: Backend; act: Act; children: ReactNode }) {
  const { note, run } = useDo(act), no = r.status === "rejected";
  return <><header className="cover"><Ball /><h1>{r.team}</h1><p>{no ? "Not approved" : "Waiting for approval"}</p></header><div className="page">
    {no ? <p>{r.reason ? <>The app admin wrote: <b>{r.reason}</b></> : "The app admin did not approve this team."}</p> : <p>Your request went to the app admin on {when(r.at)}. This page opens your team as soon as it is approved.</p>}
    {!no && children}{note}
    {no ? <button className="main" onClick={() => run(backend.cancelRequest())}>Start again</button> : <Sure label="Take back the request" yes="Yes, take it back" no="Keep waiting" run={() => run(backend.cancelRequest())} />}
  </div></>;
}

/* ---------- the app admin: approve teams, choose their admins ---------- */
export function AppAdmin({ boss, backend, act }: { boss: Boss; backend: Backend; act: Act }) {
  const { note, run } = useDo(act);
  return <><Head back="me">App admin</Head><div className="page">
    <section><h3>Waiting for approval</h3>{boss.requests.length ? boss.requests.map((r) => <Request key={r.id} r={r} yes={() => run(backend.decide(r.id, true, ""), `${r.team} is approved. ${r.person} is its admin.`)} no={(why) => run(backend.decide(r.id, false, why), `${r.team} was turned down.`)} />) : <p>No team is waiting.</p>}</section>
    {note}
    <section><h3>{boss.teams.length} {boss.teams.length === 1 ? "team" : "teams"}</h3><p><small>Open a team to give it another admin, for example when the old one lost their phone.</small></p>
      <ul className="roster">{boss.teams.map((t) => <li key={t.id}><details><summary><span className="grow">{t.name}<small>{[t.town, plural(t.members?.length ?? 0, "player"), plural(t.matches, "match", "matches")].filter(Boolean).join(", ")}</small><small>Admin: {t.members?.filter((m) => m.role === "admin").map((m) => m.name).join(", ") || "none"}</small></span></summary>
        <ul className="pickadmin">{(t.members ?? []).map((m) => <li key={m.id}><span>{m.name}<small>{ROLE[m.role]}</small></span>{m.role !== "admin" && <Sure label="Make admin" yes={`Make ${m.name} admin`} no="Cancel" run={() => run(backend.makeAdmin(m.id), `${m.name} is now an admin of ${t.name}.`)} />}</li>)}</ul></details></li>)}</ul></section>
  </div></>;
}
function Request({ r, yes, no }: { r: Boss["requests"][number]; yes: () => void; no: (why: string) => void }) {
  const [say, setSay] = useState(false), [why, setWhy] = useState("");
  return <article className="box"><h3>{r.team}</h3><p>{r.person}{r.town && `, ${r.town}`}<br /><small>{when(r.at)}{r.contact && `. Contact: ${r.contact}`}</small></p>
    {say ? <form onSubmit={(e) => { e.preventDefault(); no(why); }}><label>Why not? They will see this (optional)<input id={`why-${r.id}`} maxLength={200} value={why} onChange={(e) => setWhy(e.target.value)} /></label><div className="acts"><button className="main">Turn it down</button><button type="button" className="btn" onClick={() => setSay(false)}>Back</button></div></form>
      : <div className="acts"><button className="main" onClick={yes}>Approve, with {r.person} as admin</button><button className="btn" onClick={() => setSay(true)}>Turn down</button></div>}</article>;
}
