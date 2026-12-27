// Everything happens in memory. Used only by "npm run demo".
import { legal, play, type Ball } from "./engine";
import { isCap } from "./ui";
import type { Backend, Boss, Color, HomeData, Match, Member, Question, Series, Skill, State } from "./types";
const names = ["Vijay", "Arun", "Bala", "Dinesh", "Farhan", "Ganesh", "Hari", "Joel", "Karthik", "Manoj", "Naveen", "Prakash", "Ravi", "Suresh"];
const skills: Skill[] = ["Batter", "Bowler", "All-rounder", "Batter", "Bowler", "Batter", "Keeper", "Bowler", "All-rounder", "Batter", "Bowler", "All-rounder", "Batter", "Bowler"];
const shirts = [7, 18, 45, 3, 99, 10, 1, 27, 33, 12, 64, 8, 21, 55], went = [6, 5, 6, 4, 3, 6, 5, 2, 5, 6, 3, 4, 6, 1];
const members: Member[] = names.map((name, i) => ({ id: "m" + i, name, role: i === 0 ? "admin" : i === 9 ? "captain" : i === 10 ? "scorer" : "player", shirt: shirts[i], skill: skills[i], matches: 6, in: went[i], picked: Math.max(0, went[i] - (i % 3 ? 1 : 0)), runs: 0, wickets: 0, alerts: i !== 7 && i !== 13 }));
const ago = (h: number) => new Date(Date.now() - h * 36e5).toISOString();
const saturday = (weeks: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7) + weeks * 7); d.setHours(h, 0, 0, 0); return d.toISOString(); };
const place = "College ground, Chengalpattu", XI = [0, 9, 5, 3, 2, 8, 6, 11, 1, 4, 10].map((i) => "m" + i);

type M = Omit<Match, "qid" | "innings" | "title">;
type Q = Omit<Question, "mine" | "answered" | "open" | "answers" | "startsAt" | "place"> & { closed: boolean; answers: Record<string, number> };
const match = (o: Partial<M> & { id: string; opponent: string }): M => ({ seriesId: null, no: 1, round: "", overs: 6, side: 11, startsAt: null, place, detail: "", cancelled: false, xi: null, names: {}, cap: null, keeper: null, scorer: null, tossUs: null, tossBat: null, closed: 0, totals: {}, result: null, score: "", potm: null, ...o });
const ask = (o: Partial<Q> & { id: string; title: string }): Q => ({ kind: "match", detail: "", options: ["In", "Out"], matchId: null, by: names[0], at: ago(2), closesAt: null, remind: 60, lastSentAt: ago(1), closed: false, notes: {}, answers: {}, ...o });

