import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { APK_URL, APP_NAME } from "./config";
import { AlertPage, EditMatch, NewMatchPage, Plus, SeriesPage } from "./create";
import { MatchPage } from "./match";
import { AnswerFor, Matches, Me, Team } from "./screens";
import { clearAlert, isAndroidApp, isAndroidBrowser, isDemo, isInstalled, isIphone, onAlert, openSetup, registerPhone, ring, setupStatus, stopRing, takeLaunch, type Setup } from "./phone";
import type { Backend, Question, State } from "./types";
import { Ball, byStart, COLORS, count, current, DateBlock, go, Head, I, KINDS, msg, Row, Seg, Shirt, stage, Tally, Ticket, time, useDo, wa, when, type Act, type Icon } from "./ui";

const store = { get: () => { try { const s = JSON.parse(localStorage.getItem("tc-state") || "null") as State | null; return s?.matches ? s : undefined; } catch { return undefined; } },
  set: (s: State | null) => { try { localStorage.setItem("tc-state", JSON.stringify(s)); } catch { /* private mode */ } } };

export function App({ backend }: { backend: Backend }) {
  const [state, setState] = useState<State | null | undefined>(() => (isDemo ? undefined : store.get()));
  const [error, setError] = useState("");
  const [route, setRoute] = useState(location.hash.slice(1));
  const [toast, setToast] = useState("");

  const refresh = useCallback(async () => {
    try {
      const s = await backend.state();
      setState(s); setError("");
      if (!isDemo) store.set(s);
    } catch (e) { setError(msg(e)); }
  }, [backend]);

  // An action, then the fresh state. Errors go back to the screen that asked.
  const act = useCallback(async (p: Promise<void>) => { await p; await refresh(); }, [refresh]);

  const wake = useCallback(async () => {
    try {
      const { qid, pick } = await takeLaunch();
      if (qid && pick !== undefined) { await backend.answer(qid, pick); await clearAlert(qid); }
      else if (qid) go("q-" + qid);
    } catch (e) { console.warn(e); /* already closed: the refresh below shows why */ }
    await refresh();
  }, [backend, refresh]);

  useEffect(() => {
    const visible = () => { if (!document.hidden) void wake(); };
    const nav = () => { setRoute(location.hash.slice(1)); scrollTo(0, 0); document.querySelector(".handset")?.scrollTo(0, 0); };
    void wake(); onAlert(wake); backend.onChange?.(refresh);
    addEventListener("hashchange", nav); document.addEventListener("visibilitychange", visible);
    const t = setInterval(() => { if (!document.hidden && !isDemo) void refresh(); }, 15000);
    return () => { clearInterval(t); removeEventListener("hashchange", nav); document.removeEventListener("visibilitychange", visible); };
  }, [backend, refresh, wake]);

  const myId = state?.me.id;
  useEffect(() => { if (myId) registerPhone(backend, myId).catch((e) => console.warn("push setup", e)); }, [myId, backend]);
  const color = COLORS[state?.team.color ?? "cherry"] ?? COLORS.cherry;
  useEffect(() => { document.documentElement.style.setProperty("--team", color); }, [color]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 3200); return () => clearTimeout(t); }, [toast]);

  const waiting = state?.questions.filter((q) => q.open && q.mine === null).reverse() ?? [];
  const blocked = waiting.length > 0;
  // Sound the horn when a new question arrives while the app is open, but not for ones already waiting at start.
  const known = useRef<Set<string>>(undefined);
  useEffect(() => {
    if (!state) return;
    const fresh = waiting.some((q) => known.current && !known.current.has(q.id) && q.by !== state.me.name);
    known.current = new Set(state.questions.map((q) => q.id));
    if (fresh && !document.hidden) ring();
  }, [state]);
  // Android back button: does nothing while a question is waiting.
  useEffect(() => { (window as { tcBack?: () => boolean }).tcBack = () => { if (!blocked && !location.hash.slice(1)) return false; if (!blocked) go(); return true; }; }, [blocked]);

  if (state === undefined) return <main className="app"><div className="page center">{error ? <><p role="alert">{error}</p><button className="main" onClick={refresh}>Try again</button></> : <><Ball /><p>Loading…</p></>}</div></main>;
  if (state === null) return <main className="app"><Join backend={backend} act={act} /></main>;
  if (blocked) { const q = waiting[0]; return <Block key={q.id} q={q} left={waiting.length} send={async (pick) => {
    stopRing(); await act(backend.answer(q.id, pick)); clearAlert(q.id).catch(() => {});
    setToast(q.kind === "match" ? (pick === 0 ? `You're in. ${count(q, 0) + 1} players in so far.` : `Saved: ${q.options[pick]}. Thanks for telling the team.`) : "Saved. Thanks!");
  }} />; }

  const admin = state.me.role === "admin";
  const [, page = route, id = ""] = /^(q|match|edit|series|add|alert)-(.+)$/.exec(route) ?? [];
  const q = page === "q" ? state.questions.find((x) => x.id === id) : undefined;
  const m = state.matches.find((x) => x.id === (q?.kind === "match" ? q.matchId : ["match", "edit", "alert"].includes(page) ? id : ""));
  const p = { s: state, backend, act };
  const tabs: [string, string, Icon][] = [["", "Home", "home"], ["matches", "Matches", "list"], ["team", "Team", "team"], ["me", "Me", "me"]];
  const tab = tabs.some(([r]) => r === route) ? route : page === "match" || page === "series" ? "matches" : id || route === "new" || route === "plus" || route === "alert" ? "-" : "";
  const making = admin && (page === "new" || page === "add" || page === "alert" || page === "edit" || page === "plus");
  const link = ([r, label, icon]: [string, string, Icon]) => <a key={r} href={`#${r}`} aria-current={tab === r ? "page" : undefined}><I n={icon} />{label}</a>;
  return (
    <main className="app">
      {error && <p className="banner" role="alert">{error}</p>}
      {making && page === "plus" ? <Plus />
        : making && (page === "new" || page === "add") ? <NewMatchPage key={route} s={state} backend={backend} cup={page === "add" ? id : undefined} made={async (x) => { await refresh(); go("match-" + x); }} />
        : making && page === "edit" && m ? <EditMatch m={m} send={async (x, again) => { await act(backend.changeMatch(m.id, x, again)); go("match-" + m.id); }} />
        : making && page === "alert" ? <AlertPage m={m} send={async (d) => { await act(backend.ask(d)); setToast("Sent to everyone."); go(m ? "match-" + m.id : ""); }} />
        : m ? <MatchPage key={m.id} m={m} {...p} />
        : q ? <Detail key={q.id} q={q} {...p} />
        : page === "series" ? <SeriesPage id={id} s={state} />
        : route === "matches" ? <Matches s={state} />
        : route === "team" ? <Team {...p} />
        : route === "me" ? <Me {...p} />
        : <Home s={state} backend={backend} />}
      {toast && <p className="toast" role="status">{toast}</p>}
      {!(making && page !== "plus") && <nav className="tabs" aria-label="Main">{tabs.slice(0, 2).map(link)}
        {admin && <a className="ask" href="#plus" aria-label="Create a match or send an alert"><I n="plus" /></a>}
        {tabs.slice(2).map(link)}</nav>}
    </main>
  );
}

