import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { APK_URL, APP_NAME } from "./config";
import { clearAlert, isAndroidApp, isAndroidBrowser, isDemo, isInstalled, isIphone, onAlert, openSetup, registerPhone, ring, setupStatus, stopRing, takeLaunch, type Setup } from "./phone";
import type { Backend, Draft, Kind, Question, State } from "./types";

const KINDS: Record<Kind, { label: string; options: string[]; hint: string }> = {
  match: { label: "Match", options: ["In", "Out"], hint: "Match vs Royals CC" },
  money: { label: "Collection", options: ["I'm contributing", "Not this time"], hint: "New match balls: ₹200 each" },
  update: { label: "Update", options: ["Got it"], hint: "Net practice moved to 5:30 pm" },
  other: { label: "Other", options: ["Yes", "No"], hint: "Team dinner on Saturday?" },
};
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
const go = (hash = "") => { location.hash = hash; };
const store = { get: () => { try { return JSON.parse(localStorage.getItem("tc-state") || "null") as State | null; } catch { return null; } },
  set: (s: State | null) => { try { localStorage.setItem("tc-state", JSON.stringify(s)); } catch { /* private mode */ } } };

export function App({ backend }: { backend: Backend }) {
  const [state, setState] = useState<State | null | undefined>(() => (isDemo ? undefined : store.get() ?? undefined));
  const [error, setError] = useState("");
  const [route, setRoute] = useState(location.hash.slice(1));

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
    const nav = () => { setRoute(location.hash.slice(1)); };
    void wake(); onAlert(wake); backend.onChange?.(refresh);
    addEventListener("hashchange", nav); document.addEventListener("visibilitychange", visible);
    const t = setInterval(() => { if (!document.hidden && !isDemo) void refresh(); }, 15000);
    return () => { clearInterval(t); removeEventListener("hashchange", nav); document.removeEventListener("visibilitychange", visible); };
  }, [backend, refresh, wake]);

  const myId = state?.me.id;
  useEffect(() => { if (myId) registerPhone(backend, myId).catch((e) => console.warn("push setup", e)); }, [myId, backend]);

  const waiting = state?.questions.filter((q) => q.open && q.mine === null).reverse() ?? [];
  const blocked = waiting.length > 0;
  // Ring when a new question arrives while the app is open, but not for ones already waiting at start.
  const known = useRef<Set<string>>(undefined);
  useEffect(() => {
    if (!state) return;
    const fresh = waiting.some((q) => known.current && !known.current.has(q.id) && q.by !== state.me.name);
    known.current = new Set(state.questions.map((q) => q.id));
    if (fresh && !document.hidden) ring();
  }, [state]);
  // Android back button: does nothing while a question is waiting.
  useEffect(() => { (window as { tcBack?: () => boolean }).tcBack = () => { if (!blocked && !location.hash.slice(1)) return false; if (!blocked) go(); return true; }; }, [blocked]);

  if (state === undefined) return <main className="app"><div className="page">{error ? <><p role="alert">{error}</p><button className="main" onClick={refresh}>Try again</button></> : <p>Loading…</p>}</div></main>;
  if (state === null) return <main className="app"><Join backend={backend} act={act} /></main>;
  if (blocked) return <Block key={waiting[0].id} q={waiting[0]} left={waiting.length} send={async (pick) => {
    stopRing(); await act(backend.answer(waiting[0].id, pick)); clearAlert(waiting[0].id).catch(() => {});
  }} />;

  const admin = state.me.role === "admin";
  const q = route.startsWith("q-") ? state.questions.find((x) => "q-" + x.id === route) : undefined;
  return (
    <main className="app">
      {error && <p className="banner" role="alert">{error}</p>}
      {q ? <Detail q={q} s={state} backend={backend} act={act} />
        : route === "team" ? <Team s={state} backend={backend} act={act} />
        : route === "ask" && admin ? <Ask send={async (d) => { await act(backend.ask(d)); go(); }} />
        : <Home s={state} backend={backend} />}
    </main>
  );
}