const series: Series[] = [{ id: "s1", kind: "bo3", name: "Best of 3 vs Royals CC" }, { id: "s2", kind: "tournament", name: "Pongal Cup" }];
const matches: M[] = [
  match({ id: "g1", seriesId: "s1", no: 1, opponent: "Royals CC", startsAt: ago(8 * 24), xi: XI, cap: "m0", keeper: "m6", tossUs: true, tossBat: true }),
  match({ id: "g2", seriesId: "s1", no: 2, opponent: "Royals CC", startsAt: saturday(0, 7), detail: "Reach by 6:30 am. White kit." }),
  match({ id: "g3", seriesId: "s1", no: 3, opponent: "Royals CC", startsAt: saturday(1, 7) }),
  match({ id: "c1", seriesId: "s2", no: 1, round: "League", opponent: "Town Strikers", startsAt: ago(15 * 24), xi: XI, cap: "m0", keeper: "m6", tossUs: false, tossBat: true }),
  match({ id: "c2", seriesId: "s2", no: 2, round: "Semi-final", opponent: "Kings XI", startsAt: saturday(2, 15), overs: 10 }),
];
const balls: Record<string, Ball[]> = {};
// Plays the two finished matches ball by ball, always the same way.
let seed = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function simulate(m: M, target?: number) {
  const list: Ball[] = (balls[m.id] = []), them = ["Imran", "Sathish", "Kumar", "Prem", "Yusuf", "Lokesh", "Anand", "Deva", "Rohit", "Mohan", "Babu"].map((n) => "o:" + n), ours = ["m1", "m4", "m2", "m8", "m10"], usFirst = m.tossUs === m.tossBat;
  for (const inn of [1, 2] as const) {
    const us = (inn === 1) === usFirst, bat = us ? XI : them, bowl = us ? them.slice(6) : ours;
    let I = play(list, inn, { overs: m.overs, size: 11, target }), next = 2;
    while (!I.done) {
      const s = I.striker ?? bat[I.batters.length ? next++ : 0], n = I.nonStriker ?? bat[I.batters.length ? next++ : 1], b = I.bowler ?? bowl[Math.floor(I.balls / 6) % 5], p = rnd();
      const base = { inn, s, n, b, r: 0, x: null, xr: 0, w: null, o: null, f: null };
      list.push(p < .05 ? { ...base, x: "wd", xr: 1 } : p < .13 ? { ...base, w: "caught", o: s, f: us ? "o:Prem" : "m9" } : p < .17 ? { ...base, w: "bowled", o: s } : { ...base, r: p < .42 ? 0 : p < .76 ? 1 : p < .86 ? 2 : p < .96 ? 4 : 6 });
      I = play(list, inn, { overs: m.overs, size: 11, target });
    }
    target = I.runs + 1;
  }
}
seed = 17; simulate(matches[0]); Object.assign(matches[0], { result: "won", score: "", potm: "m9" });
seed = 122; simulate(matches[3]); Object.assign(matches[3], { result: "lost", score: "" });
for (const m of [matches[0], matches[3]]) {
  const first = m.tossUs === m.tossBat, a = play(balls[m.id], 1, { overs: m.overs, size: 11 }), b = play(balls[m.id], 2, { overs: m.overs, size: 11, target: a.runs + 1 }), chased = b.runs > a.runs, won = chased !== first, n = chased ? 10 - b.wkts : a.runs - b.runs;
  m.result = won ? "won" : "lost"; m.score = `${won ? "Won" : "Lost"} by ${n} ${chased ? "wicket" : "run"}${n === 1 ? "" : "s"}`;
}

const all = (v: number) => Object.fromEntries(members.map((m) => [m.id, v]));
const qs: Q[] = [
  ask({ id: "a1", title: "", matchId: "g2", detail: matches[1].detail, closesAt: matches[1].startsAt, answers: { m0: 0, m2: 0, m3: 0, m4: 1, m5: 0, m6: 0, m8: 0, m9: 0, m11: 1, m12: 0 }, notes: { m4: "Out of town", m9: "Coming 10 minutes late" } }),
  ask({ id: "a2", kind: "money", title: "New match balls: ₹200 each", detail: "Buying six leather balls for the season.", options: ["I'm contributing", "Not this time"], at: ago(26), remind: 180, answers: { m0: 0, m1: 0, m2: 0, m3: 1, m4: 0, m5: 0, m6: 0, m7: 0, m9: 0, m10: 0, m12: 0 }, paid: ["m0", "m2", "m5", "m9"] }),
  ask({ id: "a3", kind: "update", title: "Net practice moved to 5:30 pm", options: ["Got it"], at: ago(75), remind: 0, lastSentAt: ago(75), closed: true, answers: all(0) }),
];
const info = { town: "Chengalpattu", ground: "College ground, Chengalpattu", about: "Weekend cricket since 2019." };
let asks: Boss["requests"] = [{ id: "r1", team: "Lake View CC", town: "Tambaram", person: "Sathish", contact: "Plays with Manoj", at: ago(3) }];
const teams: Boss["teams"] = [{ id: "t2", name: "Town Strikers", town: "Guduvanchery", at: ago(900), matches: 4, members: [{ id: "x1", name: "Imran", role: "admin" }, { id: "x2", name: "Kumar", role: "captain" }, { id: "x3", name: "Prem", role: "player" }] }];
let who = "m1", code = "K7RWM4P", color: Color = "cherry", teamName = "Church Guys", n = 100, tell = () => {};
export const demoAs = (id: string) => { who = id; tell(); };
const title = (m: M) => { const s = series.find((x) => x.id === m.seriesId); return `${s && s.kind !== "tournament" ? `Match ${m.no} of ${s.kind[2]}` : m.round || "Match"} vs ${m.opponent}`; };
const find = (id: string) => qs.find((q) => q.id === id)!, game = (id: string) => matches.find((m) => m.id === id)!;
const post = (q: Q) => {
  qs.unshift(q);
  // the rest of the team replies over the next few seconds; Arun and the sender do not
  members.filter((m) => m.id !== who && m.id !== "m1" && m.id !== "m7").forEach((m, i) =>
    setTimeout(() => { if (!q.closed) { q.answers[m.id] = i % 5 === 3 ? q.options.length - 1 : 0; tell(); } }, 1500 + i * 900));
};
const tellAll = (t: string, detail: string, mid: string) => post(ask({ id: "t" + n++, kind: "update", title: t, detail, options: ["Got it"], matchId: mid, at: ago(0), answers: { [who]: 0 } }));
const askIn = (m: M, unsure: boolean) => post(ask({ id: "q" + n++, title: "", detail: m.detail, matchId: m.id, at: ago(0), closesAt: m.startsAt, options: unsure ? ["In", "Out", "Not sure yet"] : ["In", "Out"] }));

