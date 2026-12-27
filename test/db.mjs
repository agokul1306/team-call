// A throwaway Postgres with the same login helper and roles that Supabase has.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
export async function makeDb() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth, public to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('tc.uid', true), '')::uuid $$;
    grant execute on function auth.uid() to anon, authenticated, service_role;`);
  const sql = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
  await db.exec(sql); await db.exec(sql); // must be safe to run twice
  const rpc = (role, uid, fn, args = {}) => db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}; set local "tc.uid" = '${uid ?? ""}'`);
    const names = Object.keys(args);
    const vals = names.map((n) => (args[n] && typeof args[n] === "object" && !Array.isArray(args[n]) ? JSON.stringify(args[n]) : args[n]));
    const r = await tx.query(`select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`)}) as r`, vals);
    return r.rows[0].r;
  });
  return { db, rpc };
}
