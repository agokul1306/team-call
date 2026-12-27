export type Kind = "match" | "money" | "update" | "other";
export type Role = "admin" | "player";
export type Member = { id: string; name: string; role: Role };
export type Question = {
  id: string; kind: Kind; title: string; detail: string; options: string[]; by: string | null;
  at: string; closesAt: string | null; open: boolean; remind: number; lastSentAt: string | null;
  startsAt: string | null; place: string; cancelled: boolean; squad: string[] | null;
  mine: number | null; answered: number;
  answers: Record<string, number> | null; // null: private to captains
};
export type State = { me: Member; team: { name: string; code: string }; members: Member[]; questions: Question[] };
export type Draft = { kind: Kind; title: string; detail: string; options: string[]; closesAt: string | null; remind: number; startsAt: string | null; place: string };

export interface Backend {
  state(): Promise<State | null>;
  createTeam(team: string, name: string): Promise<void>;
  joinTeam(code: string, name: string): Promise<void>;
  ask(d: Draft): Promise<void>;
  answer(qid: string, pick: number): Promise<void>;
  answerFor(qid: string, member: string, pick: number): Promise<void>;
  announce(qid: string, players: string[]): Promise<void>;
  cancel(qid: string): Promise<void>;
  rename(name: string): Promise<void>;
  leave(): Promise<void>;
  close(qid: string): Promise<void>;
  remind(qid: string): Promise<void>;
  setRole(id: string, role: Role): Promise<void>;
  remove(id: string): Promise<void>;
  newCode(): Promise<void>;
  registerDevice(kind: "android" | "web", token: string, sub: unknown): Promise<void>;
  onChange?(f: () => void): void; // demo only
}
