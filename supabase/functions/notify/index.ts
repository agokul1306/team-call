// Sends every question that is due to the phones that have not answered it.
// It takes no input and only sends what the database says is due, so it needs no login.
import webpush from "npm:web-push@3.6.7";

const env = (k: string) => Deno.env.get(k) ?? "";
const url = env("SUPABASE_URL");
const key = env("SUPABASE_SECRET_KEYS") ? JSON.parse(env("SUPABASE_SECRET_KEYS")).default : env("SUPABASE_SERVICE_ROLE_KEY");

async function rpc(name: string, args: unknown = {}) {
  const headers: Record<string, string> = { apikey: key, "content-type": "application/json" };
  if (key.startsWith("eyJ")) headers.authorization = `Bearer ${key}`; // older projects
  const r = await fetch(`${url}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${name}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
}

const b64 = (d: string | ArrayBuffer) =>
  btoa(typeof d === "string" ? d : String.fromCharCode(...new Uint8Array(d))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function googleToken(sa: { client_email: string; private_key: string; token_uri: string }) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64(JSON.stringify({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: sa.token_uri, iat: now, exp: now + 3600,
  }));
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  const k = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k, new TextEncoder().encode(head));
  const r = await fetch(sa.token_uri, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${b64(sig)}` }),
  });
  if (!r.ok) throw new Error(`Google login: ${r.status} ${await r.text()}`);
  return (await r.json()).access_token as string;
}

type Device = { token: string; kind: "android" | "web"; sub: unknown };
type Due = { id: string; kind: string; title: string; detail: string; options: string[]; again: boolean; devices: Device[] };

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const due: Due[] = await rpc("claim_due");
    const devices = due.flatMap((q) => q.devices);
    const sa = env("FCM_SERVICE_ACCOUNT") ? JSON.parse(env("FCM_SERVICE_ACCOUNT")) : null;
    const token = sa && devices.some((d) => d.kind === "android") ? await googleToken(sa) : null;
    const web = Boolean(env("VAPID_PRIVATE"));
    if (web) webpush.setVapidDetails(env("VAPID_SUBJECT") || "https://supabase.com", env("VAPID_PUBLIC"), env("VAPID_PRIVATE"));

    const dead: string[] = [];
    let sent = 0, failed = 0;
    await Promise.all(due.flatMap((q) => q.devices.map(async (d) => {
      const msg = {
        qid: q.id, kind: q.kind, title: (q.again ? "Reminder: " : "") + q.title,
        body: q.detail || "Your team is waiting for your answer.", options: JSON.stringify(q.options),
      };
      try {
        if (d.kind === "web") {
          if (!web) return;
          await webpush.sendNotification(d.sub as webpush.PushSubscription, JSON.stringify(msg), { TTL: 86400, urgency: "high" });
        } else {
          if (!token) return;
          const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
            method: "POST",
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify({ message: { token: d.token, data: msg, android: { priority: "HIGH", ttl: "86400s" } } }),
          });
          if (!r.ok) throw Object.assign(new Error(await r.text()), { statusCode: r.status });
          await r.body?.cancel();
        }
        sent++;
      } catch (e) {
        failed++;
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(d.token); // app removed from that phone
        else console.error("push failed", d.kind, code, String(e));
      }
    })));
    if (dead.length) await rpc("drop_devices", { tokens: dead });
    return Response.json({ questions: due.length, sent, failed }, { headers: cors });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not send. See the function logs." }, { status: 500, headers: cors });
  }
});