/* ---------- the screen that waits for an answer ---------- */
function Block({ q, left, send }: { q: Question; left: number; send: (n: number) => Promise<void> }) {
  const [busy, setBusy] = useState(-1);
  const [error, setError] = useState("");
  const pick = async (i: number) => { setBusy(i); setError(""); try { await send(i); } catch (e) { setError(msg(e)); setBusy(-1); } };
  const short = q.options.length > 1 && q.options.every((o) => o.length < 13);
  return (
    <main className={`app block ${q.kind}`}>
      <Ball />
      <div className="say">
        <p className="who">{q.by ?? "Your captain"} {q.kind === "update" ? "says" : "asks"}{left > 1 && `, 1 of ${left}`}</p>
        <h1>{q.title}</h1>
        {q.startsAt && <div className="fixture"><DateBlock iso={q.startsAt} /><p><b>{time(q.startsAt)}</b>{q.place && <><br />{q.place}</>}</p></div>}
        {q.detail && <p>{q.detail}</p>}
        {q.closesAt && q.kind !== "update" && q.closesAt !== q.startsAt && <p className="by">Answer by {when(q.closesAt)}</p>}
      </div>
      <div className={"picks" + (short ? " two" : "")}>
        {error && <p role="alert">{error}</p>}
        {q.options.map((o, i) => <button key={i} disabled={busy >= 0} onClick={() => pick(i)}>{q.kind === "match" && i < 2 && <I n={i ? "no" : "yes"} />}{busy === i ? "Saving…" : o}</button>)}
        <small>{q.options.length > 1 ? "You can change this later, until it closes." : "Tap to let the team know you saw this."}</small>
      </div>
    </main>
  );
}

