import { useCallback, useEffect, useRef, useState } from "react";
import { APP_NAME } from "./config";
import { AlertPage, EditMatch, NewMatchPage, Plus, SeriesPage } from "./create";
import { MatchPage } from "./match";
import { AnswerFor, Matches, Me, Team, TeamEdit } from "./screens";
import { AppAdmin, Start, Waiting } from "./start";
import { clearAlert, isAndroidApp, isDemo, onAlert, openSetup, registerPhone, ring, setupStatus, stopRing, takeLaunch, type Setup } from "./phone";
import { useUpdate } from "./update";
import type { Backend, HomeData, Question, State } from "./types";
import { Ball, byStart, COLORS, count, current, DateBlock, go, Head, I, KINDS, msg, Row, runs, Seg, Shirt, stage, Tally, Ticket, time, useDo, wa, when, type Act, type Icon, Crest, Logo } from "./ui";

const store = { get: () => { try { const h = JSON.parse(localStorage.getItem("tc-home") || "null") as HomeData | null; return h?.state?.matches ? h : undefined; } catch { return undefined; } },
  set: (h: HomeData | null) => { try { localStorage.setItem("tc-home", JSON.stringify(h)); } catch { /* private mode */ } } };

export function App({ backend }: { backend: Backend }) {
  const [home, setHome] = useState<HomeData | null | undefined>(() => (isDemo ? undefined : store.get()));
  const state = home === undefined ? undefined : home?.state ?? null;
  const [error, setError] = useState("");
  const [route, setRoute] = useState(location.hash.slice(1));
  const [toast, setToast] = useState("");

  const refresh = useCallback(async () => {
    try {
      const s = await backend.home();
      setHome(s); setError("");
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

  const myId = state?.me.id ?? (home?.request || home?.boss ? "no-team" : undefined);
  useEffect(() => { if (myId) registerPhone(backend, myId).catch((e) => console.warn("push setup", e)); }, [myId, backend]);
  const color = COLORS[state?.team.color ?? "cherry"] ?? COLORS.cherry;
  useEffect(() => { document.documentElement.style.setProperty("--team", color); }, [color]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 3200); return () => clearTimeout(t); }, [toast]);

  const waiting = state?.questions.filter((q) => q.open && q.mine === null).reverse() ?? [];
  const blocked = waiting.length > 0;
  // Sound the horn (or the soft sound, for an update) when a new question arrives while the app is open, but not for ones already waiting at start.
  const known = useRef<Set<string>>(undefined);
  useEffect(() => {
    if (!state) return;
    const fresh = waiting.filter((q) => known.current && !known.current.has(q.id) && q.by !== state.me.name);
    known.current = new Set(state.questions.map((q) => q.id));
    if (fresh.length && !document.hidden) ring(fresh.every((q) => q.kind === "update"));
  }, [state]);
  // Android back button: does nothing while a question is waiting.
  useEffect(() => { (window as { tcBack?: () => boolean }).tcBack = () => { if (!blocked && !location.hash.slice(1)) return false; if (!blocked) go(); return true; }; }, [blocked]);

  if (state === undefined) return <main className="app"><div className="page center">{error ? <><p role="alert">{error}</p><button className="main" onClick={refresh}>Try again</button></> : <><Ball /><p>Loading…</p></>}</div></main>;
  if (state === null) return <main className="app">{route === "app" && home?.boss ? <AppAdmin boss={home.boss} backend={backend} act={act} />
    : home?.request ? <Waiting r={home.request} backend={backend} act={act}><SetupCard register={() => registerPhone(backend, "no-team")} /></Waiting>
    : <Start backend={backend} act={act} boss={home?.boss ?? null} />}</main>;
  if (blocked) { const q = waiting[0]; return <Block key={q.id} q={q} left={waiting.length} send={async (pick) => {
    stopRing(); await act(backend.answer(q.id, pick)); clearAlert(q.id).catch(() => {});
    setToast(q.kind === "match" ? (pick === 0 ? `You're in. ${count(q, 0) + 1} players in so far.` : `Saved: ${q.options[pick]}. Thanks for telling the team.`) : "Saved. Thanks!");
  }} />; }

  const admin = runs(state), boss = home?.boss ?? null;
  const [, page = route, id = ""] = /^(q|match|edit|series|add|alert)-(.+)$/.exec(route) ?? [];
  const q = page === "q" ? state.questions.find((x) => x.id === id) : undefined;
  const m = state.matches.find((x) => x.id === (q?.kind === "match" ? q.matchId : ["match", "edit", "alert"].includes(page) ? id : ""));
  const p = { s: state, backend, act };
  const tabs: [string, string, Icon][] = [["", "Home", "home"], ["matches", "Matches", "list"], ["team", "Team", "team"], ["me", "Me", "me"]];
  const tab = route === "app" ? "me" : route === "team-edit" ? "team" : tabs.some(([r]) => r === route) ? route : page === "match" || page === "series" ? "matches" : id || route === "new" || route === "plus" || route === "alert" ? "-" : "";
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
        : route === "app" && boss ? <AppAdmin boss={boss} backend={backend} act={act} />
        : route === "team-edit" && state.me.role === "admin" ? <TeamEdit {...p} />
        : route === "matches" ? <Matches s={state} />
        : route === "team" ? <Team {...p} />
        : route === "me" ? <Me {...p} boss={boss} />
        : <Home s={state} backend={backend} asks={boss?.requests.length ?? 0} />}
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
      <Ball /><Logo />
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
function Home({ s, backend, asks }: { s: State; backend: Backend; asks: number }) {
  const admin = runs(s), { won, lost, tied } = s.record, update = useUpdate();
  // a match being played comes first, then the next one
  const matches = s.matches.filter(current).sort((a, b) => Number(stage(b) === "live") - Number(stage(a) === "live") || byStart(a, b));
  const open = s.questions.filter((q) => q.open && q.kind !== "match"), past = s.questions.filter((q) => !q.open && q.kind !== "match").slice(0, 8);
  const noResult = admin ? s.matches.filter((m) => !m.cancelled && !m.result && !current(m)).slice(0, 2) : [];
  return <>
    <header className="top homehead"><Crest name={s.team.name} us /><div><h1>{s.team.name}</h1>{won + lost + tied > 0 && <p>{won} won, {lost} lost{tied > 0 && `, ${tied} tied`}</p>}</div><a href="#team">{s.members.length} {s.members.length === 1 ? "player" : "players"}</a></header>
    <div className="page">
      {matches[0] ? <Ticket m={matches[0]} s={s} hero /> : <div className="ticket hero none"><Ball /><div className="poster"><div><h2>No match planned</h2><p>{admin ? "Tap + to create the next one." : "You'll get an alert when the captain plans the next one."}</p></div></div></div>}
      {update && (update.apk ? <a className="nudge" href={update.apk} target="_blank" rel="noreferrer"><b>A new version is ready.</b> Tap to download it, then open the file. Your team stays.</a> : <button className="nudge" onClick={() => location.reload()}><b>A new version is ready.</b> Tap to update.</button>)}
      <SetupCard register={() => registerPhone(backend, s.me.id)} />
      {asks > 0 && <a className="nudge" href="#app"><b>{asks === 1 ? "1 new team is" : `${asks} new teams are`} waiting.</b> Tap to approve.</a>}
      <FirstSteps s={s} />
      {matches.slice(1, 3).map((m) => <Ticket key={m.id} m={m} s={s} />)}
      {matches.length > 3 && <a className="btn" href="#matches">See all {matches.length} matches</a>}
      {noResult.map((m) => <a key={m.id} className="nudge" href={`#match-${m.id}`}><b>How did it go?</b> Add the result of {m.title}.</a>)}
      {open.length > 0 && <section><h3>Also open</h3><div className="rows">{open.map((q) => <Row key={q.id} q={q} s={s} />)}</div></section>}
      {past.length > 0 && <section><h3>Earlier</h3><div className="rows">{past.map((q) => <Row key={q.id} q={q} s={s} />)}</div></section>}
    </div>
  </>;
}

/* A new team's admin gets a short list until the team is ready. */
function FirstSteps({ s }: { s: State }) {
  if (s.me.role !== "admin" || s.record.won + s.record.lost + s.record.tied > 0) return null;
  const steps: [string, string, boolean][] = [["Add your team's details", "#team-edit", !!(s.team.town || s.team.ground || s.team.about)], ["Invite your players", "#team", s.members.length > 1], ["Choose a captain", "#team", s.members.some((m) => m.role === "captain")], ["Choose up to 2 scorers", "#team", s.members.some((m) => m.role === "scorer")], ["Create your first match", "#new", s.matches.length > 0]];
  const left = steps.filter((x) => !x[2]).length;
  if (!left) return null;
  return <details className="first"><summary>Set up your team: {steps.length - left} of {steps.length} done</summary><ol>{steps.map(([t, to, ok]) => <li key={t} className={ok ? "ok" : ""}><a href={to}><I n={ok ? "yes" : "next"} />{t}</a></li>)}</ol></details>;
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
  const admin = runs(s), a = q.answers, m = s.matches.find((x) => x.id === q.matchId);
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
