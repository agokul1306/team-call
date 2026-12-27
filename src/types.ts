import type { Ball } from "./engine";
export type Kind = "match" | "money" | "update" | "other";
export type Role = "admin" | "captain" | "scorer" | "player";
export type Skill = "" | "Batter" | "Bowler" | "All-rounder" | "Keeper";
export type Result = "won" | "lost" | "tied" | "off";
export type Color = "cherry" | "royal" | "green" | "orange" | "purple" | "black";
export type Member = { id: string; name: string; role: Role; captain?: boolean; shirt: number | null; skill: Skill; matches: number; in: number; picked: number; runs: number; wickets: number; alerts: boolean | null };
export type Format = "single" | "bo3" | "bo5" | "tournament";
export type Series = { id: string; kind: Exclude<Format, "single">; name: string };
export type Match = {
  id: string; seriesId: string | null; no: number; round: string; title: string; opponent: string; overs: number; side: number;
  startsAt: string | null; place: string; detail: string; cancelled: boolean;
  xi: string[] | null; names: Record<string, string>; cap: string | null; keeper: string | null; scorer: string | null;
  tossUs: boolean | null; tossBat: boolean | null; closed: number; result: Result | null; score: string; potm: string | null;
  totals: Partial<Record<1 | 2, { r: number; w: number; b: number }>>; // innings entered as one total
  qid: string | null; innings: { runs: number; wkts: number; balls: number }[];
};
export type NewMatch = { format: Format; name: string; opponent: string; overs: number; side: number; place: string; detail: string; round: string; starts: string[]; ask: boolean; unsure: boolean; remind: number; series: string | null };
export type MatchSpec = { opponent: string; overs: number; side: number; place: string; detail: string; starts: string; round: string };
export type Question = {
  id: string; kind: Kind; title: string; detail: string; options: string[]; matchId: string | null; by: string | null;
  at: string; closesAt: string | null; open: boolean; remind: number; lastSentAt: string | null;
  startsAt: string | null; place: string; // match questions only
  mine: number | null; answered: number;
  answers: Record<string, number> | null; // null: private to captains
  notes: Record<string, string>;
  paid?: string[] | null; // collections: who has paid. Players only see themselves
};
export type State = { me: { id: string; name: string; role: Role }; team: { name: string; code: string; color: Color; town: string; ground: string; about: string }; record: { won: number; lost: number; tied: number }; members: Member[]; questions: Question[]; matches: Match[]; series: Series[] };
export type Draft = { kind: Kind; title: string; detail: string; options: string[]; closesAt: string | null; remind: number; matchId: string | null };

export type TeamInfo = { name: string; town: string; ground: string; about: string };
/** What the app admin sees: teams waiting for approval, and every team with its people. */
export type Boss = {
  requests: { id: string; team: string; town: string; person: string; contact: string; at: string }[];
  teams: { id: string; name: string; town: string; at: string; matches: number; members: { id: string; name: string; role: Role }[] }[];
};
export type HomeData = { state: State | null; request: { team: string; status: "waiting" | "rejected"; reason: string; at: string } | null; boss: Boss | null };

export interface Backend {
  home(): Promise<HomeData | null>;
  requestTeam(team: string, name: string, town: string, contact: string): Promise<void>;
  cancelRequest(): Promise<void>;
  decide(id: string, approve: boolean, why: string): Promise<void>;
  makeAdmin(member: string): Promise<void>;
  saveTeam(t: TeamInfo): Promise<void>;
  moveCode(member?: string): Promise<string>;
  useMoveCode(code: string): Promise<void>;
  joinTeam(code: string, name: string): Promise<void>;
  ask(d: Draft): Promise<void>;
  answer(qid: string, pick: number): Promise<void>;
  answerFor(qid: string, member: string, pick: number): Promise<void>;
  createMatch(m: NewMatch): Promise<string>;
  askMatch(mid: string, unsure: boolean, remind: number): Promise<void>;
  changeMatch(mid: string, m: MatchSpec, again: boolean): Promise<void>;
  cancelMatch(mid: string): Promise<void>;
  setXi(mid: string, players: string[], cap: string | null, keeper: string | null, tell: boolean): Promise<void>;
  setScorer(mid: string, member: string | null): Promise<void>;
  setToss(mid: string, us: boolean, bat: boolean): Promise<void>;
  live(mid: string): Promise<Ball[]>;
  addBall(mid: string, seq: number, b: Ball): Promise<void>;
  undoBall(mid: string, inn: number, seq: number): Promise<void>;
  closeInnings(mid: string, done: number): Promise<void>;
  setTotal(mid: string, inn: 1 | 2, t: { runs: number; wkts: number; balls: number } | null): Promise<void>;
  finish(mid: string, r: Result | null, score: string, best: string | null, tell: boolean): Promise<void>;
  saveMe(name: string, shirt: number | null, skill: Skill): Promise<void>;
  setColor(c: Color): Promise<void>;
  note(qid: string, text: string): Promise<void>;
  markPaid(qid: string, member: string, paid: boolean): Promise<void>;
  leave(): Promise<void>;
  close(qid: string): Promise<void>;
  deleteAlert(qid: string): Promise<void>;
  deleteMatch(mid: string): Promise<void>;
  remind(qid: string): Promise<void>;
  setRole(id: string, role: Role): Promise<void>;
  setCaptain(id: string): Promise<void>; // an admin keeps the admin role
  remove(id: string): Promise<void>;
  newCode(): Promise<void>;
  registerDevice(kind: "android" | "web", token: string, sub: unknown): Promise<void>;
  onChange?(f: () => void): void; // demo only
}