/* ---------- the screen that waits for an answer ---------- */
function Ball() {
  return <svg className="ball" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="98" />
    <g fill="none"><path className="seam" d="M62 9C104 62 104 138 62 191M84 3c42 58 42 136 0 194" /><path className="stitch" d="M50 14c42 54 42 118 0 172M97 1c42 60 42 138 0 198" /></g></svg>;
}
function Block({ q, left, send }: { q: Question; left: number; send: (n: number) => Promise<void> }) {
  const [busy, setBusy] = useState(-1);
  const [error, setError] = useState("");
  const pick = async (i: number) => { setBusy(i); setError(""); try { await send(i); } catch (e) { setError(msg(e)); setBusy(-1); } };
  return (
    <main className={`app block ${q.kind}`}>
      <Ball />
      <div className="say">
        <p className="who">{q.by ?? "Your captain"} {q.kind === "update" ? "says" : "asks"}{left > 1 && `, 1 of ${left}`}</p>
        <h1>{q.title}</h1>
        {q.detail && <p>{q.detail}</p>}
        {q.startsAt && <p className="by">{when(q.startsAt)}{q.place && <><br />{q.place}</>}</p>}
        {q.closesAt && q.closesAt !== q.startsAt && <p className="by">Answer by {when(q.closesAt)}</p>}
      </div>
      <div className={"picks" + (q.options.length === 2 && q.options.every((o) => o.length < 9) ? " two" : "")}>
        {error && <p role="alert">{error}</p>}
        {q.options.map((o, i) => <button key={i} disabled={busy >= 0} onClick={() => pick(i)}>{busy === i ? "Saving…" : o}</button>)}
        <small>{q.options.length > 1 ? "You can change this later, until it closes." : "Tap to let the team know you saw this."}</small>
      </div>
    </main>
  );
}

/* ---------- home ---------- */
function Tally({ q, total }: { q: Question; total: number }) {
  const n = q.options.map((_, i) => (q.answers ? Object.values(q.answers).filter((a) => a === i).length : 0));
  const wait = Math.max(0, total - q.answered);
  if (!q.answers) return <p className="tally">{q.answered} of {total} answered. You said: {q.mine === null ? "nothing yet" : q.options[q.mine]}</p>;
  return <>
    {q.kind === "match" ? <div className="eleven" role="img" aria-label={`${n[0]} of 11 players in`}>{Array.from({ length: 11 }, (_, i) => <i key={i} className={i < n[0] ? "on" : ""} />)}</div>
      : <div className="bar" aria-hidden="true">{n.map((c, i) => <i key={i} style={{ width: `${(c / Math.max(total, 1)) * 100}%` }} />)}</div>}
    <p className="tally">{q.options.map((o, i) => <span key={i}><b>{n[i]}</b> {o}</span>)}{q.open && <span><b>{wait}</b> waiting</span>}</p>
  </>;
}
function Home({ s, backend }: { s: State; backend: Backend }) {
  // A match stays on top until it starts, even after answers close.
  const live = (q: Question) => q.open || (!q.cancelled && !!q.startsAt && +new Date(q.startsAt) > Date.now());
  const open = s.questions.filter(live), past = s.questions.filter((q) => !live(q));
  const card = (q: Question) => <a key={q.id} className={`card ${q.kind}`} href={`#q-${q.id}`}>
    <span className="kind">{KINDS[q.kind].label}</span><h2>{q.title}</h2>{q.startsAt && <p>{when(q.startsAt)}{q.place && `, ${q.place}`}</p>}<Tally q={q} total={s.members.length} /></a>;
  return <>
    <header className="top"><h1>{s.team.name}</h1><a href="#team">{s.members.length} {s.members.length === 1 ? "player" : "players"}</a></header>
    <div className="page">
      <SetupCard register={() => registerPhone(backend, s.me.id)} />
      {open.map(card)}
      {!open.length && <div className="empty"><h2>Nothing to answer</h2><p>{s.me.role === "admin" ? "Ask the team about the next match." : "You'll get an alert when the captain asks something."}</p></div>}
      {past.length > 0 && <><h3>Closed</h3><ul className="rows">{past.map((q) => <li key={q.id}><a href={`#q-${q.id}`}>{q.title}<small>{q.cancelled ? "Cancelled" : when(q.startsAt ?? q.at)}</small></a></li>)}</ul></>}
    </div>
    {s.me.role === "admin" && <div className="dock"><a className="main" href="#ask">Ask the team</a></div>}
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
    <ul className="rows">{todo.map(([k, label]) => <li key={k}>{label}<button onClick={async () => { try { await openSetup(k); await register(); setError(""); } catch (e) { setError(msg(e)); } load(); }}>Allow</button></li>)}</ul>
    {isAndroidApp && <p><small>On Xiaomi, Vivo, Oppo and Realme phones, also turn on Autostart. <button className="link" onClick={() => openSetup("app")}>Open app settings</button></small></p>}
    {error && <p role="alert">{error}</p>}</section>;
}

