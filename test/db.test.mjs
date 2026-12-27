import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makeDb } from "./db.mjs";
const { db, rpc } = await makeDb();
const [cap, arun, bala, out] = Array.from({ length: 4 }, () => randomUUID());
const as = (u) => (fn, a) => rpc("authenticated", u, fn, a);
const fails = (p, re) => assert.rejects(p, (e) => { assert.match(e.message, re); return true; });
const Q = { kind: "match", title: "Sunday vs Royals", detail: "6 am", options: ["In", "Out"], closes_at: null, remind: 60 };

assert.equal(await as(cap)("state"), null);
await as(cap)("create_team", { team_name: "Chengalpattu XI", my_name: "Captain" });
let s = await as(cap)("state");
assert.match(s.team.code, /^[A-HJKMNP-Z2-9]{7}$/);
await fails(as(arun)("join_team", { team_code: "WRONG11", my_name: "Arun" }), /not right/);
await as(arun)("join_team", { team_code: ` ${s.team.code.toLowerCase()} `, my_name: "Arun" });
await fails(as(bala)("join_team", { team_code: s.team.code, my_name: "arun " }), /already in the team/);
await as(bala)("join_team", { team_code: s.team.code, my_name: "Bala" });
await as(out)("create_team", { team_name: "Other team", my_name: "Outsider" });

await fails(as(arun)("ask", Q), /Only a captain/);
for (const [f, a] of [["remind_now", { qid: randomUUID() }], ["close_question", { qid: randomUUID() }], ["new_code", {}], ["remove_member", { member: s.me.id }], ["set_role", { member: s.me.id, new_role: "player" }]])
  await fails(as(arun)(f, a), /Only a captain/);
await fails(as(cap)("ask", { ...Q, closes_at: "2020-01-01" }), /already over/);
const match = await as(cap)("ask", Q);
const money = await as(cap)("ask", { ...Q, kind: "money", title: "Ball fund", options: ["Yes", "No"] });

await as(arun)("register_device", { kind: "android", token: "tok-a", sub: null });
await as(bala)("register_device", { kind: "web", token: "https://push/b", sub: { endpoint: "https://push/b" } });
await as(out)("register_device", { kind: "android", token: "tok-out", sub: null });
await fails(as(arun)("claim_due"), /permission denied/);
await fails(rpc("anon", null, "state"), /permission denied/);
await fails(db.transaction(async (t) => { await t.exec("set local role authenticated"); await t.query("select * from public.members"); }), /permission denied/);

await as(arun)("answer", { qid: match, pick: 0 });
await as(arun)("answer", { qid: money, pick: 1 });
await fails(as(arun)("answer", { qid: match, pick: 2 }), /Pick one/);
await fails(as(out)("answer", { qid: match, pick: 0 }), /removed/);

const get = async (u, id) => (await as(u)("state")).questions.find((q) => q.id === id);
assert.equal(Object.keys((await get(bala, match)).answers).length, 1);
assert.equal((await get(bala, money)).answers, null, "players must not see others' money answers");
assert.equal((await get(bala, money)).answered, 1);
assert.equal(Object.values((await get(cap, money)).answers)[0], 1);
assert.equal((await as(out)("state")).questions.length, 0);

let due = await rpc("service_role", null, "claim_due");
assert.equal(due.length, 2);
assert.deepEqual(due.find((d) => d.id === match).devices.map((d) => d.token), ["https://push/b"], "only people who have not answered, only this team");
assert.equal((await rpc("service_role", null, "claim_due")).length, 0, "never sent twice");
await fails(as(cap)("remind_now", { qid: match }), /just went out/);
await db.exec("update public.questions set last_sent_at = now() - interval '61 minutes'");
const hr = +(await db.query("select extract(hour from now() at time zone 'Asia/Kolkata') h")).rows[0].h;
assert.equal((await rpc("service_role", null, "claim_due")).length, hr >= 7 && hr <= 21 ? 2 : 0);
await db.exec("update public.questions set last_sent_at = now() - interval '5 minutes'");
await as(cap)("remind_now", { qid: match });
due = await rpc("service_role", null, "claim_due");
assert.equal(due.length, 1);

