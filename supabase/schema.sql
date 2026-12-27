-- Team Call database. Paste the whole file into Supabase > SQL Editor > Run.
-- Safe to run again: it never deletes your data.
-- Tables are closed to everyone (RLS on, no policies). The app can only use the
-- functions below, and each one checks who is calling.

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 40),
  code text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  user_id uuid not null unique,              -- one team per phone
  name text not null check (char_length(name) between 2 and 30),
  role text not null default 'player' check (role in ('admin','player')),
  joined_at timestamptz not null default now()
);
create unique index if not exists members_name on public.members (team_id, lower(name));
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  kind text not null check (kind in ('match','money','update','other')),
  title text not null check (char_length(title) between 2 and 90),
  detail text not null default '' check (char_length(detail) <= 400),
  options text[] not null check (cardinality(options) between 1 and 4),
  created_by uuid references public.members on delete set null,
  created_at timestamptz not null default now(),
  closes_at timestamptz,
  closed boolean not null default false,
  remind_minutes int not null default 60 check (remind_minutes = 0 or remind_minutes >= 15),
  last_sent_at timestamptz
);
create index if not exists questions_team on public.questions (team_id, created_at desc);
create table if not exists public.answers (
  question_id uuid not null references public.questions on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  choice int not null,
  at timestamptz not null default now(),
  primary key (question_id, member_id)
);
create table if not exists public.devices (
  token text primary key,                    -- Android push token, or web push address
  member_id uuid not null references public.members on delete cascade,
  kind text not null check (kind in ('android','web')),
  sub jsonb,
  seen_at timestamptz not null default now()
);

alter table public.questions
  add column if not exists starts_at timestamptz,            -- matches only
  add column if not exists place text not null default '',
  add column if not exists cancelled boolean not null default false,
  add column if not exists squad uuid[],
  add column if not exists result text check (result in ('won', 'lost', 'tied', 'off')),
  add column if not exists score text not null default '';
alter table public.teams add column if not exists color text not null default 'cherry';
alter table public.members
  add column if not exists shirt int check (shirt between 0 and 999),
  add column if not exists skill text not null default '';
alter table public.answers add column if not exists note text not null default '' check (char_length(note) <= 80);
create table if not exists public.alerts (                   -- short notes to captains, waiting to be sent
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions on delete cascade,
  about uuid not null references public.members on delete cascade,
  title text not null,
  body text not null
);
drop function if exists public.ask(text, text, text, text[], timestamptz, int);  -- older version

alter table public.alerts enable row level security;
revoke all on public.alerts from anon, authenticated;
alter table public.teams enable row level security;
alter table public.members enable row level security;
alter table public.questions enable row level security;
alter table public.answers enable row level security;
alter table public.devices enable row level security;
revoke all on public.teams, public.members, public.questions, public.answers, public.devices from anon, authenticated;

-- ---------- helpers (not callable from the app) ----------
create or replace function public.tc_me() returns public.members
language plpgsql stable security definer set search_path = '' as $$
declare m public.members;
begin
  select * into m from public.members where user_id = auth.uid();
  if m.id is null then raise exception 'You are not in a team yet.'; end if;
  return m;
end $$;

create or replace function public.tc_admin() returns public.members
language plpgsql stable security definer set search_path = '' as $$
declare m public.members := public.tc_me();
begin
  if m.role <> 'admin' then raise exception 'Only a captain can do this.'; end if;
  return m;
end $$;

create or replace function public.tc_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; hex text;
begin
  loop
    hex := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    c := '';
    for i in 0..6 loop
      -- three hex digits per letter; skip the fixed uuid digits by hashing
      c := c || substr(abc, 1 + (('x' || substr(md5(hex || i::text), 1, 7))::bit(28)::int % 31), 1);
    end loop;
    exit when not exists (select 1 from public.teams where code = c);
  end loop;
  return c;
end $$;

create or replace function public.tc_open(q public.questions) returns boolean
language sql stable set search_path = '' as $$
  select not q.closed and (q.closes_at is null or q.closes_at > now())
$$;

-- Tells everyone something. The captain who sent it does not have to tap "Got it".
create or replace function public.tc_tell(m public.members, title text, detail text) returns void
language plpgsql security definer set search_path = '' as $$
declare qid uuid;
begin
  insert into public.questions (team_id, kind, title, detail, options, created_by, closes_at)
  values (m.team_id, 'update', left(tc_tell.title, 90), left(tc_tell.detail, 400), array['Got it'], m.id, now() + interval '3 days')
  returning id into qid;
  insert into public.answers (question_id, member_id, choice) values (qid, m.id, 0);
