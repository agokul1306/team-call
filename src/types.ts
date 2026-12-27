export type Kind = "match" | "money" | "update" | "other";
export type Role = "admin" | "player";
export type Skill = "" | "Batter" | "Bowler" | "All-rounder" | "Keeper";
export type Result = "won" | "lost" | "tied" | "off";
export type Color = "cherry" | "royal" | "green" | "orange" | "purple" | "black";
export type Member = { id: string; name: string; role: Role; shirt: number | null; skill: Skill; matches: number; in: number; picked: number };
export type Question = {
  id: string; kind: Kind; title: string; detail: string; options: string[]; by: string | null;
  at: string; closesAt: string | null; open: boolean; remind: number; lastSentAt: string | null;
  startsAt: string | null; place: string; cancelled: boolean; squad: string[] | null; result: Result | null; score: string;
  mine: number | null; answered: number;
  answers: Record<string, number> | null; // null: private to captains
  notes: Record<string, string>;
};
export type State = { me: { id: string; name: string; role: Role }; team: { name: string; code: string; color: Color }; record: { won: number; lost: number; tied: number }; members: Member[]; questions: Question[] };
export type Draft = { kind: Kind; title: string; detail: string; options: string[]; closesAt: string | null; remind: number; startsAt: string | null; place: string };

export type MatchEdit = { title: string; detail: string; startsAt: string; place: string; again: boolean };

export interface Backend {
  state(): Promise<State | null>;
  createTeam(team: string, name: string): Promise<void>;
  joinTeam(code: string, name: string): Promise<void>;
  ask(d: Draft): Promise<void>;
  answer(qid: string, pick: number): Promise<void>;
  answerFor(qid: string, member: string, pick: number): Promise<void>;
  announce(qid: string, players: string[]): Promise<void>;
  cancel(qid: string): Promise<void>;
  saveMe(name: string, shirt: number | null, skill: Skill): Promise<void>;
  setColor(c: Color): Promise<void>;
  note(qid: string, text: string): Promise<void>;
  result(qid: string, r: Result, score: string): Promise<void>;
  editMatch(qid: string, m: MatchEdit): Promise<void>;
  leave(): Promise<void>;
  close(qid: string): Promise<void>;
  remind(qid: string): Promise<void>;
  setRole(id: string, role: Role): Promise<void>;
  remove(id: string): Promise<void>;
  newCode(): Promise<void>;
  registerDevice(kind: "android" | "web", token: string, sub: unknown): Promise<void>;
  onChange?(f: () => void): void; // demo only
}