await as(arun)("answer", { qid: match, pick: 1 }); // changed mind
assert.equal((await get(arun, match)).mine, 1);
await as(cap)("close_question", { qid: match });
await fails(as(bala)("answer", { qid: match, pick: 0 }), /closed/);
const arunId = (await as(arun)("state")).me.id;
await as(cap)("set_role", { member: arunId, new_role: "admin" });
await as(arun)("new_code");
assert.notEqual((await as(cap)("state")).team.code, s.team.code);
await as(cap)("remove_member", { member: arunId });
assert.equal(await as(arun)("state"), null);
await rpc("service_role", null, "drop_devices", { tokens: ["https://push/b"] });
assert.equal((await db.query("select count(*)::int c from public.devices")).rows[0].c, 1);
// matches: time, ground, drop-outs, playing XI, cancelling
const kav = randomUUID(); await as(kav)("join_team", { team_code: (await as(cap)("state")).team.code, my_name: "Kavin" });
await as(kav)("register_device", { kind: "android", token: "tok-k", sub: null });
await as(cap)("register_device", { kind: "android", token: "tok-cap", sub: null });
const soon = new Date(Date.now() + 864e5).toISOString();
const m2 = await as(cap)("ask", { ...Q, starts_at: soon, place: "College ground" });
assert.equal(+new Date((await get(cap, m2)).closesAt), +new Date(soon), "answers stop at the start");
const [kid, bid] = [(await as(kav)("state")).me.id, (await as(bala)("state")).me.id];
await fails(as(kav)("answer_for", { qid: m2, member: bid, pick: 0 }), /Only a captain/);
await fails(as(kav)("announce_squad", { qid: m2, players: [kid] }), /Only a captain/);
await fails(as(kav)("cancel_match", { qid: m2 }), /Only a captain/);
await as(cap)("answer_for", { qid: m2, member: bid, pick: 0 });
await as(kav)("answer", { qid: m2, pick: 0 });
const outId = (await as(out)("state")).me.id;
await fails(as(cap)("announce_squad", { qid: m2, players: [outId] }), /Pick 1 to 12/);
await as(cap)("announce_squad", { qid: m2, players: [kid, bid] });
const news = (await as(kav)("state")).questions[0];
assert.equal(news.title, "Playing XI: Sunday vs Royals"); assert.equal(news.detail, "Kavin, Bala"); assert.equal(news.mine, null);
assert.equal((await as(cap)("state")).questions[0].mine, 0, "the sender need not tap Got it");
await rpc("service_role", null, "claim_due");
await as(kav)("answer", { qid: m2, pick: 1 });
due = await rpc("service_role", null, "claim_due");
assert.equal(due.length, 1); assert.equal(due[0].kind, "info"); assert.match(due[0].title, /Kavin dropped out/); assert.match(due[0].detail, /playing XI/);
assert.deepEqual(due[0].devices.map((d) => d.token), ["tok-cap"], "only captains hear about it");
assert.equal((await rpc("service_role", null, "claim_due")).length, 0);
await as(cap)("cancel_match", { qid: m2 });
assert.equal((await get(kav, m2)).cancelled, true);
await fails(as(kav)("answer", { qid: m2, pick: 0 }), /closed/);
await fails(as(cap)("cancel_match", { qid: m2 }), /already cancelled/);
await fails(as(kav)("rename_me", { my_name: "BALA" }), /already has that name/);
await as(kav)("rename_me", { my_name: "Kavin R" });
await fails(as(cap)("leave_team"), /only captain/);
await as(kav)("leave_team"); assert.equal(await as(kav)("state"), null);
console.log("Database: all checks passed");