end $$;

-- ---------- everything the app shows, in one call ----------
create or replace function public.state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; t public.teams;
begin
  select * into m from public.members where user_id = auth.uid();
  if m.id is null then return null; end if;
  select * into t from public.teams where id = m.team_id;
  return jsonb_build_object(
    'me', jsonb_build_object('id', m.id, 'name', m.name, 'role', m.role),
    'team', jsonb_build_object('name', t.name, 'code', t.code, 'color', t.color),
    'record', (select jsonb_build_object('won', count(*) filter (where result = 'won'), 'lost', count(*) filter (where result = 'lost'),
                 'tied', count(*) filter (where result = 'tied')) from public.questions where team_id = m.team_id and kind = 'match'),
    'members', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'role', p.role, 'shirt', p.shirt, 'skill', p.skill,
                  -- matches already played since this player joined, how many they said In to, and how often they were picked
                  'matches', g.n, 'in', g.said_in, 'picked', g.picked) order by p.role, lower(p.name))
                from public.members p cross join lateral (
                  select count(*) n, count(*) filter (where a.choice = 0) said_in, count(*) filter (where p.id = any (q.squad)) picked
                  from public.questions q left join public.answers a on a.question_id = q.id and a.member_id = p.id
                  where q.team_id = m.team_id and q.kind = 'match' and not q.cancelled and q.starts_at between p.joined_at and now()) g
                where p.team_id = m.team_id),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'kind', q.kind, 'title', q.title, 'detail', q.detail, 'options', q.options,
        'by', (select name from public.members where id = q.created_by),
        'at', q.created_at, 'closesAt', q.closes_at, 'open', public.tc_open(q),
        'startsAt', q.starts_at, 'place', q.place, 'cancelled', q.cancelled, 'squad', q.squad,
        'result', q.result, 'score', q.score,
        'remind', q.remind_minutes, 'lastSentAt', q.last_sent_at,
        'mine', (select choice from public.answers where question_id = q.id and member_id = m.id),
        'answered', (select count(*) from public.answers where question_id = q.id),
        -- money answers are private: players only see their own
        'answers', case when m.role = 'admin' or q.kind <> 'money' then coalesce(
          (select jsonb_object_agg(member_id, choice) from public.answers where question_id = q.id), '{}'::jsonb) end,
        'notes', case when m.role = 'admin' or q.kind <> 'money' then coalesce(
          (select jsonb_object_agg(member_id, note) from public.answers where question_id = q.id and note <> ''), '{}'::jsonb) else '{}'::jsonb end
      ) order by q.created_at desc)
      from (select * from public.questions where team_id = m.team_id order by created_at desc limit 60) q), '[]'::jsonb));
end $$;

