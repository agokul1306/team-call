import { APP_NAME } from "./config";
import { useState, type CSSProperties, type ReactNode } from "react";
import { overs } from "./engine";
import { useWeather } from "./weather";
import type { Color, Kind, Match, Member, Question, State } from "./types";

export const KINDS: Record<Kind, { label: string; options: string[]; hint: string; icon: Icon }> = {
  match: { label: "Match", options: ["In", "Out"], hint: "Match vs Royals CC", icon: "bat" },
  money: { label: "Collection", options: ["I'm contributing", "Not this time"], hint: "New match balls: ₹200 each", icon: "coin" },
  update: { label: "Update", options: ["Got it"], hint: "Net practice moved to 5:30 pm", icon: "horn" },
  other: { label: "Other", options: ["Yes", "No"], hint: "Team dinner on Saturday?", icon: "ask" },
};
export const COLORS: Record<Color, string> = { cherry: "#a80f28", royal: "#17439b", green: "#0e6340", orange: "#b4470c", purple: "#5f2a9a", black: "#26262b" };

const PATHS = {
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z", list: "M5 5h14v15H5zM5 10h14M9 3v4M15 3v4", team: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.700 3.500 5.500",
  me: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c.6-4.500 3.500-7 8-7s7.400 2.500 8 7", plus: "M12 5v14M5 12h14", back: "M15 5l-7 7 7 7", yes: "M5 13l4.500 4.500L19 7", no: "M6 6l12 12M18 6 6 18",
  bat: "M20.500 3.500 17 7M12.500 6.500l5 5-7.700 7.700a2.500 2.500 0 0 1-3.500 0L4.800 17.700a2.500 2.500 0 0 1 0-3.500zM19 20.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", coin: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 8h6M9 11h6M9 8c5 0 5 6 0 6l4.500 4", horn: "M4 10v4h3l9 4V6L7 10zM19 9.500c1 1.500 1 3.500 0 5M8 14.500 9.500 20",
  ask: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500c.3-3 5-2.800 5 0 0 1.800-2.500 2-2.500 4M12 16.700v.1", pin: "M12 21c4.500-5 6.500-8 6.500-11a6.500 6.500 0 0 0-13 0c0 3 2 6 6.500 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", next: "M9 5l7 7-7 7", bell: "M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2H4.500zM10 21h4M12 5V3",
} as const;
export type Icon = keyof typeof PATHS;
export const I = ({ n }: { n: Icon }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[n]} /></svg>;

export const Ball = () => <svg className="ball" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="98" />
  <g fill="none" strokeLinecap="round"><path d="M91 10v180M109 10v180M63 28h12M63 52h12M63 76h12M63 100h12M63 124h12M63 148h12M63 172h12M125 28h12M125 52h12M125 76h12M125 100h12M125 124h12M125 148h12M125 172h12" /></g></svg>;
// The name as a logo: the ball is the round part of the "a".
export const Logo = () => <svg className="logo" viewBox="0 -114 1134 428" role="img" aria-label={APP_NAME} fill="none" stroke="currentColor" strokeWidth="60" strokeLinecap="round" strokeLinejoin="round">
  <mask id="logo-gap" maskUnits="userSpaceOnUse" x="-50" y="-200" width="1300" height="700"><path d="M-50-200h1300v700H-50z" fill="#fff" stroke="none" /><path d="M430 30V170M538 30V284" stroke="#000" strokeWidth="88" /></mask>
  <path d="M30-84V170M166 30L104 92L182 170M430 30V170M538 30V284M822-38V112Q822 170 880 170H886M778 30H886M976 170V96A64 66 0 0 1 1104 96V170" />
  <g mask="url(#logo-gap)"><circle cx="632" cy="100" r="70" /><circle className="dot" cx="336" cy="100" r="100" stroke="none" /><g transform="translate(320 100) rotate(28)" className="cut" strokeWidth="9"><path d="M-9-90V90M9-90V90M-37 -72h12M-37 -48h12M-37 -24h12M-37 0h12M-37 24h12M-37 48h12M-37 72h12M25 -72h12M25 -48h12M25 -24h12M25 0h12M25 24h12M25 48h12M25 72h12" /></g></g></svg>;

