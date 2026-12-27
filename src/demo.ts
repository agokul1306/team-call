// Everything happens in memory. Used only by "npm run demo".
import type { Backend, Member, Question, State } from "./types";
const names = ["Captain Vijay", "Arun", "Bala", "Dinesh", "Farhan", "Ganesh", "Hari", "Joel", "Karthik", "Manoj", "Naveen", "Prakash", "Ravi", "Suresh"];
const members: Member[] = names.map((name, i) => ({ id: "m" + i, name, role: i ? "player" : "admin" }));
const ago = (h: number) => new Date(Date.now() - h * 36e5).toISOString();
type Q = Omit<Question, "mine" | "answered" | "open" | "answers"> & { closed: boolean; answers: Record<string, number> };
const saturday = (h: number, m = 0) => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); d.setHours(h, m, 0, 0); return d.toISOString(); };
const none = { startsAt: null, place: "", cancelled: false, squad: null };
const qs: Q[] = [
  { id: "a1", kind: "match", title: "Match vs Royals CC", detail: "Reach by 6:30 am. White kit.", startsAt: saturday(7), place: "College ground, Chengalpattu", cancelled: false, squad: null, options: ["In", "Out"], by: names[0], at: ago(2), closesAt: saturday(7), remind: 60, lastSentAt: ago(1), closed: false,
    answers: { m0: 0, m2: 0, m3: 0, m4: 1, m5: 0, m6: 0, m8: 0, m9: 0, m11: 1, m12: 0 } },
  { ...none, id: "a2", kind: "money", title: "New match balls: ₹200 each", detail: "Buying six leather balls for the season.", options: ["I'm contributing", "Not this time"], by: names[0], at: ago(26), closesAt: null, remind: 180, lastSentAt: ago(3), closed: false,
    answers: { m0: 0, m1: 0, m2: 0, m3: 1, m4: 0, m5: 0, m6: 0, m7: 0, m9: 0, m10: 0, m12: 0 } },
  { ...none, id: "a3", kind: "update", title: "Net practice moved to 5:30 pm", detail: "", options: ["Got it"], by: names[0], at: ago(75), closesAt: null, remind: 0, lastSentAt: ago(75), closed: true,
    answers: Object.fromEntries(members.map((m) => [m.id, 0])) },
];
const tellAll = (title: string, detail: string) => qs.unshift({ ...none, id: "t" + Date.now(), kind: "update", title, detail, options: ["Got it"], by: names[0], at: ago(0), closesAt: null, remind: 60, lastSentAt: ago(0), closed: false,
  answers: Object.fromEntries(members.filter((m) => m.id !== "m1").map((m) => [m.id, 0])) });
let who = "m1", code = "K7RWM4P", tell = () => {};
export const demoAs = (id: string) => { who = id; tell(); };

export function demoBackend(): Backend {
  const me = () => members.find((m) => m.id === who)!;
  const find = (id: string) => qs.find((q) => q.id === id)!;
  return {
    async state(): Promise<State> {
      const m = me();
      return structuredClone({
        me: m, team: { name: "Church Guys", code }, members,
        questions: qs.map(({ closed, ...q }) => ({
          ...q, open: !closed && (!q.closesAt || +new Date(q.closesAt) > Date.now()), mine: q.answers[m.id] ?? null,
          answered: Object.keys(q.answers).length, answers: m.role === "admin" || q.kind !== "money" ? q.answers : null,
        })),
      });
    },
    async createTeam() {}, async joinTeam() {},
    async ask(d) {
      const q: Q = { ...d, closesAt: d.closesAt ?? d.startsAt, cancelled: false, squad: null, id: "q" + Date.now(), by: me().name, at: ago(0), lastSentAt: ago(0), closed: false, answers: d.kind === "update" ? { [who]: 0 } : {} };
      qs.unshift(q);
      // the rest of the team replies over the next few seconds; Arun and the asker do not
      members.filter((m) => m.id !== who && m.id !== "m1" && m.id !== "m7").forEach((m, i) =>
        setTimeout(() => { if (!q.closed) { q.answers[m.id] = i % 5 === 3 ? q.options.length - 1 : 0; tell(); } }, 1500 + i * 1100));
    },
    async answer(id, pick) { find(id).answers[who] = pick; },
    async answerFor(id, m, pick) { find(id).answers[m] = pick; },
    async announce(id, players) { find(id).squad = players; tellAll(`Playing XI: ${find(id).title}`, players.map((p) => members.find((m) => m.id === p)!.name).join(", ")); },
    async cancel(id) { const q = find(id); q.closed = q.cancelled = true; tellAll(`Cancelled: ${q.title}`, "This match is not happening."); },
    async rename(name) { me().name = name; },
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