-- ---------- joining ----------
create or replace function public.create_team(team_name text, my_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then raise exception 'You are already in a team.'; end if;
  insert into public.teams (name, code) values (trim(team_name), public.tc_code()) returning id into tid;
  insert into public.members (team_id, user_id, name, role) values (tid, auth.uid(), trim(my_name), 'admin');
end $$;

create or replace function public.join_team(team_code text, my_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then raise exception 'You are already in a team.'; end if;
  select id into tid from public.teams where code = upper(regexp_replace(team_code, '\s', '', 'g'));
  if tid is null then raise exception 'That team code is not right. Check it with your captain.'; end if;
  if exists (select 1 from public.members where team_id = tid and lower(name) = lower(trim(my_name))) then
    raise exception 'That name is already in the team. Add your initial, or ask the captain to remove the old one.';
  end if;
  insert into public.members (team_id, user_id, name) values (tid, auth.uid(), trim(my_name));
end $$;

-- ---------- asking and answering ----------
create or replace function public.ask(kind text, title text, detail text, options text[], closes_at timestamptz, remind int, starts_at timestamptz default null, place text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin(); qid uuid; o text;
begin
  if closes_at is not null and closes_at <= now() then raise exception 'The answer-by time is already over.'; end if;
  if starts_at is not null and starts_at <= now() then raise exception 'The match time is already over.'; end if;
  if char_length(place) > 80 then raise exception 'Keep the ground name under 80 letters.'; end if;
  foreach o in array options loop
    if o is null or char_length(trim(o)) not between 1 and 30 then raise exception 'Each answer needs 1 to 30 letters.'; end if;
  end loop;
  insert into public.questions (team_id, kind, title, detail, options, created_by, closes_at, remind_minutes, starts_at, place)
  values (m.team_id, ask.kind, trim(ask.title), trim(coalesce(ask.detail, '')), ask.options, m.id,
    least(ask.closes_at, ask.starts_at), ask.remind, ask.starts_at, trim(coalesce(ask.place, '')))  -- answers stop when the match starts
  returning id into qid;
  if ask.kind = 'update' then insert into public.answers (question_id, member_id, choice) values (qid, m.id, 0); end if;
  return qid;
end $$;

create or replace function public.answer(qid uuid, pick int) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_me(); q public.questions; old int;
begin
  select * into q from public.questions where id = qid and team_id = m.team_id;
  if q.id is null then raise exception 'This question was removed.'; end if;
  if not public.tc_open(q) then raise exception 'This question is closed.'; end if;
  if pick is null or pick < 0 or pick >= cardinality(q.options) then raise exception 'Pick one of the answers.'; end if;
  select choice into old from public.answers where question_id = qid and member_id = m.id;
  if q.kind = 'match' and old = 0 and pick <> 0 then   -- a player dropped out: warn the captains
    delete from public.alerts where question_id = qid and about = m.id;
    insert into public.alerts (question_id, about, title, body)
    values (qid, m.id, m.name || ' dropped out', q.title || case when m.id = any (q.squad) then '. They were in your playing XI.' else '' end);
  end if;
  insert into public.answers (question_id, member_id, choice) values (qid, m.id, pick)
  on conflict (question_id, member_id) do update set choice = excluded.choice, at = now();
end $$;

-- For a player who phoned the captain instead.
create or replace function public.answer_for(qid uuid, member uuid, pick int) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin(); q public.questions;
begin
  select * into q from public.questions where id = qid and team_id = m.team_id;
  if q.id is null or not public.tc_open(q) then raise exception 'This question is closed.'; end if;
  if not exists (select 1 from public.members where id = member and team_id = m.team_id) then raise exception 'That player is not in the team.'; end if;
  if pick is null or pick < 0 or pick >= cardinality(q.options) then raise exception 'Pick one of the answers.'; end if;
  insert into public.answers (question_id, member_id, choice) values (qid, member, pick)
  on conflict (question_id, member_id) do update set choice = excluded.choice, at = now();
end $$;

create or replace function public.announce_squad(qid uuid, players uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin(); q public.questions; names text; n int;
begin
  select * into q from public.questions where id = qid and team_id = m.team_id and kind = 'match' and not cancelled;
  if q.id is null then raise exception 'This match is not on.'; end if;
  select string_agg(name, ', ' order by array_position(players, id)), count(*) into names, n
  from public.members where team_id = m.team_id and id = any (players);
  if n = 0 or n > 12 or n <> cardinality(players) then raise exception 'Pick 1 to 12 players.'; end if;
  update public.questions set squad = players where id = qid;
  perform public.tc_tell(m, 'Playing XI: ' || q.title, names);
end $$;

create or replace function public.cancel_match(qid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin(); q public.questions;
begin
  update public.questions set closed = true, cancelled = true
  where id = qid and team_id = m.team_id and kind = 'match' and not cancelled returning * into q;
  if q.id is null then raise exception 'This match is already cancelled.'; end if;
  perform public.tc_tell(m, 'Cancelled: ' || q.title, 'This match is not happening.');
end $$;

create or replace function public.close_question(qid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin();
begin
  update public.questions set closed = true where id = qid and team_id = m.team_id;
end $$;

create or replace function public.remind_now(qid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin();
begin
  update public.questions set last_sent_at = null
  where id = qid and team_id = m.team_id and (last_sent_at is null or last_sent_at < now() - interval '1 minute');
  if not found then raise exception 'A reminder just went out. Try again in a minute.'; end if;
end $$;

-- ---------- managing the team ----------
create or replace function public.set_role(member uuid, new_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin();
begin
  if member = m.id then raise exception 'You cannot change your own role.'; end if;
  update public.members set role = new_role where id = member and team_id = m.team_id;
end $$;

create or replace function public.remove_member(member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin();
begin
  if member = m.id then raise exception 'You cannot remove yourself.'; end if;
  delete from public.members where id = member and team_id = m.team_id;
end $$;

create or replace function public.rename_me(my_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_me();
begin
  if exists (select 1 from public.members where team_id = m.team_id and id <> m.id and lower(name) = lower(trim(my_name))) then
    raise exception 'Someone in the team already has that name.';
  end if;
  update public.members set name = trim(my_name) where id = m.id;
end $$;

create or replace function public.save_me(my_name text, shirt int, skill text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_me();
begin
  if save_me.shirt is not null and save_me.shirt not between 0 and 999 then raise exception 'Shirt numbers go from 0 to 999.'; end if;
  if save_me.skill not in ('', 'Batter', 'Bowler', 'All-rounder', 'Keeper') then raise exception 'Pick one of the roles.'; end if;
  perform public.rename_me(my_name);
  update public.members p set shirt = save_me.shirt, skill = save_me.skill where p.id = m.id;
end $$;

create or replace function public.set_color(new_color text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin();
begin
  if new_color not in ('cherry', 'royal', 'green', 'orange', 'purple', 'black') then raise exception 'Pick one of the colours.'; end if;
  update public.teams set color = new_color where id = m.team_id;
end $$;

-- "Coming 10 minutes late", next to your own answer.
create or replace function public.add_note(qid uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_me();
begin
  if char_length(trim(add_note.note)) > 80 then raise exception 'Keep the note under 80 letters.'; end if;
  update public.answers a set note = trim(add_note.note) where a.question_id = qid and a.member_id = m.id;
  if not found then raise exception 'Answer first, then add a note.'; end if;
end $$;

create or replace function public.set_result(qid uuid, result text, score text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin();
begin
  if set_result.result not in ('won', 'lost', 'tied', 'off') then raise exception 'Pick a result.'; end if;
  if char_length(set_result.score) > 80 then raise exception 'Keep the score under 80 letters.'; end if;
  update public.questions q set result = set_result.result, score = trim(set_result.score), closed = true
  where q.id = qid and q.team_id = m.team_id and q.kind = 'match' and not q.cancelled and (q.starts_at is null or q.starts_at <= now());
  if not found then raise exception 'You can add the result once the match has started.'; end if;
end $$;

-- Change a match. ask_again clears every answer and asks the whole team from the start; otherwise they get an update.
create or replace function public.edit_match(qid uuid, title text, detail text, starts_at timestamptz, place text, ask_again boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin(); q public.questions;
begin
  select * into q from public.questions x where x.id = qid and x.team_id = m.team_id and x.kind = 'match' and not x.cancelled;
  if q.id is null then raise exception 'This match is not on.'; end if;
  if edit_match.starts_at is null or edit_match.starts_at <= now() then raise exception 'The match time is already over.'; end if;
  if char_length(edit_match.place) > 80 then raise exception 'Keep the ground name under 80 letters.'; end if;
  update public.questions x set title = trim(edit_match.title), detail = trim(edit_match.detail), place = trim(edit_match.place),
    starts_at = edit_match.starts_at,
    -- keep an earlier answer-by time only while it is still ahead of us
    closes_at = case when q.closes_at < q.starts_at and q.closes_at > now() then least(q.closes_at, edit_match.starts_at) else edit_match.starts_at end,
    closed = case when ask_again then false else x.closed end,
    squad = case when ask_again then null else x.squad end,
    last_sent_at = case when ask_again then null else x.last_sent_at end
  where x.id = qid;
  if ask_again then
    delete from public.answers a where a.question_id = qid;
  else
    perform public.tc_tell(m, 'Match changed: ' || trim(edit_match.title),
      to_char(edit_match.starts_at at time zone 'Asia/Kolkata', 'FMDy, FMDD Mon, FMHH12:MI am')
      || case when trim(edit_match.place) <> '' then ', ' || trim(edit_match.place) else '' end);
  end if;
end $$;

create or replace function public.leave_team() returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_me();
begin
  if m.role = 'admin' and not exists (select 1 from public.members where team_id = m.team_id and id <> m.id and role = 'admin') then
    raise exception 'You are the only captain. Make someone else a captain first.';
  end if;
  delete from public.members where id = m.id;
end $$;

create or replace function public.new_code() returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin();
begin
  update public.teams set code = public.tc_code() where id = m.team_id;
end $$;

-- ---------- notifications ----------
create or replace function public.register_device(kind text, token text, sub jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_me();
begin
  if kind = 'web' and token !~ '^https://' then raise exception 'Bad push address.'; end if;
  insert into public.devices (token, member_id, kind, sub) values (register_device.token, m.id, register_device.kind, register_device.sub)
  on conflict on constraint devices_pkey do update
    set member_id = excluded.member_id, kind = excluded.kind, sub = excluded.sub, seen_at = now();
end $$;

-- Picks every question that is due a push and marks it sent, so two callers never send twice.
-- New questions go at once. Repeat reminders wait from 10 pm to 7 am, India time.
create or replace function public.claim_due() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare out jsonb; hr int := extract(hour from now() at time zone 'Asia/Kolkata');
begin
  with due as (
    select q.id, q.last_sent_at is not null as again from public.questions q
    where public.tc_open(q) and (
      q.last_sent_at is null
      or (q.remind_minutes > 0 and hr between 7 and 21
          and q.last_sent_at + make_interval(mins => q.remind_minutes) <= now()))
    for update skip locked
  ), sent as (
    update public.questions q set last_sent_at = now() from due where q.id = due.id
    returning q.*, due.again
  )
  select jsonb_agg(jsonb_build_object(
    'id', s.id, 'kind', s.kind, 'title', s.title, 'detail', s.detail, 'options', s.options, 'again', s.again,
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object('token', d.token, 'kind', d.kind, 'sub', d.sub))
      from public.devices d join public.members mm on mm.id = d.member_id
      where mm.team_id = s.team_id
        and not exists (select 1 from public.answers a where a.question_id = s.id and a.member_id = mm.id)
    ), '[]'::jsonb))) into out from sent s;
  with gone as (delete from public.alerts where id is not null returning *)  -- Supabase refuses a delete without a filter
  select coalesce(out, '[]'::jsonb) || coalesce(jsonb_agg(jsonb_build_object(
    'id', g.question_id, 'kind', 'info', 'title', g.title, 'detail', g.body, 'options', '[]'::jsonb, 'again', false,
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object('token', d.token, 'kind', d.kind, 'sub', d.sub))
      from public.devices d join public.members c on c.id = d.member_id
      where c.role = 'admin' and c.id <> g.about
        and c.team_id = (select team_id from public.members where id = g.about)
    ), '[]'::jsonb))), '[]'::jsonb) into out from gone g;
  return out;
end $$;

create or replace function public.drop_devices(tokens text[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.devices where token = any (tokens)
$$;

-- ---------- who may call what ----------
revoke execute on function
  public.tc_me(), public.tc_admin(), public.tc_tell(public.members, text, text), public.tc_code(), public.tc_open(public.questions), public.state(),
  public.create_team(text, text), public.join_team(text, text),
  public.ask(text, text, text, text[], timestamptz, int, timestamptz, text), public.answer_for(uuid, uuid, int),
  public.announce_squad(uuid, uuid[]), public.cancel_match(uuid), public.rename_me(text), public.leave_team(), public.answer(uuid, int),
  public.save_me(text, int, text), public.set_color(text), public.add_note(uuid, text), public.set_result(uuid, text, text),
  public.edit_match(uuid, text, text, timestamptz, text, boolean),
  public.close_question(uuid), public.remind_now(uuid), public.set_role(uuid, text), public.remove_member(uuid),
  public.new_code(), public.register_device(text, text, jsonb), public.claim_due(), public.drop_devices(text[])
from public, anon, authenticated;
grant execute on function
  public.state(), public.create_team(text, text), public.join_team(text, text),
  public.ask(text, text, text, text[], timestamptz, int, timestamptz, text), public.answer_for(uuid, uuid, int),
  public.announce_squad(uuid, uuid[]), public.cancel_match(uuid), public.rename_me(text), public.leave_team(), public.answer(uuid, int),
  public.save_me(text, int, text), public.set_color(text), public.add_note(uuid, text), public.set_result(uuid, text, text),
  public.edit_match(uuid, text, text, timestamptz, text, boolean),
  public.close_question(uuid), public.remind_now(uuid), public.set_role(uuid, text), public.remove_member(uuid),
  public.new_code(), public.register_device(text, text, jsonb)
to authenticated;
grant execute on function public.claim_due(), public.drop_devices(text[]) to service_role;