// A team's crest: a shield with its initials. Ours is filled, the opponent's is an outline.
export const Crest = ({ name, us }: { name: string; us?: boolean }) => <svg className={us ? "crest us" : "crest"} viewBox="0 0 100 116" aria-hidden="true"><path d="M50 4 94 16v42c0 27-17 44-44 54C23 102 6 85 6 58V16z" /><path className="in" d="M50 13.500 85.500 23v35c0 22-13.500 35.500-35.500 44.500C28 93.500 14.500 80 14.500 58V23z" />
  <text x="50" y="71" textAnchor="middle">{name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</text></svg>;

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-IN", o);
export const when = (iso: string) => fmt(iso, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const time = (iso: string) => fmt(iso, { hour: "numeric", minute: "2-digit" });
export const future = (iso: string | null) => !!iso && +new Date(iso) > Date.now();
export const ROLE = { admin: "Admin", captain: "Captain", scorer: "Scorer", player: "Player" } as const;
/** The captain can also be an admin. */
export const isCap = (m: Member) => m.captain ?? m.role === "captain";
export const roleOf = (m: Member) => m.role === "admin" && isCap(m) ? "Admin and captain" : ROLE[m.role];
export const isAdmin = (s: State) => s.me.role === "admin";
/** Admin and captain run matches and alerts. */
export const runs = (s: State) => s.me.role === "admin" || s.me.role === "captain";
/** They and the scorers do the toss, the score and the result. */
export const scores = (s: State, m?: Match) => s.me.role !== "player" || m?.scorer === s.me.id;
export type Stage = "cancelled" | "done" | "live" | "next" | "late";
/** late: it should have started, but there is no toss, score or result yet. */
export const stage = (m: Match): Stage => m.cancelled ? "cancelled" : m.result ? "done" : m.innings.length > 0 || m.tossUs !== null ? "live" : !m.startsAt || future(m.startsAt) ? "next" : "late";
export const isOver = (m: Match) => m.cancelled || !!m.result;
// Shown as "coming up" until twelve hours after the start, so match day stays on top.
export const current = (m: Match) => !isOver(m) && (!m.startsAt || +new Date(m.startsAt) > Date.now() - 12 * 36e5);
export const byStart = (a: Match, b: Match) => +new Date(a.startsAt ?? 0) - +new Date(b.startsAt ?? 0);
export const usFirst = (m: Match) => m.tossUs === m.tossBat;
export const pname = (id: string | null, m: Match, s: State) => !id ? "" : /^[go]:/.test(id) ? id.slice(2) : s.members.find((x) => x.id === id)?.name ?? m.names[id] ?? "Former player";
export const scoreOf = (i?: { runs: number; wkts: number; balls: number }) => (i ? `${i.runs}/${i.wkts}` : "");
export function countdown(iso: string) {
  const min = Math.round((+new Date(iso) - Date.now()) / 6e4);
  if (min < 0) return "Started";
  if (min < 60) return `Starts in ${min} min`;
  const days = Math.round((new Date(iso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  return days === 0 ? `Today, in ${Math.round(min / 60)} h` : days === 1 ? "Tomorrow" : `In ${days} days`;
}
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
export const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
export const go = (hash = "") => { location.hash = hash; };
export const wa = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
export const count = (q: Question, i: number) => (q.answers ? Object.values(q.answers).filter((a) => a === i).length : 0);

/** Runs and wickets are only known when matches are scored ball by ball. */
export const balls = (s: State) => s.members.some((m) => m.runs + m.wickets > 0);
export const Numbers = ({ me, s }: { me: Member; s: State }) => <dl className="board"><div><dt>Played</dt><dd>{me.picked}</dd></div>{balls(s) ? <><div><dt>Runs</dt><dd>{me.runs}</dd></div><div><dt>Wickets</dt><dd>{me.wickets}</dd></div></>
  : <><div><dt>Said In</dt><dd>{me.in}</dd></div><div><dt>Matches</dt><dd>{me.matches}</dd></div></>}</dl>;
export function DateBlock({ iso }: { iso: string }) {
  return <time className="date" dateTime={iso}><span>{fmt(iso, { weekday: "short" })}</span><b>{fmt(iso, { day: "numeric" })}</b><span>{fmt(iso, { month: "short" })}</span></time>;
}
export const Shirt = ({ m }: { m: Member }) => <span className="shirt" aria-hidden="true">{m.shirt ?? m.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</span>;

export function Tally({ q, total, side = 11 }: { q: Question; total: number; side?: number }) {
  if (!q.answers) return <p className="tally">{q.answered} of {total} answered</p>;
  const wait = Math.max(0, total - q.answered);
  return <>
    {q.kind === "match" ? <div className="eleven" role="img" style={{ "--n": side } as CSSProperties} aria-label={`${count(q, 0)} of ${side} players in`}>{Array.from({ length: side }, (_, i) => <i key={i} className={i < count(q, 0) ? "on" : ""} style={{ animationDelay: `${i * 40}ms` }} />)}</div>
      : <div className="bar" aria-hidden="true">{q.options.map((_, i) => <i key={i} style={{ width: `${(count(q, i) / Math.max(total, 1)) * 100}%` }} />)}</div>}
    <p className="tally">{q.options.map((o, i) => <span key={i}><b>{count(q, i)}</b> {o}</span>)}{q.open && <span><b>{wait}</b> waiting</span>}</p>
  </>;
}

const RESULT = { won: "Won", lost: "Lost", tied: "Tied", off: "No result" } as const;
export const Badge = ({ m }: { m: Match }) => m.cancelled ? <em className="badge">Cancelled</em> : m.result ? <em className={`badge ${m.result}`}>{RESULT[m.result]}</em> : stage(m) === "live" ? <em className="badge now">Live</em> : null;

export function ScoreLine({ m, s }: { m: Match; s: State }) {
  if (!m.innings.length) return null;
  const names = usFirst(m) ? [s.team.name, m.opponent] : [m.opponent, s.team.name];
  return <div className="lines">{m.innings.map((i, k) => <p key={k}><span>{names[k]}</span><b>{scoreOf(i)}</b><small>{overs(i.balls)} ov</small></p>)}</div>;
}
// The team's town first: the end of a ground's name ("MG ground, Church street") is often not a town.
function Sky({ m, s }: { m: Match; s: State }) {
  const w = useWeather(s.team.town.split(",")[0].trim() || (m.place.includes(",") ? m.place.split(",").pop()!.trim() : ""), m.startsAt);
  return w && <em className={w.rain >= 50 ? "sky wet" : "sky"}>{w.sky}, {w.temp}°. {w.rain}% chance of rain</em>;
}
export function Ticket({ m, s, hero }: { m: Match; s: State; hero?: boolean }) {
  const q = s.questions.find((x) => x.id === m.qid), st = stage(m), series = s.series.find((x) => x.id === m.seriesId);
  const reply = m.innings.length ? <ScoreLine m={m} s={s} /> : q ? <><Tally q={q} total={s.members.length} side={m.side} />{q.mine !== null && <p className="mine">You: <b>{q.options[q.mine]}</b></p>}</> : <p>{runs(s) ? "The team has not been asked yet." : "The captain has not asked who is in yet."}</p>;
  if (hero) {
    const part = m.title.split(" vs ")[0], cup = series && !series.name.includes(" vs ") ? series.name + ", " : "";
    return <a className="ticket hero" href={`#match-${m.id}`} aria-label={`${m.title}. Open the match`}><Ball />
      <div className="poster"><p className="what">{cup}{series ? part : st === "live" ? "Match day" : "Next match"}{st === "live" ? <Badge m={m} /> : m.startsAt && <em className="badge soon">{countdown(m.startsAt)}</em>}</p>
        <div className="versus"><div><Crest name={s.team.name} us /><b>{s.team.name}</b></div><i>vs</i><div><Crest name={m.opponent} /><b>{m.opponent}</b></div></div>
        {m.startsAt && <p className="at"><b>{fmt(m.startsAt, { weekday: "short", day: "numeric", month: "short" })}, {time(m.startsAt)}</b><span>{m.place && `${m.place}, `}{m.overs} overs</span></p>}{st !== "live" && <Sky m={m} s={s} />}</div>
      <div className="stub">{reply}</div></a>;
  }
  return <a className="ticket" href={`#match-${m.id}`}>
    <div className="fixture">{m.startsAt && <DateBlock iso={m.startsAt} />}<div>{series && <small>{series.name}</small>}<h2>{m.title}</h2>
      {m.startsAt && <p>{time(m.startsAt)}{m.place && `, ${m.place}`}. {m.overs} overs</p>}
      {st === "live" ? <Badge m={m} /> : m.startsAt && <strong>{countdown(m.startsAt)}</strong>}</div></div>
    <div className="stub">{reply}</div>
  </a>;
}
export function Row({ q, s }: { q: Question; s: State }) {
  return <a className="row" href={`#q-${q.id}`}><span className={`chip ${q.kind}`}><I n={KINDS[q.kind].icon} /></span>
    <span><b>{q.title}</b><small>{when(q.at)}{q.open && `. ${q.answered} of ${s.members.length} answered`}</small></span><I n="next" /></a>;
}
const NEW = "tc-seen", newest = (s: State) => s.questions.reduce((a, q) => (q.at > a ? q.at : a), "");
/** Is there an alert from someone else since the Alerts page was last open? */
export const unseen = (s: State) => { try { const seen = localStorage.getItem(NEW) ?? ""; return s.questions.some((q) => q.at > seen && q.by !== s.me.name); } catch { return false; } };
export const see = (s: State) => { try { localStorage.setItem(NEW, newest(s)); } catch { /* private mode */ } };
export function MatchRow({ m }: { m: Match }) {
  return <a className="row" href={`#match-${m.id}`}><span className="chip"><I n="bat" /></span>
    <span><b>{m.title}</b><small>{m.startsAt ? when(m.startsAt) : ""}{m.score && `. ${m.score}`}</small></span><Badge m={m} /><I n="next" /></a>;
}

export type Act = (p: Promise<void>) => Promise<void>;
export function useDo(act: Act) {
  const [error, setError] = useState(""); const [done, setDone] = useState("");
  return { note: error ? <p role="alert">{error}</p> : done ? <p role="status">{done}</p> : null,
    run: async (p: Promise<void>, ok = "") => { setError(""); setDone(""); try { await act(p); setDone(ok); return true; } catch (e) { setError(msg(e)); return false; } } };
}
export const Head = ({ children, back = "" }: { children: ReactNode; back?: string }) => <header className="top"><a href={`#${back}`} aria-label="Back"><I n="back" /></a><h1>{children}</h1></header>;
export function Seg<T extends string | number>({ label, items, value, pick, cls = "" }: { label: string; items: [T, ReactNode][]; value: T | null; pick: (v: T) => void; cls?: string }) {
  return <div className={`seg ${cls}`} style={{ "--n": items.length } as CSSProperties} role="group" aria-label={label}>{items.map(([v, text]) => <button type="button" key={v} aria-pressed={value === v} onClick={() => pick(v)}>{text}</button>)}</div>;
}
// Asks once more before something that cannot be undone.
export function Sure({ label, yes, no, run }: { label: string; yes: string; no: string; run: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? <div className="acts"><button type="button" className="main" onClick={() => { setSure(false); run(); }}>{yes}</button><button type="button" className="btn" onClick={() => setSure(false)}>{no}</button></div>
    : <button type="button" className="btn" onClick={() => setSure(true)}>{label}</button>;
}
