// Everything happens in memory. Used only by "npm run demo".
import type { Backend, Color, Member, Question, Skill, State } from "./types";
const names = ["Captain Vijay", "Arun", "Bala", "Dinesh", "Farhan", "Ganesh", "Hari", "Joel", "Karthik", "Manoj", "Naveen", "Prakash", "Ravi", "Suresh"];
const skills: Skill[] = ["Batter", "Bowler", "All-rounder", "Batter", "Bowler", "Batter", "Keeper", "Bowler", "All-rounder", "Batter", "Bowler", "All-rounder", "Batter", "Bowler"];
const shirts = [7, 18, 45, 3, 99, 10, 1, 27, 33, 12, 64, 8, 21, 55], went = [6, 5, 6, 4, 3, 6, 5, 2, 5, 6, 3, 4, 6, 1];
const members: Member[] = names.map((name, i) => ({ id: "m" + i, name, role: i ? "player" : "admin", shirt: shirts[i], skill: skills[i], matches: 6, in: went[i], picked: Math.max(0, went[i] - (i % 3 ? 1 : 0)) }));
const ago = (h: number) => new Date(Date.now() - h * 36e5).toISOString();
type Q = Omit<Question, "mine" | "answered" | "open" | "answers"> & { closed: boolean; answers: Record<string, number> };
const saturday = (h: number, m = 0) => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); d.setHours(h, m, 0, 0); return d.toISOString(); };
const none = { startsAt: null, place: "", cancelled: false, squad: null, result: null, score: "", notes: {} };
const qs: Q[] = [
  { id: "a1", kind: "match", title: "Match vs Royals CC", detail: "Reach by 6:30 am. White kit.", startsAt: saturday(7), place: "College ground, Chengalpattu", cancelled: false, squad: null, result: null, score: "", notes: { m4: "Out of town", m9: "Coming 10 minutes late" }, options: ["In", "Out"], by: names[0], at: ago(2), closesAt: saturday(7), remind: 60, lastSentAt: ago(1), closed: false,
    answers: { m0: 0, m2: 0, m3: 0, m4: 1, m5: 0, m6: 0, m8: 0, m9: 0, m11: 1, m12: 0 } },
  { ...none, id: "a2", kind: "money", title: "New match balls: ₹200 each", detail: "Buying six leather balls for the season.", options: ["I'm contributing", "Not this time"], by: names[0], at: ago(26), closesAt: null, remind: 180, lastSentAt: ago(3), closed: false,
    answers: { m0: 0, m1: 0, m2: 0, m3: 1, m4: 0, m5: 0, m6: 0, m7: 0, m9: 0, m10: 0, m12: 0 } },
  { ...none, id: "a3", kind: "update", title: "Net practice moved to 5:30 pm", detail: "", options: ["Got it"], by: names[0], at: ago(75), closesAt: null, remind: 0, lastSentAt: ago(75), closed: true,
    answers: Object.fromEntries(members.map((m) => [m.id, 0])) },
  ...([["b1", "Match vs Lake View CC", 8, "won", "142/6, beat 138 all out"], ["b2", "Match vs Town Strikers", 15, "lost", "110 all out, chasing 131"], ["b3", "Match vs Old Boys XI", 22, "won", "Won by 4 wickets"]] as const).map(([id, title, days, result, score]): Q => ({
    ...none, id, kind: "match", title, detail: "", options: ["In", "Out"], by: names[0], at: ago(days * 24 + 70), startsAt: ago(days * 24), place: "College ground, Chengalpattu", closesAt: ago(days * 24), remind: 60, lastSentAt: ago(days * 24 + 60), closed: true, result, score,
    squad: ["m0", "m2", "m5", "m6", "m8", "m9", "m12", "m1", "m3", "m11", "m4"], answers: Object.fromEntries(members.map((m, i) => [m.id, i % 7 === 6 ? 1 : 0])) })),
];
const tellAll = (title: string, detail: string) => qs.unshift({ ...none, id: "t" + Date.now(), kind: "update", title, detail, options: ["Got it"], by: names[0], at: ago(0), closesAt: null, remind: 60, lastSentAt: ago(0), closed: false,
  answers: Object.fromEntries(members.filter((m) => m.id !== "m1").map((m) => [m.id, 0])) });
let who = "m1", code = "K7RWM4P", color: Color = "cherry", tell = () => {};
export const demoAs = (id: string) => { who = id; tell(); };

export function demoBackend(): Backend {
  const me = () => members.find((m) => m.id === who)!;
  const find = (id: string) => qs.find((q) => q.id === id)!;
  return {
    async state(): Promise<State> {
      const m = me();
      return structuredClone({
        me: m, team: { name: "Church Guys", code, color }, members,
        record: { won: qs.filter((q) => q.result === "won").length, lost: qs.filter((q) => q.result === "lost").length, tied: qs.filter((q) => q.result === "tied").length },
        questions: qs.map(({ closed, ...q }) => ({
          ...q, open: !closed && (!q.closesAt || +new Date(q.closesAt) > Date.now()), mine: q.answers[m.id] ?? null,
          answered: Object.keys(q.answers).length, answers: m.role === "admin" || q.kind !== "money" ? q.answers : null, notes: m.role === "admin" || q.kind !== "money" ? q.notes : {},
        })),
      });
    },
    async createTeam() {}, async joinTeam() {},
    async ask(d) {
      const q: Q = { ...d, closesAt: d.closesAt ?? d.startsAt, cancelled: false, squad: null, result: null, score: "", notes: {}, id: "q" + Date.now(), by: me().name, at: ago(0), lastSentAt: ago(0), closed: false, answers: d.kind === "update" ? { [who]: 0 } : {} };
      qs.unshift(q);
      // the rest of the team replies over the next few seconds; Arun and the asker do not
      members.filter((m) => m.id !== who && m.id !== "m1" && m.id !== "m7").forEach((m, i) =>
        setTimeout(() => { if (!q.closed) { q.answers[m.id] = i % 5 === 3 ? q.options.length - 1 : 0; tell(); } }, 1500 + i * 1100));
    },
    async answer(id, pick) { find(id).answers[who] = pick; },
    async answerFor(id, m, pick) { find(id).answers[m] = pick; },
    async announce(id, players) { find(id).squad = players; tellAll(`Playing XI: ${find(id).title}`, players.map((p) => members.find((m) => m.id === p)!.name).join(", ")); },
    async cancel(id) { const q = find(id); q.closed = q.cancelled = true; tellAll(`Cancelled: ${q.title}`, "This match is not happening."); },
    async saveMe(name, shirt, skill) { Object.assign(me(), { name, shirt, skill }); },
    async setColor(c) { color = c; },
    async note(id, text) { find(id).notes[who] = text; },
    async result(id, result, score) { Object.assign(find(id), { result, score, closed: true }); },
    async editMatch(id, m) {
      Object.assign(find(id), { title: m.title, detail: m.detail, startsAt: m.startsAt, closesAt: m.startsAt, place: m.place });
      if (m.again) Object.assign(find(id), { answers: {}, squad: null, closed: false }); else tellAll(`Match changed: ${m.title}`, m.place);
    },
    async leave() { throw new Error("Leaving is switched off in the demo."); },
    async close(id) { find(id).closed = true; },
    async remind(id) { find(id).lastSentAt = ago(0); },
    async setRole(id, role) { members.find((m) => m.id === id)!.role = role; },
    async remove(id) { members.splice(members.findIndex((m) => m.id === id), 1); },
    async newCode() { code = "T4HXQ9B"; },
    async registerDevice() {},
    onChange(f) { tell = f; },
  };
}
