import { useCallback, useEffect, useRef, useState } from "react";
import { APP_NAME } from "./config";
import { AlertPage, EditMatch, NewMatchPage, Plus, SeriesPage } from "./create";
import { MatchPage } from "./match";
import { AnswerFor, Matches, Me, Team, TeamEdit } from "./screens";
import { AppAdmin, Start, Waiting } from "./start";
import { clearAlert, isAndroidApp, isDemo, onAlert, openSetup, registerPhone, ring, setupStatus, stopRing, takeLaunch, type Setup } from "./phone";
import { useUpdate } from "./update";
import type { Backend, HomeData, Kind, Match, Question, State } from "./types";
import { Ball, byStart, COLORS, count, current, DateBlock, go, Head, I, isCap, KINDS, balls, Numbers, Sure, msg, Row, plural, runs, see, Seg, Shirt, stage, Tally, Ticket, time, useDo, wa, when, type Act, type Icon, Crest, Logo, unseen } from "./ui";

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

  const [why, setWhy] = useState<Question>(); // just said Out: ask for a reason, once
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
  if (why) return <Why q={why} done={async (text) => { if (text) await act(backend.note(why.id, text)); setWhy(undefined); setToast("Saved. Thanks for telling the team."); }} />;
  if (blocked) { const q = waiting[0]; return <Block key={q.id} q={q} left={waiting.length} send={async (pick) => {
    const out = q.kind === "match" && pick === 1;
    stopRing(); await act(backend.answer(q.id, pick).then(() => { if (out) setWhy(q); })); clearAlert(q.id).catch(() => {});
    if (out) return;
    setToast(q.kind === "match" ? (pick === 0 ? `You're in. ${count(q, 0) + 1} players in so far.` : `Saved: ${q.options[pick]}. Thanks for telling the team.`) : "Saved. Thanks!");
  }} />; }

  const admin = runs(state), boss = home?.boss ?? null;
  const [, page = route, id = "", open] = /^(q|match|edit|series|add|alert)-([^~]+)(?:~(\w+))?$/.exec(route) ?? [];
  const q = page === "q" ? state.questions.find((x) => x.id === id) : undefined;
  const m = state.matches.find((x) => x.id === (q?.kind === "match" ? q.matchId : ["match", "edit", "alert"].includes(page) ? id : ""));
  const p = { s: state, backend, act };
  const tabs: [string, string, Icon][] = [["", "Home", "home"], ["matches", "Matches", "list"], ["alerts", "Alerts", "bell"], ["me", "Me", "me"]];
  const tab = route === "app" ? "me" : route === "team" || route === "team-edit" ? "" : page === "q" ? "alerts" : tabs.some(([r]) => r === route) ? route : page === "match" || page === "series" ? "matches" : id || route === "new" || route === "new-again" || route === "plus" || route === "alert" ? "-" : "";
  const making = admin && (page === "new" || page === "new-again" || page === "add" || page === "alert" || page === "edit" || page === "plus");
  const link = ([r, label, icon]: [string, string, Icon]) => <a key={r} href={`#${r}`} aria-current={tab === r ? "page" : undefined}><I n={icon} />{r === "alerts" && tab !== r && unseen(state) && <i className="dot" aria-label="New" />}{label}</a>;
  return (
    <main className="app">
      {error && <p className="banner" role="alert">{error}</p>}
      {making && page === "plus" ? <Plus s={state} />
        : making && (page === "new" || page === "new-again" || page === "add") ? <NewMatchPage key={route} again={page === "new-again"} s={state} backend={backend} cup={page === "add" ? id : undefined} made={async (x) => { await refresh(); go("match-" + x); }} />
        : making && page === "edit" && m ? <EditMatch m={m} send={async (x, again) => { await act(backend.changeMatch(m.id, x, again)); go("match-" + m.id); }} />
        : making && page === "alert" ? <AlertPage m={m} send={async (d) => { await act(backend.ask(d)); setToast("Sent to everyone."); go(m ? "match-" + m.id : ""); }} />
        : m ? <MatchPage key={m.id + (open ?? "")} m={m} open={open} {...p} />
        : q ? <Detail key={q.id} q={q} {...p} />
        : page === "series" ? <SeriesPage id={id} s={state} />
        : route === "app" && boss ? <AppAdmin boss={boss} backend={backend} act={act} />
        : route === "team-edit" && state.me.role === "admin" ? <TeamEdit {...p} />
        : route === "matches" ? <Matches s={state} />
        : route === "alerts" ? <Alerts s={state} />
        : route === "team" ? <Team {...p} />
        : route === "me" ? <Me {...p} boss={boss} />
        : <Home s={state} backend={backend} act={act} asks={boss?.requests.length ?? 0} />}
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

/* The answer is already saved here, so skipping or closing the app loses nothing. */
function Why({ q, done }: { q: Question; done: (text: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [own, setOwn] = useState("");
  const send = async (text: string) => { setBusy(true); setError(""); try { await done(text); } catch (e) { setError(msg(e)); setBusy(false); } };
  return <main className="app block match why"><Ball /><Logo /><div className="say"><p className="who">You're out of {q.title}</p><h1>What's keeping you away?</h1><p>Your team will see this. It's fine to skip.</p></div>
    <div className="picks">{error && <p role="alert">{error}</p>}
      <div className="reasons">{["Work", "Out of town", "Family plan", "Not fit to play"].map((x) => <button type="button" key={x} disabled={busy} onClick={() => send(x)}>{x}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); void send(own.trim()); }}><input id="why" maxLength={80} aria-label="Another reason" placeholder="Another reason" value={own} onChange={(e) => setOwn(e.target.value)} /><button disabled={busy}>{own.trim() ? "Save" : "Skip"}</button></form></div></main>;
}

/* ---------- home ---------- */
/** The one thing the captain should do now for the next match. */
function NextStep({ m, s, backend, act }: { m: Match; s: State; backend: Backend; act: Act }) {
  const { note, run } = useDo(act);
  const q = s.questions.find((x) => x.id === m.qid), st = stage(m), a = q?.answers ?? {}, ins = q ? count(q, 0) : 0, left = q ? s.members.length - q.answered : 0;
  const hours = m.startsAt ? (+new Date(m.startsAt) - Date.now()) / 36e5 : 99, gone = (m.xi ?? []).filter((id) => a[id] !== undefined && a[id] !== 0), to = `#match-${m.id}`;
  const names = gone.map((id) => s.members.find((x) => x.id === id)?.name).filter(Boolean);
  const [title, text, label, href]: [string, string, string, string] =
    st === "live" ? ["The match is on", "Keep the score so everyone can follow.", "Open the score", to + "~score"]
    : names.length && runs(s) ? [`${names.join(" and ")} dropped out`, "They are still in your playing XI.", "Change the team", to + "~xi"]
    : m.xi && hours < 3 ? ["Time for the toss", "Your playing XI is ready.", "Do the toss", to + "~toss"]
    : !runs(s) || m.xi ? ["", "", "", ""]
    : !q ? ["Ask who's in", "Your team has not been asked about this match yet.", "Ask the team", to + "~in"]
    : left > 0 && q.open && ins < m.side ? [`${left} ${left === 1 ? "player has" : "players have"} not answered`, `${ins} of ${m.side} are in so far.`, "", ""]
    : ins < m.side ? [`You are ${m.side - ins} short`, `${ins} of ${m.side} are in. Add guest players when you pick the team.`, "Pick the team", to + "~xi"]
    : ["Pick your playing XI", `${ins} players are in. That's enough for a team.`, "Pick the team", to + "~xi"];
  if (!title) return null;
  return <section className="todo"><p>Next step</p><h3>{title}</h3><p>{text}</p>{note}
    {href ? <a className="main" href={href}>{label}</a> : <button className="main" onClick={() => run(backend.remind(q!.id), "Reminder sent.")}>Remind them now</button>}</section>;
}

function Home({ s, backend, asks, act }: { s: State; backend: Backend; asks: number; act: Act }) {
  const admin = runs(s), { won, lost, tied } = s.record, update = useUpdate();
  // a match being played comes first, then the next one
  const matches = s.matches.filter(current).sort((a, b) => Number(stage(b) === "live") - Number(stage(a) === "live") || byStart(a, b));
  const noResult = admin ? s.matches.filter((m) => !m.cancelled && !m.result && !current(m)).slice(0, 2) : [];
  return <>
    <header className="top homehead"><Crest name={s.team.name} us /><div><h1>{s.team.name}</h1>{won + lost + tied > 0 && <p>{won} won, {lost} lost{tied > 0 && `, ${tied} tied`}</p>}</div><a href="#team">{s.members.length} {s.members.length === 1 ? "player" : "players"}</a></header>
    <div className="page">
      {matches[0] ? <Ticket m={matches[0]} s={s} hero /> : <div className="ticket hero none"><Ball /><div className="poster"><div><h2>No match planned</h2><p>{admin ? "Tap + to create the next one." : "You'll get an alert when the captain plans the next one."}</p></div></div></div>}
      {update && (update.apk ? <a className="nudge" href={update.apk} target="_blank" rel="noreferrer"><b>A new version is ready.</b> Tap to download it, then open the file. Your team stays.</a> : <button className="nudge" onClick={() => location.reload()}><b>A new version is ready.</b> Tap to update.</button>)}
      <SetupCard register={() => registerPhone(backend, s.me.id)} />
      {asks > 0 && <a className="nudge" href="#app"><b>{asks === 1 ? "1 new team is" : `${asks} new teams are`} waiting.</b> Tap to approve.</a>}
      {matches[0] && s.me.role !== "player" && <NextStep key={matches[0].id} m={matches[0]} s={s} backend={backend} act={act} />}
      <FirstSteps s={s} />
      {noResult.map((m) => <a key={m.id} className="nudge" href={`#match-${m.id}`}><b>How did it go?</b> Add the result of {m.title}.</a>)}
      {matches.length > 1 && <section><h3>Coming up</h3><div className="rows">{matches.slice(1, 4).map((m) => <Next key={m.id} m={m} s={s} />)}</div>{matches.length > 4 && <a className="btn" href="#matches">See all {matches.length} matches</a>}</section>}
      <Season s={s} />
      <Form s={s} />
      <a className="mates" href="#team"><span>{s.members.slice(0, 5).map((m) => <Shirt key={m.id} m={m} />)}</span><b>{plural(s.members.length, "player")}</b><I n="next" /></a>
    </div>
  </>;
}

function Next({ m, s }: { m: Match; s: State }) {
  const q = s.questions.find((x) => x.id === m.qid);
  return <a className="row" href={`#match-${m.id}`}>{m.startsAt && <DateBlock iso={m.startsAt} />}<span><b>{m.title}</b><small>{m.startsAt && time(m.startsAt)}{m.place && `, ${m.place}`}</small></span>{q && q.mine !== null && <em className="badge">{q.options[q.mine]}</em>}<I n="next" /></a>;
}
/** The player's own numbers. */
function Season({ s }: { s: State }) {
  const me = s.members.find((m) => m.id === s.me.id)!;
  if (!(me.matches + me.runs + me.wickets)) return null;
  return <section><h3>Your cricket</h3><a className="season" href="#me"><Numbers me={me} s={s} />
    {balls(s) && me.matches > 0 && <p>You said In to <b>{me.in} of {me.matches}</b> matches.</p>}</a></section>;
}
/** How the team is doing: the last five results, the last match and the best players. */
function Form({ s }: { s: State }) {
  const done = s.matches.filter((m) => m.result && m.result !== "off" && !m.cancelled).sort((a, b) => -byStart(a, b)), last = done[0], best = (k: "runs" | "wickets") => [...s.members].sort((a, b) => b[k] - a[k])[0];
  if (!last) return null;
  const bat = best("runs"), bowl = best("wickets"), { won, lost, tied } = s.record;
  return <section><h3>Team form</h3><div className="box form"><div className="last5">{done.slice(0, 5).reverse().map((m) => <a key={m.id} href={`#match-${m.id}`} className={m.result!} aria-label={`${m.title}: ${m.result}`}>{m.result === "won" ? "W" : m.result === "lost" ? "L" : "T"}</a>)}<p><b>{Math.round((won / (won + lost + tied)) * 100)}%</b> won</p></div>
    <a className="line" href={`#match-${last.id}`}><span><small>Last match</small>{last.title}<small>{last.score}</small></span><I n="next" /></a>
    {bat.runs > 0 && <div className="line"><Shirt m={bat} /><span><small>Most runs</small>{bat.name}</span><b>{bat.runs}</b></div>}
    {bowl.wickets > 0 && <div className="line"><Shirt m={bowl} /><span><small>Most wickets</small>{bowl.name}</span><b>{bowl.wickets}</b></div>}</div></section>;
}

/* ---------- every alert, in one place ---------- */
function Alerts({ s }: { s: State }) {
  const [show, setShow] = useState<Kind | "all">("all");
  useEffect(() => see(s), [s]);
  const list = s.questions.filter((q) => show === "all" || q.kind === show), open = list.filter((q) => q.open), past = list.filter((q) => !q.open).slice(0, 40);
  const rows = (l: Question[]) => <div className="rows">{l.map((q) => <Row key={q.id} q={q} s={s} />)}</div>;
  return <><header className="top"><h1>Alerts</h1>{runs(s) && <a href="#alert">Send one</a>}</header><div className="page">
    <Seg label="Show" items={[["all", "All"], ["match", "Matches"], ["update", "Updates"], ["money", "Money"], ["other", "Other"]]} value={show} pick={(k) => setShow(k as Kind | "all")} />
    {open.length > 0 && <section><h3>Open now</h3>{rows(open)}</section>}
    {past.length > 0 && <section><h3>Earlier</h3>{rows(past)}</section>}
    {!list.length && <p>{show === "all" ? "No alerts yet. Everything your captain sends will be kept here." : "Nothing here yet."}</p>}</div></>;
}

/* A new team's admin gets a short list until the team is ready. */
function FirstSteps({ s }: { s: State }) {
  if (s.me.role !== "admin" || s.record.won + s.record.lost + s.record.tied > 0) return null;
  const steps: [string, string, boolean][] = [["Add your team's details", "#team-edit", !!(s.team.town || s.team.ground || s.team.about)], ["Invite your players", "#team", s.members.length > 1], ["Choose a captain", "#team", s.members.some(isCap)], ["Choose up to 2 scorers", "#team", s.members.some((m) => m.role === "scorer")], ["Create your first match", "#new", s.matches.length > 0]];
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
  return <><Head back={m ? `match-${m.id}` : "alerts"}>{KINDS[q.kind].label}</Head><div className={`page detail ${q.kind}`}>
    <div className="lead"><h2>{q.title}</h2>{m && <p>For <a href={`#match-${m.id}`}>{m.title}</a></p>}{q.detail && <p>{q.detail}</p>}
      <p><small>{q.by ?? "A captain"}, {when(q.at)}. {q.open ? (q.closesAt ? `Closes ${when(q.closesAt)}` : "Open") : "Closed"}</small></p></div>
    {q.kind === "money" && a && admin && <Paid q={q} s={s} mark={(x, yes) => run(backend.markPaid(q.id, x, yes))} />}
    {q.kind === "money" && admin && <h3>Answers</h3>}
    <Tally q={q} total={s.members.length} />
    {q.open && q.options.length > 1 && <Seg label="Your answer" items={q.options.map((o, i) => [i, o])} value={q.mine} pick={(i) => run(backend.answer(q.id, i), "Answer changed.")} />}
    {q.open && q.mine !== null && q.kind !== "update" && <form className="inline" onSubmit={(e) => { e.preventDefault(); void run(backend.note(q.id, mine), "Note saved."); }}><label>Your note (optional)<input id="note" maxLength={80} value={mine} onChange={(e) => setMine(e.target.value)} /></label><button className="btn">Save</button></form>}
    {note}
    {waiting.length > 0 && q.open && <section><h3>Waiting ({waiting.length})</h3>{people(waiting)}
      {admin && <div className="acts"><button className="main" onClick={() => run(backend.remind(q.id), "Reminder sent.")}>Remind them now</button><a className="btn" target="_blank" rel="noreferrer" href={wa(`${q.title}\nStill waiting for: ${waiting.map((x) => x.name).join(", ")}\nPlease open the ${APP_NAME} app and answer.`)}>Share on WhatsApp</a></div>}</section>}
    {q.kind === "money" && !admin && q.mine === 0 && <p>{q.paid?.includes(s.me.id) ? <b>Paid. Thank you!</b> : "Not marked as paid yet. Your captain ticks it when you pay."}</p>}
    {a && !(q.kind === "money" && admin) && q.options.map((o, i) => { const l = s.members.filter((x) => a[x.id] === i); return l.length > 0 && <section key={i}><h3>{o} ({l.length})</h3>{people(l)}</section>; })}
    {!a && <p>Only captains can see who is contributing.</p>}
    {admin && q.open && <section className="tools">{a && q.kind !== "update" && <AnswerFor q={q} s={s} send={(x, i) => run(backend.answerFor(q.id, x, i), "Saved.")} />}
      <button className="btn" onClick={() => run(backend.close(q.id))}>Close this question</button></section>}
    {admin && <Sure label="Delete this alert" yes="Yes, delete it with all answers" no="Keep it" run={async () => { if (await run(backend.deleteAlert(q.id))) go("alerts"); }} />}
  </div></>;
}

/** A collection for the captain: who has paid, who still has to. */
function Paid({ q, s, mark }: { q: Question; s: State; mark: (member: string, paid: boolean) => void }) {
  const a = q.answers!, paid = q.paid ?? [], due = s.members.filter((x) => a[x.id] === 0 && !paid.includes(x.id)), done = s.members.filter((x) => paid.includes(x.id)), no = s.members.filter((x) => a[x.id] === 1 && !paid.includes(x.id));
  const each = Number(/₹\s?([\d,]+)\s*(?:each|per)/i.exec(q.title)?.[1].replace(/,/g, "") ?? 0), all = done.length + due.length, rs = (n: number) => "₹" + n.toLocaleString("en-IN");
  const row = (x: State["members"][number], on: boolean) => <li key={x.id}><button type="button" aria-pressed={on} onClick={() => mark(x.id, !on)}><Shirt m={x} /><span>{x.name}{q.notes[x.id] && <small>{q.notes[x.id]}</small>}</span><i>{on && <I n="yes" />}</i></button></li>;
  return <>
    <section className="box paid"><h3>{each ? <>{rs(each * done.length)} <small>of {rs(each * all)} collected</small></> : <>{done.length} <small>of {all} paid</small></>}</h3><div className="bar" aria-hidden="true"><i style={{ width: `${all ? (done.length / all) * 100 : 0}%` }} /></div>
      <p>Tap a player when they pay.</p><ul>{due.map((x) => row(x, false))}{done.map((x) => row(x, true))}</ul>{!all && <p>Nobody is contributing yet.</p>}
      {due.length > 0 && <a className="btn" target="_blank" rel="noreferrer" href={wa(`${q.title}\nStill to pay: ${due.map((x) => x.name).join(", ")}`)}>Remind on WhatsApp</a>}</section>
    {no.length > 0 && <section><h3>{q.options[1]} ({no.length})</h3><ul className="people">{no.map((x) => <li key={x.id}><Shirt m={x} /><span>{x.name}{q.notes[x.id] && <small>{q.notes[x.id]}</small>}</span></li>)}</ul></section>}</>;
}
