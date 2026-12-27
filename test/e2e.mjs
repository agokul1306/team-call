// Two "phones" use the built app against a real Postgres and the real notify function.
// Only the outside services (login, Google, web push) are stand-ins.
// Needs: npm i --no-save deno web-push@3.6.7, openssl, and Python Playwright with Chrome.
import { createServer } from "node:http"; import https from "node:https";
import { execFileSync, spawn } from "node:child_process"; import { randomUUID, generateKeyPairSync, createECDH, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs"; import { join, extname } from "node:path"; import assert from "node:assert/strict";
import webpush from "web-push"; import { makeDb } from "./db.mjs";
const tmp = mkdtempSync("/tmp/tc-"); const { db, rpc } = await makeDb(); const got = [];
const body = async (r) => { let s = ""; for await (const c of r) s += c.toString("latin1"); return s; };
const H = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };
const jwt = (sub) => ["{\"alg\":\"none\"}", JSON.stringify({ sub, exp: Date.now() / 1000 + 3600 | 0, role: "authenticated" }), "x"].map((x) => Buffer.from(x).toString("base64url")).join(".");
const MIME = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png" };
createServer(async (req, res) => {
  const send = (c, o) => { res.writeHead(c, H); res.end(o === undefined ? "" : JSON.stringify(o)); };
  const p = new URL(req.url, "http://x").pathname; const b = await body(req);
  if (req.method === "OPTIONS") return send(200, {});
  if (p === "/auth/v1/signup") { const id = randomUUID(); return send(200, { access_token: jwt(id), refresh_token: id, token_type: "bearer", expires_in: 3600, expires_at: Date.now() / 1000 + 3600 | 0, user: { id, aud: "authenticated", is_anonymous: true } }); }
  if (p.startsWith("/rest/v1/rpc/")) {
    const service = req.headers.apikey === "sb_secret_test"; const tok = req.headers.authorization?.split(" ")[1];
    const uid = tok?.split(".").length === 3 ? JSON.parse(Buffer.from(tok.split(".")[1], "base64url")).sub : null;
    try { const r = await rpc(service ? "service_role" : uid ? "authenticated" : "anon", uid, p.split("/").pop(), JSON.parse(Buffer.from(b, "latin1").toString() || "{}")); return send(200, r ?? null); }
    catch (e) { return send(400, { message: e.message, code: "P0001" }); }
  }
  if (p === "/functions/v1/notify") { const r = await fetch("http://127.0.0.1:8000", { method: "POST" }); return send(r.status, await r.json()); }
  if (p === "/test-sql") { await db.exec(Buffer.from(b, "latin1").toString()); return send(200, {}); } // moves the clock in the situations test
  if (p === "/google-token") { assert.match(b, /assertion=/); return send(200, { access_token: "gtok" }); }
  if (p === "/fcm") { const m = JSON.parse(b).message; got.push(m); return m.token === "dead" ? send(404, { error: "UNREGISTERED" }) : send(200, {}); }
  try { const f = p === "/" ? "/index.html" : p; const d = readFileSync("dist" + f); res.writeHead(200, { "content-type": MIME[extname(f)] ?? "text/plain" }); res.end(d); } catch { send(404, {}); }
}).listen(5100);
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", join(tmp, "k.pem"), "-out", join(tmp, "c.pem")], { stdio: "ignore" });
const web = []; https.createServer({ key: readFileSync(join(tmp, "k.pem")), cert: readFileSync(join(tmp, "c.pem")) }, async (q, r) => { web.push({ h: q.headers, n: (await body(q)).length }); r.writeHead(201); r.end(); }).listen(5101);
const v = webpush.generateVAPIDKeys(); const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
writeFileSync(join(tmp, "pre.ts"), `const f = globalThis.fetch; globalThis.fetch = (u, o) => String(u).includes("fcm.googleapis.com") ? f("http://127.0.0.1:5100/fcm", o) : f(u, o);`);
const fn = spawn("node_modules/.bin/deno", ["run", "-A", "--no-lock", "--node-modules-dir=none", "--preload", join(tmp, "pre.ts"), "supabase/functions/notify/index.ts"], { stdio: "inherit", env: { ...process.env, DENO_CERT: join(tmp, "c.pem"), NODE_EXTRA_CA_CERTS: join(tmp, "c.pem"), NO_PROXY: "localhost,127.0.0.1," + (process.env.NO_PROXY ?? ""), SUPABASE_URL: "http://127.0.0.1:5100", SUPABASE_SECRET_KEYS: '{"default":"sb_secret_test"}', VAPID_PUBLIC: v.publicKey, VAPID_PRIVATE: v.privateKey, FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: "p", client_email: "a@b", private_key: privateKey, token_uri: "http://127.0.0.1:5100/google-token" }) } });
for (let i = 0; i < 60; i++) { try { await fetch("http://127.0.0.1:8000", { method: "OPTIONS" }); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const ui = (s) => new Promise((ok, no) => { const c = spawn("python3", ["test/e2e_ui.py", s, tmp], { stdio: "inherit" }); c.on("exit", (x) => (x ? no(new Error("UI step failed: " + s)) : ok())); });
try {
  if (process.argv[2]) { await ui(process.argv[2]); console.log("Situations: all checks passed"); } else {
  await ui("join");
  const arun = (await db.query("select id from public.members where name='Arun'")).rows[0].id;
  assert.equal((await db.query("delete from public.devices where token='https://push.test/arun' returning member_id")).rows[0]?.member_id, arun, "allowing notifications registers the phone at once");
  const ec = createECDH("prime256v1"); ec.generateKeys();
  const sub = { endpoint: "https://localhost:5101/x", keys: { p256dh: ec.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") } };
  for (const [t, k, s] of [["good", "android", null], ["dead", "android", null], [sub.endpoint, "web", JSON.stringify(sub)]]) await db.query("insert into public.devices(token,member_id,kind,sub) values($1,$2,$3,$4)", [t, arun, k, s]);
  await ui("ask");
  await new Promise((r) => setTimeout(r, 1500));
  assert.deepEqual(got.map((m) => m.token).sort(), ["dead", "good"]); assert.equal(got[0].android.priority, "HIGH"); assert.equal(got[0].data.title, "Match vs Royals");
  assert.equal(web.length, 1); assert.ok(web[0].n > 50 && /vapid/.test(web[0].h.authorization));
  assert.equal((await db.query("select count(*)::int c from public.devices where token='dead'")).rows[0].c, 0);
  await ui("answer");
  console.log("End to end: all checks passed"); }
} finally { fn.kill(); setTimeout(() => process.exit(), 100); }