export function demoBackend(): Backend & { team(): Promise<State> } {
  const me = () => members.find((m) => m.id === who)!;
  return {
    async home(): Promise<HomeData> {
      const state = await this.team(), own = { id: "t1", name: state.team.name, town: info.town, at: ago(9000), matches: matches.length, members };
      return structuredClone({ state, request: null, boss: who === "m0" ? { requests: asks, teams: [own, ...teams] } : null });
    },
    async team(): Promise<State> {
      const m = me(), admin = m.role === "admin" || m.role === "captain", tally = (r: string) => matches.filter((x) => x.result === r).length;
      return structuredClone({
        me: m, team: { name: teamName, code, color, ...info }, record: { won: tally("won"), lost: tally("lost"), tied: tally("tied") }, series,
        members: members.map((p) => { const b = Object.values(balls).flat(); return { ...p, runs: b.filter((x) => x.s === p.id).reduce((t, x) => t + x.r, 0), wickets: b.filter((x) => x.b === p.id && x.w && x.w !== "run out").length }; }),
        matches: matches.map((x) => ({ ...x, title: title(x), qid: qs.find((q) => q.kind === "match" && q.matchId === x.id)?.id ?? null,
          innings: ([1, 2] as const).flatMap((i) => { const l = (balls[x.id] ?? []).filter((b) => b.inn === i), t = x.totals[i]; return t ? [{ runs: t.r, wkts: t.w, balls: t.b }] : l.length ? [{ runs: l.reduce((n, b) => n + b.r + b.xr, 0), wkts: l.filter((b) => b.w).length, balls: l.filter(legal).length }] : []; }) })).sort((a, b) => +new Date(b.startsAt!) - +new Date(a.startsAt!)),
        questions: qs.map(({ closed, ...q }) => {
          const x = q.kind === "match" ? game(q.matchId!) : undefined;
          return { ...q, title: x ? title(x) : q.title, startsAt: x?.startsAt ?? null, place: x?.place ?? "", open: !closed && (!q.closesAt || +new Date(q.closesAt) > Date.now()), mine: q.answers[m.id] ?? null,
            answered: Object.keys(q.answers).length, answers: admin || q.kind !== "money" ? q.answers : null, notes: admin || q.kind !== "money" ? q.notes : {}, paid: q.kind !== "money" ? null : (q.paid ?? []).filter((x) => admin || x === who) };
        }),
      });
    },
    async requestTeam() {}, async cancelRequest() {}, async joinTeam() {},
    async decide(id, ok) { const r = asks.find((x) => x.id === id)!; asks = asks.filter((x) => x !== r); if (ok) teams.push({ id: "t" + n++, name: r.team, town: r.town, at: ago(0), matches: 0, members: [{ id: "x" + n++, name: r.person, role: "admin" }] }); },
    async makeAdmin(id) { [...members, ...teams.flatMap((t) => t.members)].find((m) => m.id === id)!.role = "admin"; },
    async moveCode() { return "H7KQ4WXM"; }, async useMoveCode() {},
    async saveTeam({ name, ...rest }) { teamName = name; Object.assign(info, rest); },
    async setTotal(id, inn, t) { if (t) game(id).totals[inn] = { r: t.runs, w: t.wkts, b: t.balls }; else delete game(id).totals[inn]; },
    async ask(d) { post(ask({ ...d, id: "q" + n++, at: ago(0), answers: d.kind === "update" ? { [who]: 0 } : {} })); },
    async answer(id, pick) { find(id).answers[who] = pick; },
    async answerFor(id, m, pick) { find(id).answers[m] = pick; },
    async createMatch(m) {
      let sid = m.series, first = "";
      if (!sid && m.format !== "single") series.unshift({ id: (sid = "s" + n++), kind: m.format, name: m.name || `Best of ${m.format[2]} vs ${m.opponent}` });
      const had = matches.filter((x) => sid && x.seriesId === sid).length;
      m.starts.forEach((startsAt, i) => { const x = match({ id: "g" + n++, seriesId: sid, no: had + i + 1, round: m.round, opponent: m.opponent, overs: m.overs, side: m.side, place: m.place, detail: m.detail, startsAt }); matches.push(x); first ||= x.id; if (m.ask) askIn(x, m.unsure); });
      return first;
    },
    async askMatch(id, unsure) { askIn(game(id), unsure); },
    async changeMatch(id, m, again) {
      Object.assign(game(id), { opponent: m.opponent, overs: m.overs, side: m.side, place: m.place, detail: m.detail, startsAt: m.starts });
      const q = qs.find((x) => x.kind === "match" && x.matchId === id); if (q) q.closesAt = m.starts;
      if (again) { game(id).xi = null; if (q) q.answers = {}; else askIn(game(id), false); } else tellAll(`Match changed: ${title(game(id))}`, m.place, id);
    },
    async cancelMatch(id) { game(id).cancelled = true; qs.filter((q) => q.matchId === id).forEach((q) => { q.closed = true; }); tellAll(`Cancelled: ${title(game(id))}`, "This match is not happening.", id); },
    async setXi(id, xi, cap, keeper, t) { Object.assign(game(id), { xi, cap, keeper }); if (t) tellAll(`Playing XI: ${title(game(id))}`, xi.map((p) => (p.startsWith("g:") ? p.slice(2) : members.find((m) => m.id === p)!.name) + (p === cap ? " (c)" : "") + (p === keeper ? " (wk)" : "")).join(", "), id); },
    async setScorer(id, m) { game(id).scorer = m; },
    async setToss(id, us, bat) { Object.assign(game(id), { tossUs: us, tossBat: bat }); },
    async live(id) { return structuredClone(balls[id] ?? []); },
    async addBall(id, _, b) { (balls[id] ??= []).push(b); tell(); },
    async undoBall(id) { balls[id].pop(); tell(); },
    async closeInnings(id, done) { game(id).closed = done; },
    async finish(id, result, score, best, t) { Object.assign(game(id), { result, score, potm: best }); qs.filter((q) => q.kind === "match" && q.matchId === id).forEach((q) => { q.closed = true; }); if (t && result) tellAll(`${{ won: "We won! ", lost: "We lost. ", tied: "It's a tie. ", off: "No result. " }[result]}${title(game(id))}`, score, id); },
    async saveMe(name, shirt, skill) { Object.assign(me(), { name, shirt, skill }); },
    async setColor(c) { color = c; },
    async note(id, text) { find(id).notes[who] = text; },
    async markPaid(id, m, yes) { const q = find(id); q.paid = (q.paid ?? []).filter((x) => x !== m); if (yes) { q.paid.push(m); q.answers[m] = 0; } },
    async leave() { throw new Error("Leaving is switched off in the demo."); },
    async close(id) { find(id).closed = true; },
    async deleteAlert(id) { qs.splice(qs.findIndex((q) => q.id === id), 1); },
    async deleteMatch(id) { for (let i = qs.length; i--;) if (qs[i].matchId === id) qs.splice(i, 1); const m = game(id); matches.splice(matches.indexOf(m), 1); if (m.seriesId && !matches.some((x) => x.seriesId === m.seriesId)) series.splice(series.findIndex((x) => x.id === m.seriesId), 1); },
    async remind(id) { find(id).lastSentAt = ago(0); },
    async setRole(id, role) {
      if (role === "scorer" && members.filter((m) => m.role === "scorer" && m.id !== id).length >= 2) throw new Error("You already have two scorers. Make one of them a player first.");
      if (role === "captain") members.forEach((m) => { if (m.role === "captain") m.role = "player"; m.captain = false; });
      const x = members.find((m) => m.id === id)!; x.captain = role === "captain" || (role === "admin" && isCap(x)); x.role = role; },
    async setCaptain(id) { members.forEach((m) => { m.captain = m.id === id; if (m.role === "captain" && m.id !== id) m.role = "player"; else if (m.id === id && m.role !== "admin") m.role = "captain"; }); },
    async remove(id) { members.splice(members.findIndex((m) => m.id === id), 1); },
    async newCode() { code = "T4HXQ9B"; },
    async registerDevice() {},
    onChange(f) { tell = f; },
  };
}