/* ---------- home ---------- */
function Home({ s, backend }: { s: State; backend: Backend }) {
  const admin = s.me.role === "admin", { won, lost, tied } = s.record;
  // a match being played comes first, then the next one
  const matches = s.matches.filter(current).sort((a, b) => Number(stage(b) === "live") - Number(stage(a) === "live") || byStart(a, b));
  const open = s.questions.filter((q) => q.open && q.kind !== "match"), past = s.questions.filter((q) => !q.open && q.kind !== "match").slice(0, 8);
  const noResult = admin ? s.matches.filter((m) => !m.cancelled && !m.result && !current(m)).slice(0, 2) : [];
  return <>
    <header className="top"><div><h1>{s.team.name}</h1>{won + lost + tied > 0 && <p>{won} won, {lost} lost{tied > 0 && `, ${tied} tied`}</p>}</div><a href="#team">{s.members.length} {s.members.length === 1 ? "player" : "players"}</a></header>
    <div className="page">
      <SetupCard register={() => registerPhone(backend, s.me.id)} />
      {matches[0] ? <Ticket m={matches[0]} s={s} hero /> : <div className="ticket hero none"><Ball /><div className="fixture"><div><h2>No match planned</h2><p>{admin ? "Tap + to create the next one." : "You'll get an alert when the captain plans the next one."}</p></div></div></div>}
      {matches.slice(1, 3).map((m) => <Ticket key={m.id} m={m} s={s} />)}
      {matches.length > 3 && <a className="btn" href="#matches">See all {matches.length} matches</a>}
      {noResult.map((m) => <a key={m.id} className="nudge" href={`#match-${m.id}`}><b>How did it go?</b> Add the result of {m.title}.</a>)}
      {open.length > 0 && <section><h3>Also open</h3><div className="rows">{open.map((q) => <Row key={q.id} q={q} s={s} />)}</div></section>}
      {past.length > 0 && <section><h3>Earlier</h3><div className="rows">{past.map((q) => <Row key={q.id} q={q} s={s} />)}</div></section>}
    </div>
  </>;
}

/* ---------- permissions ---------- */
const STEPS: [keyof Setup, string][] = [["notifications", "Notifications"], ["fullScreen", "Show on the lock screen"], ["overlay", "Appear on top of other apps"], ["battery", "Run without battery limits"]];
function SetupCard({ register }: { register: () => Promise<void> }) {
  const [s, setS] = useState<Partial<Setup>>({});
  const [error, setError] = useState("");
  const load = useCallback(() => { setupStatus().then(setS).catch(() => {}); }, []);
  useEffect(() => { load(); addEventListener("focus", load); document.addEventListener("visibilitychange", load); return () => { removeEventListener("focus", load); document.removeEventListener("visibilitychange", load); }; }, [load]);
  const todo = STEPS.filter(([k]) => s[k] === false);
  if (!todo.length && !error) return null;
  return <section className="setup"><h2>Turn on team alerts</h2><p>Without these, you may miss the captain's questions.</p>
    <ul>{todo.map(([k, label]) => <li key={k}>{label}<button onClick={async () => { try { await openSetup(k); await register(); setError(""); } catch (e) { setError(msg(e)); } load(); }}>Allow</button></li>)}</ul>
    {isAndroidApp && <p><small>On Xiaomi, Vivo, Oppo and Realme phones, also turn on Autostart. <button className="link" onClick={() => openSetup("app")}>Open app settings</button></small></p>}
    {error && <p role="alert">{error}</p>}</section>;
}

