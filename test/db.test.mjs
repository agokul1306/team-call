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
await as(out)("request_team", { team_name: "Other team", my_name: "Outsider", town: "Chennai", contact: "" });
assert.equal(await as(out)("state"), null, "a new team waits for approval");
await as(cap)("decide_request", { rid: (await as(cap)("home")).boss.requests[0].id, approve: true, why: "" });

await fails(as(arun)("ask", Q), /Only a captain/);
for (const [f, a] of [["remind_now", { qid: randomUUID() }], ["close_question", { qid: randomUUID() }], ["new_code", {}], ["remove_member", { member: s.me.id }], ["set_role", { member: s.me.id, new_role: "player" }]])
  await fails(as(arun)(f, a), /Only (a captain|the team admin)/);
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

await db.exec("delete from public.notices");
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
await fails(as(cap)("announce_squad", { qid: m2, players: [outId] }), /not in the team any more/);
await as(cap)("announce_squad", { qid: m2, players: [kid, bid] });
const news = (await as(kav)("state")).questions[0];
assert.equal(news.title, "Playing XI: Match vs Royals"); assert.equal(news.detail, "Kavin, Bala"); assert.equal(news.mine, null);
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
await fails(as(cap)("leave_team"), /only admin/);
await as(kav)("leave_team"); assert.equal(await as(kav)("state"), null);
// version 2: profile, colour, notes, editing, results, stats
const raj = randomUUID(); await as(raj)("join_team", { team_code: (await as(cap)("state")).team.code, my_name: "Raj" });
await fails(as(raj)("save_me", { my_name: "Raj", shirt: 1000, skill: "" }), /0 to 999/);
await fails(as(raj)("save_me", { my_name: "Raj", shirt: 7, skill: "Umpire" }), /one of the roles/);
await as(raj)("save_me", { my_name: "Raj K", shirt: 7, skill: "Bowler" });
const rid = (await as(raj)("state")).me.id, me = async (id) => (await as(cap)("state")).members.find((m) => m.id === id);
assert.deepEqual([(await me(rid)).name, (await me(rid)).shirt, (await me(rid)).skill], ["Raj K", 7, "Bowler"]);
await as(raj)("save_me", { my_name: "Raj K", shirt: null, skill: "" }); assert.equal((await me(rid)).shirt, null);
await fails(as(raj)("set_color", { new_color: "royal" }), /Only the team admin/);
await fails(as(cap)("set_color", { new_color: "red;}" }), /one of the colours/);
await as(cap)("set_color", { new_color: "royal" }); assert.equal((await as(raj)("state")).team.color, "royal");
const m3 = await as(cap)("ask", { ...Q, starts_at: soon, place: "Old ground" });
await fails(as(raj)("add_note", { qid: m3, note: "late" }), /Answer first/);
await as(raj)("answer", { qid: m3, pick: 0 }); await as(raj)("add_note", { qid: m3, note: " 10 minutes late " });
await as(raj)("answer", { qid: m3, pick: 0 });
assert.equal((await get(bala, m3)).notes[rid], "10 minutes late");
const m$ = await as(cap)("ask", { ...Q, kind: "money" }); await as(raj)("answer", { qid: m$, pick: 1 }); await as(raj)("add_note", { qid: m$, note: "private" });
assert.deepEqual((await get(bala, m$)).notes, {}, "money notes stay private"); assert.equal((await get(cap, m$)).notes[rid], "private");
const later = new Date(Date.now() + 2 * 864e5).toISOString(), ed = { qid: m3, title: "Sunday vs Royals", detail: "", starts_at: later, place: "New ground" };
await fails(as(raj)("edit_match", { ...ed, ask_again: true }), /Only a captain/);
await fails(as(cap)("edit_match", { ...ed, starts_at: "2020-01-01", ask_again: true }), /already over/);
await as(cap)("edit_match", { ...ed, ask_again: false });
s = await as(raj)("state"); assert.match(s.questions[0].title, /^Match changed/); assert.match(s.questions[0].detail, /^\w{3}, \d+ \w{3}, \d+:\d\d [ap]m, New ground$/);
assert.equal((await get(raj, m3)).mine, 0, "answers stay"); assert.equal(+new Date((await get(raj, m3)).closesAt), +new Date(later));
await as(cap)("edit_match", { ...ed, ask_again: true });
assert.equal((await get(raj, m3)).mine, null); assert.equal((await get(raj, m3)).lastSentAt, null, "goes out again");
await fails(as(cap)("set_result", { qid: m3, result: "won", score: "" }), /once the match has started/);
await as(raj)("answer", { qid: m3, pick: 0 }); await as(cap)("announce_squad", { qid: m3, players: [rid] });
await db.query("update public.matches set starts_at = now() + interval '1 second' where id = (select match_id from public.questions where id = $1)", [m3]); await new Promise((r) => setTimeout(r, 1200));
await fails(as(raj)("set_result", { qid: m3, result: "won", score: "" }), /Only a captain/);
await as(cap)("set_result", { qid: m3, result: "won", score: "142/6 beat 138" });
s = await as(raj)("state"); assert.deepEqual(s.record, { won: 1, lost: 0, tied: 0 });
const r2 = s.members.find((m) => m.id === rid); assert.deepEqual([r2.matches, r2.in, r2.picked], [1, 1, 1]);
// version 3: match first, then availability, XI with guests, toss, scoring, result
const D = (d) => new Date(Date.now() + d * 864e5).toISOString();
const spec = { format: "bo3", opponent: "Royals", overs: 2, side: 3, place: "College ground", detail: "", starts: [D(1), D(2), D(3)], ask: true, unsure: true, remind: 60 };
await fails(as(raj)("create_match", { spec }), /Only a captain/);
await fails(as(cap)("create_match", { spec: { ...spec, starts: [D(1)] } }), /time for each match/);
await fails(as(cap)("create_match", { spec: { ...spec, starts: [D(1), D(-1), D(3)] } }), /match 2 is already over/);
assert.equal((await as(cap)("state")).series.length, 0, "a failed series leaves nothing behind");
const f1 = await as(cap)("create_match", { spec });
const mt = async (u, id) => (await as(u)("state")).matches.find((m) => m.id === id);
s = await as(raj)("state");
const ser = s.matches.filter((m) => m.seriesId); assert.deepEqual(ser.map((m) => m.title).sort(), ["Match 1 of 3 vs Royals", "Match 2 of 3 vs Royals", "Match 3 of 3 vs Royals"]);
assert.equal(s.series[0].name, "Best of 3 vs Royals"); assert.equal(s.questions.filter((q) => q.kind === "match" && q.open && ser.some((m) => m.id === q.matchId)).length, 3, "the team is asked about all three");
// tournament: grows match by match
const t1 = await as(cap)("create_match", { spec: { ...spec, format: "tournament", name: "Pongal Cup", round: "League", starts: [D(5)], ask: false } });
const cup = (await mt(cap, t1)).seriesId;
const t2 = await as(cap)("create_match", { spec: { ...spec, format: "tournament", series: cup, opponent: "Kings", round: "Semi-final", starts: [D(6)], ask: false } });
assert.deepEqual([(await mt(cap, t2)).title, (await mt(cap, t2)).no, (await mt(cap, t2)).seriesId === cup, (await mt(cap, t2)).qid], ["Semi-final vs Kings", 2, true, null]);
await fails(as(out)("create_match", { spec: { ...spec, format: "tournament", series: cup, starts: [D(6)] } }), /tournament was removed/);
await as(cap)("ask_match", { mid: t2, unsure: false, remind: 60 }); await fails(as(cap)("ask_match", { mid: t2, unsure: false, remind: 60 }), /already asked/);
await as(cap)("ask", { ...Q, kind: "update", options: ["Got it"], title: "Bring white kit", match_id: f1 });
assert.equal((await as(raj)("state")).questions[0].matchId, f1);
await fails(as(out)("live", { mid: f1 }), /removed/);
// playing XI with a guest
const capId = s.members.find((m) => m.role === "admin").id, G = "g:Mani";
await fails(as(raj)("set_xi", { mid: f1, players: [rid], captain: null, wk: null, tell: false }), /Only a captain/);
await fails(as(cap)("set_xi", { mid: f1, players: [rid, rid], captain: null, wk: null, tell: false }), /twice/);
await fails(as(cap)("set_xi", { mid: f1, players: ["g:X"], captain: null, wk: null, tell: false }), /2 to 30/);
await as(cap)("set_xi", { mid: f1, players: [capId, rid, G], captain: capId, wk: G, tell: true });
let x = await mt(raj, f1); assert.deepEqual([x.xi, x.names[G], x.cap, x.keeper], [[capId, rid, G], "Mani", capId, G]);
assert.equal((await as(raj)("state")).questions[0].detail, "Captain (c), Raj K, Mani (wk)");
// toss, and who may score
const ball = (o = {}) => ({ r: 0, s: "o:A", n: "o:B", b: rid, ...o });
await fails(as(cap)("add_ball", { mid: f1, inn: 1, seq: 1, ball: ball() }), /toss first/);
await fails(as(raj)("set_toss", { mid: f1, us: true, bat: false }), /captain or a scorer/);
await as(cap)("set_scorer", { mid: f1, member: rid });
await as(raj)("set_toss", { mid: f1, us: true, bat: false });
await as(raj)("add_ball", { mid: f1, inn: 1, seq: 1, ball: ball({ r: 4 }) });
await as(raj)("add_ball", { mid: f1, inn: 1, seq: 1, ball: ball({ r: 4 }) }); // a retry after bad signal
await fails(as(cap)("add_ball", { mid: f1, inn: 1, seq: 1, ball: ball({ r: 6 }) }), /Someone else is scoring/);
await fails(as(raj)("add_ball", { mid: f1, inn: 1, seq: 5, ball: ball() }), /Someone else is scoring/);
await fails(as(raj)("add_ball", { mid: f1, inn: 1, seq: 2, ball: ball({ r: 9 }) }), /does not look right/);
await fails(as(raj)("add_ball", { mid: f1, inn: 1, seq: 2, ball: ball({ x: "zz" }) }), /does not look right/);
await as(raj)("add_ball", { mid: f1, inn: 1, seq: 2, ball: ball({ x: "wd", xr: 1 }) });
await as(raj)("add_ball", { mid: f1, inn: 1, seq: 3, ball: ball({ w: "bowled", o: "o:A" }) });
await as(raj)("add_ball", { mid: f1, inn: 1, seq: 4, ball: ball({ s: "o:C", w: "run out", o: "o:C" }) });
await fails(as(raj)("undo_ball", { mid: f1, inn: 1, seq: 2 }), /Only the last ball/);
x = await mt(bala, f1); assert.deepEqual(x.innings, [{ runs: 5, wkts: 2, balls: 3 }]);
assert.equal((await as(bala)("live", { mid: f1 })).length, 4);
await fails(as(cap)("set_xi", { mid: f1, players: [capId], captain: null, wk: null, tell: false }), /must stay in/);
await fails(as(cap)("change_match", { mid: f1, spec: { opponent: "Z", starts: D(4) }, again: false }), /Scoring has started/);
await as(raj)("add_ball", { mid: f1, inn: 2, seq: 1, ball: { r: 6, s: rid, n: G, b: "o:Z" } });
await as(raj)("undo_ball", { mid: f1, inn: 2, seq: 1 }); await as(raj)("add_ball", { mid: f1, inn: 2, seq: 1, ball: { r: 6, s: rid, n: G, b: "o:Z" } });
await as(raj)("finish_match", { mid: f1, result: "won", score: "Won by 2 wickets", best: rid });
await fails(as(raj)("add_ball", { mid: f1, inn: 2, seq: 2, ball: { r: 6, s: rid, n: G, b: "o:Z" } }), /over/);
s = await as(cap)("state"); const rk = s.members.find((m) => m.id === rid);
assert.deepEqual([rk.runs, rk.wickets], [6, 1], "a run out is not the bowler's wicket"); assert.equal(s.record.won, 2);
assert.equal(s.questions.find((q) => q.matchId === f1 && q.kind === "match").open, false);
// changing and cancelling
const f2 = ser.find((m) => m.no === 2).id, sp2 = { opponent: "Royals", overs: 5, starts: D(2.5), place: "New ground", detail: "" };
await as(raj)("answer", { qid: (await mt(raj, f2)).qid, pick: 0 });
await as(cap)("change_match", { mid: f2, spec: sp2, again: false });
s = await as(raj)("state"); assert.match(s.questions[0].title, /^Match changed: Match 2 of 3 vs Royals/); assert.equal(s.questions.find((q) => q.id === (s.matches.find((m) => m.id === f2)).qid).mine, 0);
await as(cap)("change_match", { mid: f2, spec: sp2, again: true });
s = await as(raj)("state"); assert.equal(s.questions.find((q) => q.id === s.matches.find((m) => m.id === f2).qid).mine, null);
await as(cap)("drop_match", { mid: f2 }); await fails(as(cap)("drop_match", { mid: f2 }), /already cancelled/);
await fails(as(cap)("set_toss", { mid: f2, us: true, bat: true }), /cancelled/);
// version 4: app admin, team requests, roles, innings totals
const [neo, joey] = [randomUUID(), randomUUID()];
await rpc("service_role", null, "claim_due");
await as(neo)("register_device", { kind: "android", token: "tok-neo", sub: null }); // before having a team
await fails(as(neo)("request_team", { team_name: "X", my_name: "Neo", town: "", contact: "" }), /2 to 40/);
await as(neo)("request_team", { team_name: "Lions", my_name: "Neo", town: "Tambaram", contact: "98400 00000" });
let h = await as(neo)("home"); assert.deepEqual([h.state, h.boss, h.request.status], [null, null, "waiting"]);
due = await rpc("service_role", null, "claim_due"); assert.deepEqual(due.filter((d) => /New team request: Lions/.test(d.title)).map((d) => d.devices.map((x) => x.token)), [["tok-cap"]], "the app admin hears about it");
await fails(as(raj)("decide_request", { rid: randomUUID(), approve: true, why: "" }), /Only the app admin/);
await fails(as(out)("make_admin", { member: rid }), /Only the app admin/, "a team admin is not the app admin");
h = await as(cap)("home"); const rq = h.boss.requests.find((r) => r.team === "Lions"); assert.equal(rq.contact, "98400 00000"); assert.equal((await as(raj)("home")).boss, null);
await as(cap)("decide_request", { rid: rq.id, approve: false, why: "Which league?" });
h = await as(neo)("home"); assert.deepEqual([h.request.status, h.request.reason], ["rejected", "Which league?"]);
await as(neo)("request_team", { team_name: "Lions", my_name: "Neo", town: "Tambaram", contact: "" });
const rq2 = (await as(cap)("home")).boss.requests.find((r) => r.team === "Lions"); await as(cap)("decide_request", { rid: rq2.id, approve: true, why: "" });
await fails(as(cap)("decide_request", { rid: rq2.id, approve: true, why: "" }), /already answered/);
h = await as(neo)("home"); assert.deepEqual([h.state.me.role, h.state.team.town, h.request], ["admin", "Tambaram", null]);
due = await rpc("service_role", null, "claim_due"); assert.deepEqual(due.find((d) => /Lions is approved/.test(d.title)).devices.map((d) => d.token), ["tok-neo"]);
// roles inside the team
await as(neo)("save_team", { team_name: "Tambaram Lions", town: "Tambaram", ground: "Railway ground", about: "Since 2019" });
assert.equal((await as(neo)("state")).team.ground, "Railway ground");
const crew = []; for (const nm of ["Ann", "Ben", "Cid", "Dan"]) { const u = randomUUID(); await as(u)("join_team", { team_code: (await as(neo)("state")).team.code, my_name: nm }); crew.push([u, (await as(u)("state")).me.id]); }
const [[ann, annId], [ben, benId], [cid, cidId], [dan, danId]] = crew, roleOf = async (id) => (await as(neo)("state")).members.find((m) => m.id === id).role;
await as(neo)("set_role", { member: annId, new_role: "captain" }); await as(neo)("set_role", { member: benId, new_role: "captain" });
assert.deepEqual([await roleOf(annId), await roleOf(benId)], ["player", "captain"], "one captain at a time");
await as(neo)("set_role", { member: annId, new_role: "scorer" }); await as(neo)("set_role", { member: cidId, new_role: "scorer" });
await fails(as(neo)("set_role", { member: danId, new_role: "scorer" }), /already have two scorers/);
await fails(as(ben)("set_role", { member: danId, new_role: "admin" }), /Only the team admin/); await fails(as(ben)("save_team", { team_name: "Hack", town: "", ground: "", about: "" }), /Only the team admin/); await fails(as(ben)("remove_member", { member: danId }), /Only the team admin/); await fails(as(neo)("set_role", { member: rid, new_role: "player" }), /not in the team/);
const g1 = await as(ben)("create_match", { spec: { ...spec, format: "single", overs: 10, side: 11, starts: [D(1)], ask: true } });
await fails(as(ann)("create_match", { spec: { ...spec, format: "single", starts: [D(1)] } }), /Only a captain/); await fails(as(dan)("set_toss", { mid: g1, us: true, bat: true }), /captain or a scorer/);
// first innings typed in, second ball by ball, then typed over
const T = (inn, runs, wkts, legal) => ({ mid: g1, inn, runs, wkts, legal });
await fails(as(ann)("set_total", T(1, 90, 5, 60)), /batted first/);
await as(ann)("set_toss", { mid: g1, us: true, bat: true });
await fails(as(dan)("set_total", T(1, 90, 5, 60)), /captain or a scorer/); await fails(as(ann)("set_total", T(1, 90, 11, 60)), /0 to 10/); await fails(as(ann)("set_total", T(1, 90, 5, 61)), /10 over match/);
await as(ann)("set_total", T(1, 90, 5, 60));
await fails(as(ann)("add_ball", { mid: g1, inn: 1, seq: 1, ball: { r: 1, s: "g:A", n: "g:B", b: "o:C" } }), /entered as a total/);
await as(cid)("add_ball", { mid: g1, inn: 2, seq: 1, ball: { r: 4, s: "o:A", n: "o:B", b: danId } });
assert.deepEqual((await mt(dan, g1)).innings, [{ runs: 90, wkts: 5, balls: 60 }, { runs: 4, wkts: 0, balls: 1 }]);
await fails(as(ann)("set_total", T(1, null, null, null)), /has to stay/); await fails(as(ann)("set_toss", { mid: g1, us: false, bat: true }), /Scoring has started/);
await as(ann)("set_total", T(2, 85, 8, 60)); assert.deepEqual((await mt(dan, g1)).innings[1], { runs: 85, wkts: 8, balls: 60 });
await as(ann)("set_total", T(2, null, null, null)); assert.equal((await mt(dan, g1)).innings[1].runs, 4); await as(ann)("set_total", T(2, 85, 8, 60));
await as(ann)("finish_match", { mid: g1, result: "won", score: "Won by 5 runs", best: danId, tell: true });
s = await as(dan)("state"); assert.match(s.questions[0].title, /^We won! Match vs Royals/); assert.equal(s.questions[0].detail, "Won by 5 runs. Player of the match: Dan"); assert.equal(s.record.won, 1);
await as(cap)("make_admin", { member: danId }); assert.equal(await roleOf(danId), "admin");
await as(neo)("leave_team"); await as(dan)("remove_member", { member: annId });
await as(joey)("request_team", { team_name: "Old app", my_name: "Kid", town: "", contact: "" }); await as(joey)("cancel_request"); assert.equal((await as(joey)("home")).request, null);
// version 5: changing phones, alert status, match reminders
const [np, np2, np3] = [randomUUID(), randomUUID(), randomUUID()], capMe = (await as(cap)("state")).me.id;
await as(cap)("register_device", { kind: "android", token: "tok-old", sub: null });
const mine = await as(cap)("make_move_code"); assert.match(mine, /^[A-HJKMNP-Z2-9]{8}$/);
await fails(as(np)("use_move_code", { move_code: "AAAAAAAA" }), /wrong or too old/); await fails(as(raj)("use_move_code", { move_code: mine }), /already in a team/);
await as(np)("use_move_code", { move_code: ` ${mine.slice(0, 4).toLowerCase()}-${mine.slice(4)} ` });
h = await as(np)("home"); assert.deepEqual([h.state.me.id, h.state.me.role, !!h.boss], [capMe, "admin", true], "the role and the app admin move along");
h = await as(cap)("home"); assert.deepEqual([h.state, h.boss], [null, null], "the old phone is out"); assert.equal((await db.query("select count(*)::int c from public.devices where token = 'tok-old'")).rows[0].c, 0);
await fails(as(np2)("use_move_code", { move_code: mine }), /wrong or too old/, "works once");
await fails(as(raj)("make_move_code", { member: capMe }), /Only the team admin/);
await as(np)("set_role", { member: rid, new_role: "admin" }); const hijack = await as(raj)("make_move_code", { member: capMe }); await as(np2)("use_move_code", { move_code: hijack });
assert.equal((await as(np2)("home")).boss, null, "a team admin's code never hands over the app admin role"); assert.ok((await as(np)("home")).boss);
const slow = await as(np2)("make_move_code"); await db.exec("update public.move_codes set expires_at = now() - interval '1 minute'"); await fails(as(np3)("use_move_code", { move_code: slow }), /too old/);
s = await as(raj)("state"); assert.equal(typeof s.members[0].alerts, "boolean"); assert.equal((await as(bala)("state")).members[0].alerts, null, "players do not see who has alerts off");
await db.exec("update public.matches set reminded = true"); await rpc("service_role", null, "claim_due");
const near = await as(raj)("create_match", { spec: { ...spec, format: "single", opponent: "Night Owls", starts: [D(0.1)], ask: true } });
await as(raj)("register_device", { kind: "android", token: "tok-raj", sub: null }); await as(bala)("register_device", { kind: "android", token: "tok-bala", sub: null });
await as(raj)("answer", { qid: (await mt(raj, near)).qid, pick: 0 }); await as(bala)("answer", { qid: (await mt(raj, near)).qid, pick: 1 });
assert.equal((await rpc("service_role", null, "claim_due")).filter((d) => /Reminder: Match vs Night/.test(d.title)).length, 0, "not right after it was made");
await db.query("update public.matches set created_at = now() - interval '1 day' where id = $1", [near]);
const today = (await rpc("service_role", null, "claim_due")).filter((d) => /Reminder: Match vs Night/.test(d.title));
if (hr >= 7 && hr <= 21) { assert.equal(today.length, 1); assert.deepEqual(today[0].devices.map((d) => d.token), ["tok-raj"], "only those who are in"); }
assert.equal((await rpc("service_role", null, "claim_due")).filter((d) => /Night Owls/.test(d.title) && d.kind === "info").length, 0, "once");
// version 7: who has paid
{
  const cash = await as(raj)("ask", { ...Q, kind: "money", title: "Ball fund 2" }), team = (await as(raj)("state")).members, bid = (await as(bala)("state")).me.id;
  await as(raj)("mark_paid", { qid: cash, member: bid, paid: true });
  let q = await get(raj, cash); assert.deepEqual(q.paid, [bid]); assert.equal(q.answers[bid], 0, "paying counts as contributing"); assert.deepEqual((await get(bala, cash)).paid, [bid]);
  const third = team.find((m) => m.id !== bid && m.id !== rid); if (third) { await as(raj)("mark_paid", { qid: cash, member: third.id, paid: true }); assert.deepEqual((await get(bala, cash)).paid, [bid], "players only see their own"); }
  await as(raj)("close_question", { qid: cash }); await as(raj)("mark_paid", { qid: cash, member: bid, paid: false }); assert.ok(!(await get(raj, cash)).paid.includes(bid), "also after it is closed");
  await fails(as(bala)("mark_paid", { qid: cash, member: bid, paid: true }), /captain/i); await fails(as(raj)("mark_paid", { qid: (await mt(raj, near)).qid, member: bid, paid: true }), /removed/);
  await fails(rpc("anon", null, "mark_paid", { qid: cash, member: bid, paid: true }), /permission denied/);
}
// version 7: the admin can be the captain too
{
  const all = async () => (await as(raj)("state")).members, caps = async () => (await all()).filter((m) => m.captain).map((m) => [m.id, m.role]), bid = (await as(bala)("state")).me.id;
  await as(raj)("set_captain", { member: rid }); assert.deepEqual(await caps(), [[rid, "admin"]], "admin and captain at once");
  await as(raj)("set_captain", { member: bid }); assert.deepEqual(await caps(), [[bid, "captain"]], "one captain at a time"); assert.equal((await all()).find((m) => m.id === rid).role, "admin");
  await as(raj)("set_role", { member: bid, new_role: "admin" }); assert.deepEqual(await caps(), [[bid, "admin"]], "a captain who becomes admin stays captain");
  await as(raj)("set_captain", { member: rid }); assert.deepEqual(await caps(), [[rid, "admin"]]); assert.equal((await all()).find((m) => m.id === bid).role, "admin", "the old one stays admin");
  await as(raj)("set_role", { member: bid, new_role: "player" }); await fails(as(bala)("set_captain", { member: bid }), /Only the team admin/); await fails(as(raj)("set_captain", { member: randomUUID() }), /not in the team/);
  await fails(rpc("anon", null, "set_captain", { member: bid }), /permission denied/);
}
// version 7: deleting for good, and telling the new captain
{
  const bid = (await as(bala)("state")).me.id, ids = async () => (await as(raj)("state")), old = await as(raj)("ask", { ...Q, kind: "update", title: "Old news" });
  await fails(as(bala)("delete_question", { qid: old }), /captain/i); await fails(as(bala)("delete_match", { mid: near }), /Only the team admin/); await fails(as(arun)("delete_question", { qid: old }), /./);
  await as(raj)("delete_question", { qid: old }); assert.ok(!(await ids()).questions.some((q) => q.id === old)); await fails(as(raj)("delete_question", { qid: old }), /already removed/);
  const cup = await as(raj)("create_match", { spec: { ...spec, format: "bo3", opponent: "Gone XI", starts: [D(3), D(4), D(5)], ask: true } }); let st = await ids(); const trio = st.matches.filter((m) => m.opponent === "Gone XI");
  await fails(as(raj)("delete_question", { qid: trio[0].qid }), /Delete the match/);
  for (const m of trio) await as(raj)("delete_match", { mid: m.id }); st = await ids(); assert.ok(!st.matches.some((m) => m.opponent === "Gone XI") && !st.questions.some((q) => trio.some((m) => m.id === q.matchId)) && !st.series.some((x) => x.id === trio[0].seriesId), "nothing is left behind"); assert.ok(cup);
  await rpc("service_role", null, "claim_due"); await as(raj)("set_captain", { member: bid }); const told = (await rpc("service_role", null, "claim_due")).filter((d) => /captain now/.test(d.title)); assert.equal(told.length, 1); assert.deepEqual(told[0].devices.map((d) => d.token), ["tok-bala"]);
  await as(raj)("set_captain", { member: rid }); assert.equal((await rpc("service_role", null, "claim_due")).filter((d) => /captain now/.test(d.title)).length, 0, "not to yourself"); await as(raj)("set_role", { member: bid, new_role: "player" });
}
console.log("Database: all checks passed");