/* ---------- one question ---------- */
type Act = (p: Promise<void>) => Promise<void>;
function useDo(act: Act) {
  const [error, setError] = useState(""); const [done, setDone] = useState("");
  return { note: error ? <p role="alert">{error}</p> : done ? <p role="status">{done}</p> : null,
    run: async (p: Promise<void>, ok = "") => { setError(""); setDone(""); try { await act(p); setDone(ok); } catch (e) { setError(msg(e)); } } };
}
const Head = ({ children }: { children: ReactNode }) => <header className="top"><a href="#" aria-label="Back">‹ Back</a><h1>{children}</h1></header>;

function Detail({ q, s, backend, act }: { q: Question; s: State; backend: Backend; act: Act }) {
  const { note, run } = useDo(act);
  const [sure, setSure] = useState(false);
  const admin = s.me.role === "admin", a = q.answers;
  const live = !q.startsAt || +new Date(q.startsAt) > Date.now();
  const waiting = a ? s.members.filter((m) => a[m.id] === undefined) : [];
  const text = `${q.title}\nStill waiting for: ${waiting.map((m) => m.name).join(", ")}\nPlease open the ${APP_NAME} app and answer.`;
  return <><Head>{KINDS[q.kind].label}</Head><div className={`page detail ${q.kind}`}>
    <h2 className="big">{q.title}</h2>
    {q.startsAt && <p><b>{when(q.startsAt)}</b>{q.place && <><br /><a className="map" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q.place)}`}>{q.place}</a></>}</p>}
    {q.detail && <p>{q.detail}</p>}
    <p><small>{q.by ?? "A captain"}, {when(q.at)}. {q.open ? (q.closesAt ? `Closes ${when(q.closesAt)}` : "Open") : q.cancelled ? "Cancelled" : "Closed"}</small></p>
    {q.squad && !q.cancelled && <section className="squad"><h3>Playing XI</h3><ol>{q.squad.map((id) => { const m = s.members.find((x) => x.id === id); return m && <li key={id}>{m.name}{a?.[id] !== 0 && <b> dropped out</b>}</li>; })}</ol></section>}
    <Tally q={q} total={s.members.length} />
    {q.open && q.options.length > 1 && <div className="seg" role="group" aria-label="Your answer">{q.options.map((o, i) => <button key={i} aria-pressed={q.mine === i} onClick={() => run(backend.answer(q.id, i), "Answer changed.")}>{o}</button>)}</div>}
    {note}
    {a && waiting.length > 0 && q.open && <section><h3>Waiting ({waiting.length})</h3><p>{waiting.map((m) => m.name).join(", ")}</p>
      {admin && <div className="acts"><button className="main" onClick={() => run(backend.remind(q.id), "Reminder sent.")}>Remind them now</button><a className="btn" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(text)}`}>Share on WhatsApp</a></div>}</section>}
    {a && q.options.map((o, i) => { const l = s.members.filter((m) => a[m.id] === i); return l.length > 0 && <section key={i}><h3>{o} ({l.length})</h3><p>{l.map((m) => m.name).join(", ")}</p></section>; })}
    {admin && q.kind === "match" && !q.cancelled && (!q.startsAt || +new Date(q.startsAt) > Date.now()) && <PickSquad key={String(q.squad)} q={q} s={s} send={(ids) => run(backend.announce(q.id, ids), "Playing XI sent to everyone.")} />}
    {admin && a && q.open && q.kind !== "update" && <AnswerFor q={q} s={s} send={(m, i) => run(backend.answerFor(q.id, m, i), "Saved.")} />}
    {!a && <p>Only captains can see who is contributing.</p>}
    {admin && q.open && <button className="btn" onClick={() => run(backend.close(q.id))}>{q.kind === "match" ? "Stop taking answers" : "Close this question"}</button>}
    {admin && q.kind === "match" && !q.cancelled && live && (sure
      ? <div className="acts"><button className="main" onClick={() => run(backend.cancel(q.id), "Cancelled. Everyone has been told.")}>Yes, cancel and tell everyone</button><button className="btn" onClick={() => setSure(false)}>Keep the match</button></div>
      : <button className="btn" onClick={() => setSure(true)}>Cancel this match</button>)}
  </div></>;
}

