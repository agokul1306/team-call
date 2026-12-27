import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";
import type { Backend } from "./types";

export function realBackend(): Backend {
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
  const call = async (fn: string, args = {}) => {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(/fetch|network/i.test(error.message) ? "No internet. Check your connection and try again." : error.message);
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
    async state() {
      const { data } = await sb.auth.getSession();
      return data.session ? call("state") : null;
    },
    async createTeam(team_name, my_name) { await login(); await call("create_team", { team_name, my_name }); },
    async joinTeam(team_code, my_name) { await login(); await call("join_team", { team_code, my_name }); },
    async ask(d) {
      await call("ask", { kind: d.kind, title: d.title, detail: d.detail, options: d.options, closes_at: d.closesAt, remind: d.remind, starts_at: d.startsAt, place: d.place });
      void push();
    },
    async answer(qid, pick) { await call("answer", { qid, pick }); void push(); }, // tells captains about drop-outs
    async answerFor(qid, member, pick) { await call("answer_for", { qid, member, pick }); },
    async announce(qid, players) { await call("announce_squad", { qid, players }); void push(); },
    async cancel(qid) { await call("cancel_match", { qid }); void push(); },
    async saveMe(my_name, shirt, skill) { await call("save_me", { my_name, shirt, skill }); },
    async setColor(new_color) { await call("set_color", { new_color }); },
    async note(qid, note) { await call("add_note", { qid, note }); },
    async result(qid, result, score) { await call("set_result", { qid, result, score }); },
    async editMatch(qid, m) { await call("edit_match", { qid, title: m.title, detail: m.detail, starts_at: m.startsAt, place: m.place, ask_again: m.again }); void push(); },
    async leave() { await call("leave_team"); },
    async close(qid) { await call("close_question", { qid }); },
    async remind(qid) { await call("remind_now", { qid }); void push(); },
    async setRole(member, new_role) { await call("set_role", { member, new_role }); },
    async remove(member) { await call("remove_member", { member }); },
    async newCode() { await call("new_code"); },
    async registerDevice(kind, token, sub) { await call("register_device", { kind, token, sub }); },
  };
}
