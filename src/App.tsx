import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { APK_URL, APP_NAME } from "./config";
import { AnswerFor, Matches, Me, PickSquad, ResultForm, Team } from "./screens";
import { clearAlert, isAndroidApp, isAndroidBrowser, isDemo, isInstalled, isIphone, onAlert, openSetup, registerPhone, ring, setupStatus, stopRing, takeLaunch, type Setup } from "./phone";
import type { Backend, Draft, Kind, MatchEdit, Question, State } from "./types";
import { Badge, Ball, COLORS, count, DateBlock, future, go, Head, I, KINDS, live, msg, Row, Seg, Shirt, Sure, Tally, Ticket, time, useDo, wa, when, type Act, type Icon } from "./ui";

const store = { get: () => { try { const s = JSON.parse(localStorage.getItem("tc-state") || "null") as State | null; return s?.record ? s : undefined; } catch { return undefined; } },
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
  const q = /^(q|edit)-/.test(route) ? state.questions.find((x) => route.endsWith("-" + x.id)) : undefined;
  const p = { s: state, backend, act };
  const tabs: [string, string, Icon][] = [["", "Home", "home"], ["matches", "Matches", "list"], ["team", "Team", "team"], ["me", "Me", "me"]];
  const tab = q ? "-" : tabs.some(([r]) => r === route) ? route : route === "ask" && admin ? "-" : "";
  const link = ([r, label, icon]: [string, string, Icon]) => <a key={r} href={`#${r}`} aria-current={tab === r ? "page" : undefined}><I n={icon} />{label}</a>;
  return (
    <main className="app">
      {error && <p className="banner" role="alert">{error}</p>}
      {q && route.startsWith("edit-") && admin ? <Edit q={q} send={async (m) => { await act(backend.editMatch(q.id, m)); go("q-" + q.id); }} />
        : q ? <Detail key={q.id} q={q} {...p} />
        : route === "matches" ? <Matches s={state} />
        : route === "team" ? <Team {...p} />
        : route === "me" ? <Me {...p} />
        : route === "ask" && admin ? <Ask send={async (d) => { await act(backend.ask(d)); go(); }} />
        : <Home s={state} backend={backend} />}
      {toast && <p className="toast" role="status">{toast}</p>}
      <nav className="tabs" aria-label="Main">{tabs.slice(0, 2).map(link)}
        {admin && <a className="ask" href="#ask" aria-label="Ask the team"><I n="plus" /></a>}
        {tabs.slice(2).map(link)}</nav>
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
  const now = s.questions.filter(live);
  const matches = now.filter((q) => q.kind === "match").sort((a, b) => +new Date(a.startsAt ?? a.at) - +new Date(b.startsAt ?? b.at));
  const rest = now.filter((q) => q.kind !== "match");
  const admin = s.me.role === "admin";
  const noResult = admin ? s.questions.filter((q) => q.kind === "match" && !q.cancelled && !q.result && q.startsAt && !future(q.startsAt)).slice(0, 2) : [];
  const { won, lost, tied } = s.record;
  return <>
    <header className="top"><div><h1>{s.team.name}</h1>{won + lost + tied > 0 && <p>{won} won, {lost} lost{tied > 0 && `, ${tied} tied`}</p>}</div><a href="#team">{s.members.length} {s.members.length === 1 ? "player" : "players"}</a></header>
    <div className="page">
      <SetupCard register={() => registerPhone(backend, s.me.id)} />
      {matches[0] ? <Ticket q={matches[0]} s={s} hero /> : <div className="ticket hero none"><Ball /><div className="fixture"><div><h2>No match planned</h2><p>{admin ? "Tap + to ask the team about the next one." : "You'll get an alert when the captain asks about the next one."}</p></div></div></div>}
      {matches.slice(1).map((q) => <Ticket key={q.id} q={q} s={s} />)}
      {noResult.map((q) => <a key={q.id} className="nudge" href={`#q-${q.id}`}><b>How did it go?</b> Add the result of {q.title}.</a>)}
      {rest.length > 0 && <section><h3>Also open</h3><div className="rows">{rest.map((q) => <Row key={q.id} q={q} s={s} />)}</div></section>}
      {(() => { const past = s.questions.filter((q) => !live(q) && q.kind !== "match").slice(0, 8); return past.length > 0 && <section><h3>Earlier</h3><div className="rows">{past.map((q) => <Row key={q.id} q={q} s={s} />)}</div></section>; })()}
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

/* ---------- one question ---------- */
const stamp = (iso: string, plus = 0) => new Date(+new Date(iso) + plus).toISOString().replace(/[-:]|\.\d+/g, "");
function Detail({ q, s, backend, act }: { q: Question; s: State; backend: Backend; act: Act }) {
  const { note, run } = useDo(act);
  const [mine, setMine] = useState(q.notes[s.me.id] ?? "");
  const admin = s.me.role === "admin", a = q.answers, match = q.kind === "match";
  const waiting = a ? s.members.filter((m) => a[m.id] === undefined) : [];
  const ahead = !q.startsAt || future(q.startsAt);
  const squad = q.squad?.map((id) => s.members.find((m) => m.id === id)).filter((m) => !!m) ?? [];
  const people = (list: State["members"]) => <ul className="people">{list.map((m) => <li key={m.id}><Shirt m={m} /><span>{m.name}{q.notes[m.id] && <small>{q.notes[m.id]}</small>}</span></li>)}</ul>;
  return <><Head back={match && !live(q) ? "matches" : ""}>{KINDS[q.kind].label}</Head><div className={`page detail ${q.kind}`}>
    <div className="lead"><h2>{q.title}</h2><Badge q={q} />
      {q.startsAt && <div className="fixture"><DateBlock iso={q.startsAt} /><p><b>{time(q.startsAt)}</b>{q.place && <><br /><a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q.place)}`}><I n="pin" />{q.place}</a></>}</p></div>}
      {q.score && <p className="score">{q.score}</p>}
      {q.detail && <p>{q.detail}</p>}
      <p><small>{q.by ?? "A captain"}, {when(q.at)}. {q.open ? (q.closesAt ? `Answers close ${when(q.closesAt)}` : "Open") : q.cancelled ? "Cancelled" : "Answers closed"}</small></p></div>
    <Tally q={q} total={s.members.length} />
    {q.open && q.options.length > 1 && <Seg label="Your answer" items={q.options.map((o, i) => [i, o])} value={q.mine} pick={(i) => run(backend.answer(q.id, i), "Answer changed.")} />}
    {q.open && q.mine !== null && q.kind !== "update" && <form className="inline" onSubmit={(e) => { e.preventDefault(); void run(backend.note(q.id, mine), "Note saved."); }}><label>Your note (optional)<input id="note" maxLength={80} placeholder="Coming 10 minutes late" value={mine} onChange={(e) => setMine(e.target.value)} /></label><button className="btn">Save</button></form>}
    {note}
    {admin && match && !q.cancelled && !ahead && <ResultForm q={q} save={(r, score) => run(backend.result(q.id, r, score), "Result saved.")} />}
    {squad.length > 0 && !q.cancelled && <section className="squad"><h3>Playing XI</h3><ol>{squad.map((m) => <li key={m.id}><Shirt m={m} /><span>{m.name}<small>{a?.[m.id] !== 0 ? <b>Dropped out</b> : m.skill}</small></span></li>)}</ol>
      <a className="btn" target="_blank" rel="noreferrer" href={wa(`Playing XI: ${q.title}\n${q.startsAt ? when(q.startsAt) : ""}${q.place ? `, ${q.place}` : ""}\n\n${squad.map((m, i) => `${i + 1}. ${m.name}`).join("\n")}`)}>Share the XI on WhatsApp</a></section>}
    {match && ahead && !q.cancelled && q.startsAt && <a className="btn" target="_blank" rel="noreferrer" href={`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`${s.team.name}: ${q.title}`)}&dates=${stamp(q.startsAt)}/${stamp(q.startsAt, 108e5)}&location=${encodeURIComponent(q.place)}`}>Add to Google Calendar</a>}
    {admin && match && !q.cancelled && ahead && <PickSquad key={String(q.squad)} q={q} s={s} send={(ids) => run(backend.announce(q.id, ids), "Playing XI sent to everyone.")} />}
    {waiting.length > 0 && q.open && <section><h3>Waiting ({waiting.length})</h3>{people(waiting)}
      {admin && <div className="acts"><button className="main" onClick={() => run(backend.remind(q.id), "Reminder sent.")}>Remind them now</button><a className="btn" target="_blank" rel="noreferrer" href={wa(`${q.title}\nStill waiting for: ${waiting.map((m) => m.name).join(", ")}\nPlease open the ${APP_NAME} app and answer.`)}>Share on WhatsApp</a></div>}</section>}
    {a && q.options.map((o, i) => { const l = s.members.filter((m) => a[m.id] === i); return l.length > 0 && <section key={i}><h3>{o} ({l.length})</h3>{people(l)}</section>; })}
    {!a && <p>Only captains can see who is contributing.</p>}
    {admin && <section className="tools">
      {a && q.open && q.kind !== "update" && <AnswerFor q={q} s={s} send={(m, i) => run(backend.answerFor(q.id, m, i), "Saved.")} />}
      {match && !q.cancelled && ahead && <a className="btn" href={`#edit-${q.id}`}>Change time, ground or details</a>}
      {q.open && <button className="btn" onClick={() => run(backend.close(q.id))}>{match ? "Stop taking answers" : "Close this question"}</button>}
      {match && !q.cancelled && ahead && <Sure label="Cancel this match" yes="Yes, cancel and tell everyone" no="Keep the match" run={() => run(backend.cancel(q.id), "Cancelled. Everyone has been told.")} />}</section>}
  </div></>;
}