function PickSquad({ q, s, send }: { q: Question; s: State; send: (ids: string[]) => void }) {
  const available = s.members.filter((m) => q.answers?.[m.id] === 0);
  const [ids, setIds] = useState(q.squad ?? []);
  const picked = ids.filter((id) => available.some((m) => m.id === id));
  if (!available.length) return null;
  return <details><summary>{q.squad ? "Change the playing XI" : "Pick the playing XI"}</summary>
    <div className="checks">{available.map((m) => <label key={m.id}><input type="checkbox" id={`xi-${m.id}`} checked={picked.includes(m.id)} disabled={picked.length >= 12 && !picked.includes(m.id)}
      onChange={(e) => setIds(e.target.checked ? [...picked, m.id] : picked.filter((x) => x !== m.id))} />{m.name}</label>)}</div>
    <button className="main" disabled={!picked.length} onClick={() => send(picked)}>Announce {picked.length} {picked.length === 1 ? "player" : "players"}</button>
    <p><small>You can pick up to 12, to include a twelfth man.</small></p></details>;
}
function AnswerFor({ q, s, send }: { q: Question; s: State; send: (member: string, pick: number) => void }) {
  const [who, setWho] = useState("");
  return <details><summary>Answer for a player</summary><p>Use this when someone phones you instead.</p>
    <select id="for-who" aria-label="Player" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose a player</option>{s.members.map((m) => <option key={m.id} value={m.id}>{m.name}{q.answers?.[m.id] !== undefined ? ` (${q.options[q.answers[m.id]]})` : ""}</option>)}</select>
    <div className="acts">{q.options.map((o, i) => <button key={i} className="btn" disabled={!who} onClick={() => { send(who, i); setWho(""); }}>{o}</button>)}</div></details>;
}

/* ---------- ask ---------- */
function Ask({ send }: { send: (d: Draft) => Promise<void> }) {
  const [kind, setKind] = useState<Kind>("match");
  const [title, setTitle] = useState(""); const [detail, setDetail] = useState("");
  const [own, setOwn] = useState(["Yes", "No"]); const [by, setBy] = useState(""); const [remind, setRemind] = useState(60);
  const [starts, setStarts] = useState(""); const [place, setPlace] = useState(""); const [unsure, setUnsure] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const match = kind === "match";
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      await send({ kind, title: title.trim(), detail: detail.trim(), remind, closesAt: by ? new Date(by).toISOString() : null,
        options: kind === "other" ? own.map((o) => o.trim()).filter(Boolean) : match && unsure ? [...KINDS.match.options, "Not sure yet"] : KINDS[kind].options,
        startsAt: match && starts ? new Date(starts).toISOString() : null, place: match ? place.trim() : "" });
    } catch (x) { setError(msg(x)); setBusy(false); }
  };
  return <><Head>Ask the team</Head><form className="page" onSubmit={submit}>
    <div className="seg four" role="group" aria-label="Type">{(Object.keys(KINDS) as Kind[]).map((k) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{KINDS[k].label}</button>)}</div>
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