/* ---------- one question that is not a match ---------- */
function Detail({ q, s, backend, act }: { q: Question; s: State; backend: Backend; act: Act }) {
  const { note, run } = useDo(act);
  const [mine, setMine] = useState(q.notes[s.me.id] ?? "");
  const admin = s.me.role === "admin", a = q.answers, m = s.matches.find((x) => x.id === q.matchId);
  const waiting = a ? s.members.filter((x) => a[x.id] === undefined) : [];
  const people = (list: State["members"]) => <ul className="people">{list.map((x) => <li key={x.id}><Shirt m={x} /><span>{x.name}{q.notes[x.id] && <small>{q.notes[x.id]}</small>}</span></li>)}</ul>;
  return <><Head back={m ? `match-${m.id}` : ""}>{KINDS[q.kind].label}</Head><div className={`page detail ${q.kind}`}>
    <div className="lead"><h2>{q.title}</h2>{m && <p>For <a href={`#match-${m.id}`}>{m.title}</a></p>}{q.detail && <p>{q.detail}</p>}
      <p><small>{q.by ?? "A captain"}, {when(q.at)}. {q.open ? (q.closesAt ? `Closes ${when(q.closesAt)}` : "Open") : "Closed"}</small></p></div>
    <Tally q={q} total={s.members.length} />
    {q.open && q.options.length > 1 && <Seg label="Your answer" items={q.options.map((o, i) => [i, o])} value={q.mine} pick={(i) => run(backend.answer(q.id, i), "Answer changed.")} />}
    {q.open && q.mine !== null && q.kind !== "update" && <form className="inline" onSubmit={(e) => { e.preventDefault(); void run(backend.note(q.id, mine), "Note saved."); }}><label>Your note (optional)<input id="note" maxLength={80} value={mine} onChange={(e) => setMine(e.target.value)} /></label><button className="btn">Save</button></form>}
    {note}
    {waiting.length > 0 && q.open && <section><h3>Waiting ({waiting.length})</h3>{people(waiting)}
      {admin && <div className="acts"><button className="main" onClick={() => run(backend.remind(q.id), "Reminder sent.")}>Remind them now</button><a className="btn" target="_blank" rel="noreferrer" href={wa(`${q.title}\nStill waiting for: ${waiting.map((x) => x.name).join(", ")}\nPlease open the ${APP_NAME} app and answer.`)}>Share on WhatsApp</a></div>}</section>}
    {a && q.options.map((o, i) => { const l = s.members.filter((x) => a[x.id] === i); return l.length > 0 && <section key={i}><h3>{o} ({l.length})</h3>{people(l)}</section>; })}
    {!a && <p>Only captains can see who is contributing.</p>}
    {admin && q.open && <section className="tools">{a && q.kind !== "update" && <AnswerFor q={q} s={s} send={(x, i) => run(backend.answerFor(q.id, x, i), "Saved.")} />}
      <button className="btn" onClick={() => run(backend.close(q.id))}>Close this question</button></section>}
  </div></>;
}

/* ---------- first screen ---------- */
function Join({ backend, act }: { backend: Backend; act: Act }) {
  const [create, setCreate] = useState(false);
  const [team, setTeam] = useState(""); const [name, setName] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try { await act(create ? backend.createTeam(team, name) : backend.joinTeam(team, name)); } catch (x) { setError(msg(x)); }
    if (alive.current) setBusy(false);
  };
  const top = <header className="cover"><Ball /><h1>{APP_NAME}</h1><p>Are you in?</p></header>;
  // On iPhone, alerts only work from the Home Screen, and its login is separate from Safari's.
  if (isIphone && !isInstalled) return <>{top}<div className="page"><h2>Add this to your Home Screen</h2>
    <ol className="steps"><li>Open this page in Safari.</li><li>Tap Share.</li><li>Choose Add to Home Screen.</li><li>Open {APP_NAME} from your Home Screen and join there.</li></ol></div></>;
  return <>{top}<form className="page" onSubmit={submit}>
    {isAndroidBrowser && APK_URL && <a className="btn" href={APK_URL}>Get the Android app for full-screen alerts</a>}
    <Seg label="Start" items={[["join", "Join a team"], ["create", "Create a team"]]} value={create ? "create" : "join"} pick={(v) => { setCreate(v === "create"); setTeam(v === "create" ? APP_NAME : ""); }} />
    <label>{create ? "Team name" : "Team code"}<input id="join-team" required minLength={2} maxLength={create ? 40 : 10} autoCapitalize={create ? "words" : "characters"} autoComplete="off" value={team} onChange={(e) => setTeam(e.target.value)} /></label>
    <label>Your name<input id="join-name" required minLength={2} maxLength={30} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
    {error && <p role="alert">{error}</p>}
    <button className="main" disabled={busy}>{busy ? "One moment…" : create ? "Create team" : "Join team"}</button>
  </form></>;
}