/* ---------- ask, and change a match ---------- */
const local = (iso: string) => { const d = new Date(iso); return new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
function Edit({ q, send }: { q: Question; send: (m: MatchEdit) => Promise<void> }) {
  const [title, setTitle] = useState(q.title), [starts, setStarts] = useState(q.startsAt ? local(q.startsAt) : ""), [place, setPlace] = useState(q.place), [detail, setDetail] = useState(q.detail), [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setError(""); try { await send({ title, detail, startsAt: new Date(starts).toISOString(), place, again }); } catch (x) { setError(msg(x)); setBusy(false); } };
  return <><Head back={"q-" + q.id}>Change the match</Head><form className="page" onSubmit={submit}>
    <label>Match<input id="edit-title" required minLength={2} maxLength={90} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
    <label>Match starts<input id="edit-starts" type="datetime-local" required value={starts} onChange={(e) => setStarts(e.target.value)} /></label>
    <label>Ground (optional)<input id="edit-place" maxLength={80} value={place} onChange={(e) => setPlace(e.target.value)} /></label>
    <label>Details (optional)<textarea id="edit-detail" rows={3} maxLength={400} value={detail} onChange={(e) => setDetail(e.target.value)} /></label>
    <label className="tick"><input type="checkbox" id="edit-again" checked={again} onChange={(e) => setAgain(e.target.checked)} />Ask everyone again</label>
    <p><small>{again ? "Clears every answer and the playing XI, then asks the whole team again." : "Answers stay. Everyone gets an update with the new time and ground."}</small></p>
    {error && <p role="alert">{error}</p>}
    <button className="main" disabled={busy}>{busy ? "Saving…" : "Save and tell everyone"}</button>
  </form></>;
}
function Ask({ send }: { send: (d: Draft) => Promise<void> }) {
  const [kind, setKind] = useState<Kind>("match");
  const [title, setTitle] = useState(""); const [detail, setDetail] = useState("");
  const [own, setOwn] = useState(["Yes", "No"]); const [by, setBy] = useState(""); const [remind, setRemind] = useState(60);
  const [starts, setStarts] = useState(""); const [place, setPlace] = useState(() => { try { return localStorage.getItem("tc-ground") ?? ""; } catch { return ""; } }); const [unsure, setUnsure] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const match = kind === "match";
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      await send({ kind, title: title.trim(), detail: detail.trim(), remind, closesAt: by ? new Date(by).toISOString() : null,
        options: kind === "other" ? own.map((o) => o.trim()).filter(Boolean) : match && unsure ? [...KINDS.match.options, "Not sure yet"] : KINDS[kind].options,
        startsAt: match && starts ? new Date(starts).toISOString() : null, place: match ? place.trim() : "" });
      if (match) try { localStorage.setItem("tc-ground", place.trim()); } catch { /* private mode */ }
    } catch (x) { setError(msg(x)); setBusy(false); }
  };
  return <><Head>Ask the team</Head><form className="page" onSubmit={submit}>
    <Seg cls="kinds" label="Type" items={(Object.keys(KINDS) as Kind[]).map((k) => [k, <><I n={KINDS[k].icon} />{KINDS[k].label}</>])} value={kind} pick={setKind} />
    <label>{kind === "update" ? "Update" : match ? "Match" : "Question"}<input id="ask-title" required minLength={2} maxLength={90} value={title} placeholder={KINDS[kind].hint} onChange={(e) => setTitle(e.target.value)} /></label>
    {match && <><label>Match starts<input id="ask-starts" type="datetime-local" required value={starts} onChange={(e) => setStarts(e.target.value)} /></label>
      <label>Ground (optional)<input id="ask-place" maxLength={80} value={place} onChange={(e) => setPlace(e.target.value)} /></label></>}
    <label>Details (optional)<textarea id="ask-detail" rows={3} maxLength={400} value={detail} onChange={(e) => setDetail(e.target.value)} /></label>
    {kind === "other" ? <fieldset><legend>Answers they can pick</legend>{own.map((o, i) => <input key={i} id={`ask-o${i}`} aria-label={`Answer ${i + 1}`} required={i < 2} maxLength={30} value={o} onChange={(e) => setOwn(own.map((x, j) => (j === i ? e.target.value : x)))} />)}
      {own.length < 4 && <button type="button" className="link" onClick={() => setOwn([...own, ""])}>Add an answer</button>}</fieldset>
      : <p>They tap: <b>{KINDS[kind].options.join(" or ")}</b></p>}
    {match && <label className="tick"><input type="checkbox" id="ask-unsure" checked={unsure} onChange={(e) => setUnsure(e.target.checked)} />Also allow "Not sure yet"</label>}
    <label>{match ? "Answer by (optional, or until the match starts)" : "Answer by (optional)"}<input id="ask-by" type="datetime-local" value={by} onChange={(e) => setBy(e.target.value)} /></label>
    <label>Remind until they answer<select id="ask-remind" value={remind} onChange={(e) => setRemind(+e.target.value)}><option value={30}>Every 30 minutes</option><option value={60}>Every hour</option><option value={180}>Every 3 hours</option><option value={0}>No reminders</option></select></label>
    {error && <p role="alert">{error}</p>}
    <button className="main" disabled={busy}>{busy ? "Sending…" : "Send to everyone"}</button>
  </form></>;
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
