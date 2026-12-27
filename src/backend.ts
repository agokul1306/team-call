import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";
import type { Backend } from "./types";

export function realBackend(): Backend {
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
  const call = async (fn: string, args = {}) => {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(/fetch|network|load failed|timed? ?out/i.test(error.message) ? "No internet. Check your connection and try again." : error.message);
    return data;
  };
  // Every phone gets its own silent login, so nobody needs a password.
  const login = async () => {
    const { data } = await sb.auth.getSession();
    if (data.session) return;
    const { error } = await sb.auth.signInAnonymously();
    if (error) throw new Error(`Could not sign in: ${error.message}`);
  };
  // If this fails, the 5-minute timer on the server still sends the question.
  const push = () => sb.functions.invoke("notify").catch(() => {});
  return {
    async home() {
      const { data } = await sb.auth.getSession();
      return data.session ? call("home") : null;
    },
    async requestTeam(team_name, my_name, town, contact) { await login(); await call("request_team", { team_name, my_name, town, contact }); void push(); },
    async cancelRequest() { await call("cancel_request"); },
    async decide(rid, approve, why) { await call("decide_request", { rid, approve, why }); void push(); },
    async makeAdmin(member) { await call("make_admin", { member }); void push(); },
    moveCode: (member) => call("make_move_code", member ? { member } : {}),
    async useMoveCode(move_code) { await login(); await call("use_move_code", { move_code }); },
    async saveTeam(t) { await call("save_team", { team_name: t.name, town: t.town, ground: t.ground, about: t.about }); },
    async joinTeam(team_code, my_name) { await login(); await call("join_team", { team_code, my_name }); },
    async ask(d) {
      await call("ask", { kind: d.kind, title: d.title, detail: d.detail, options: d.options, closes_at: d.closesAt, remind: d.remind, match_id: d.matchId });
      void push();
    },
    async answer(qid, pick) { await call("answer", { qid, pick }); void push(); }, // tells captains about drop-outs
    async answerFor(qid, member, pick) { await call("answer_for", { qid, member, pick }); },
    async createMatch(spec) { const id = await call("create_match", { spec }); void push(); return id; },
    async askMatch(mid, unsure, remind) { await call("ask_match", { mid, unsure, remind }); void push(); },
    async changeMatch(mid, spec, again) { await call("change_match", { mid, spec, again }); void push(); },
    async cancelMatch(mid) { await call("drop_match", { mid }); void push(); },
    async setXi(mid, players, captain, wk, tell) { await call("set_xi", { mid, players, captain, wk, tell }); if (tell) void push(); },
    async setScorer(mid, member) { await call("set_scorer", { mid, member }); },
    async setToss(mid, us, bat) { await call("set_toss", { mid, us, bat }); },
    live: (mid) => call("live", { mid }),
    async addBall(mid, seq, { inn, ...ball }) { await call("add_ball", { mid, inn, seq, ball }); },
    async undoBall(mid, inn, seq) { await call("undo_ball", { mid, inn, seq }); },
    async closeInnings(mid, done) { await call("close_innings", { mid, done }); },
    async setTotal(mid, inn, t) { await call("set_total", { mid, inn, runs: t?.runs ?? null, wkts: t?.wkts ?? null, legal: t?.balls ?? null }); },
    async finish(mid, result, score, best, tell) { await call("finish_match", { mid, result, score, best, tell }); if (tell) void push(); },
    async saveMe(my_name, shirt, skill) { await call("save_me", { my_name, shirt, skill }); },
    async setColor(new_color) { await call("set_color", { new_color }); },
    async note(qid, note) { await call("add_note", { qid, note }); },
    async markPaid(qid, member, paid) { await call("mark_paid", { qid, member, paid }); },
    async leave() { await call("leave_team"); },
    async deleteAlert(qid) { await call("delete_question", { qid }); },
    async deleteMatch(mid) { await call("delete_match", { mid }); },
    async close(qid) { await call("close_question", { qid }); },
    async remind(qid) { await call("remind_now", { qid }); void push(); },
    async setRole(member, new_role) { await call("set_role", { member, new_role }); },
    async setCaptain(member) { await call("set_captain", { member }); void push(); },
    async remove(member) { await call("remove_member", { member }); },
    async newCode() { await call("new_code"); },
    async registerDevice(kind, token, sub) { await call("register_device", { kind, token, sub }); },
  };
}