/* ---------- team ---------- */
function Team({ s, backend, act }: { s: State; backend: Backend; act: Act }) {
  const { note, run } = useDo(act);
  const [sure, setSure] = useState("");
  const admin = s.me.role === "admin";
  const link = isDemo ? "" : APK_URL ? `\nAndroid app: ${APK_URL}` : "";
  return <><Head>{s.team.name}</Head><div className="page">
    <section className="code"><p>Team code</p><strong>{s.team.code}</strong>
      <div className="acts"><a className="btn" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Join the ${s.team.name} app.${link}\nTeam code: ${s.team.code}`)}`}>Invite on WhatsApp</a>
        {admin && <button className="btn" onClick={() => run(backend.newCode(), "New code made. The old one no longer works.")}>Change code</button>}</div></section>
    {note}
    <ul className="rows">{s.members.map((m) => <li key={m.id}><span>{m.name}{m.id === s.me.id && " (you)"}{m.role === "admin" && <small>Captain</small>}</span>
      {admin && m.id !== s.me.id && <span className="acts">{sure === m.id
        ? <><button className="danger" onClick={() => run(backend.remove(m.id))}>Remove {m.name}</button><button onClick={() => setSure("")}>Keep</button></>
        : <><button onClick={() => run(backend.setRole(m.id, m.role === "admin" ? "player" : "admin"))}>{m.role === "admin" ? "Make player" : "Make captain"}</button><button aria-label={`Remove ${m.name}`} onClick={() => setSure(m.id)}>Remove</button></>}</span>}</li>)}</ul>
    <Me s={s} backend={backend} act={act} />
  </div></>;
}
function Me({ s, backend, act }: { s: State; backend: Backend; act: Act }) {
  const { note, run } = useDo(act);
  const [name, setName] = useState(s.me.name); const [sure, setSure] = useState(false);
  return <details><summary>Your name, or leave the team</summary>
    <form onSubmit={(e) => { e.preventDefault(); void run(backend.rename(name), "Name saved."); }}><label>Your name<input id="me-name" required minLength={2} maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /></label><button className="btn">Save name</button></form>
    {sure ? <div className="acts"><button className="main" onClick={() => run(backend.leave())}>Yes, leave the team</button><button className="btn" onClick={() => setSure(false)}>Stay</button></div> : <button className="btn" onClick={() => setSure(true)}>Leave the team</button>}
    {note}</details>;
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
  // On iPhone, alerts only work from the Home Screen, and its login is separate from Safari's.
  if (isIphone && !isInstalled) return <><header className="hero"><Ball /><h1>{APP_NAME}</h1></header><div className="page"><h2>Add this to your Home Screen</h2>
    <ol><li>Open this page in Safari.</li><li>Tap Share.</li><li>Choose Add to Home Screen.</li><li>Open {APP_NAME} from your Home Screen and join there.</li></ol></div></>;
  return <><header className="hero"><Ball /><h1>{APP_NAME}</h1></header><form className="page" onSubmit={submit}>
    {isAndroidBrowser && APK_URL && <a className="btn" href={APK_URL}>Get the Android app for full-screen alerts</a>}
    <div className="seg" role="group" aria-label="Start"><button type="button" aria-pressed={!create} onClick={() => { setCreate(false); setTeam(""); }}>Join a team</button><button type="button" aria-pressed={create} onClick={() => { setCreate(true); setTeam(APP_NAME); }}>Create a team</button></div>
    <label>{create ? "Team name" : "Team code"}<input id="join-team" required minLength={2} maxLength={create ? 40 : 10} autoCapitalize={create ? "words" : "characters"} autoComplete="off" value={team} onChange={(e) => setTeam(e.target.value)} /></label>
    <label>Your name<input id="join-name" required minLength={2} maxLength={30} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
    {error && <p role="alert">{error}</p>}
    <button className="main" disabled={busy}>{busy ? "One moment…" : create ? "Create team" : "Join team"}</button>
  </form></>;
}
