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
alter table public.answers add column if not exists paid boolean not null default false;  -- collections: the captain ticks who has paid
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


-- ---------- matches (version 3) ----------
create table if not exists public.series (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  kind text not null check (kind in ('bo3', 'bo5', 'tournament')),
  name text not null check (char_length(name) between 2 and 60),
  created_at timestamptz not null default now()
);
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  series_id uuid references public.series on delete cascade,
  no int not null default 1,                 -- its place in the series
  round text not null default '',            -- tournaments: League, Semi-final...
  opponent text not null check (char_length(opponent) between 1 and 90),
  overs int not null default 20 check (overs between 1 and 90),
  side int not null default 11 check (side between 2 and 15),
  starts_at timestamptz,
  place text not null default '' check (char_length(place) <= 80),
  detail text not null default '' check (char_length(detail) <= 400),
  cancelled boolean not null default false,
  -- a player is a member id, or 'g:Name' for a guest, or 'o:Name' for the other team
  xi text[], names jsonb not null default '{}', cap text, keeper text,
  scorer uuid references public.members on delete set null,
  toss_us boolean, toss_bat boolean,         -- did we win it; did the winner choose to bat
  closed int not null default 0,             -- innings ended by hand
  result text check (result in ('won', 'lost', 'tied', 'off')),
  score text not null default '', potm text,
  created_at timestamptz not null default now()
);
create index if not exists matches_team on public.matches (team_id, starts_at desc);
create table if not exists public.balls (
  match_id uuid not null references public.matches on delete cascade,
  inn int not null check (inn in (1, 2)),
  seq int not null,
  r int not null, x text, xr int not null, w text, o text, s text not null, n text not null, b text not null, f text,
  by_member uuid references public.members on delete set null,
  at timestamptz not null default now(),
  primary key (match_id, inn, seq)
);
alter table public.questions add column if not exists match_id uuid references public.matches on delete cascade;
alter table public.series enable row level security;
alter table public.matches enable row level security;
alter table public.balls enable row level security;
revoke all on public.series, public.matches, public.balls from anon, authenticated;
drop function if exists public.ask(text, text, text, text[], timestamptz, int, timestamptz, text, uuid);
drop function if exists public.tc_tell(public.members, text, text, uuid), public.tc_match_title(public.matches), public.tc_match(uuid, public.members),
  public.tc_scoring(uuid), public.tc_ask_match(public.members, public.matches, boolean, int), public.tc_when(timestamptz, text), public.tc_mid(uuid);

-- Matches made in earlier versions were only questions. Give each one a match of its own.
do $$ declare q record; mid uuid; begin
  for q in select * from public.questions where kind = 'match' and match_id is null loop
    insert into public.matches (team_id, opponent, starts_at, place, detail, cancelled, xi, names, result, score, created_at)
    values (q.team_id, regexp_replace(q.title, '^.*\mvs?\.?\s+', '', 'i'), q.starts_at, q.place, q.detail, q.cancelled, q.squad::text[],
      coalesce((select jsonb_object_agg(id, name) from public.members where id = any (q.squad)), '{}'::jsonb), q.result, q.score, q.created_at)
    returning id into mid;
    update public.questions set match_id = mid where id = q.id;
  end loop;
end $$;

-- ---------- roles, team requests and innings totals (version 4) ----------
-- admin: runs the team. captain: runs matches. scorer: toss, score, result. player: answers.
alter table public.members drop constraint if exists members_role_check;
alter table public.members add constraint members_role_check check (role in ('admin', 'captain', 'scorer', 'player'));
alter table public.members add column if not exists is_captain boolean not null default false;  -- an admin who is also the captain
alter table public.teams
  add column if not exists town text not null default '',
  add column if not exists ground text not null default '',
  add column if not exists about text not null default '';
alter table public.matches add column if not exists totals jsonb not null default '{}';  -- {"1": {"r": 120, "w": 6, "b": 120}}
alter table public.devices alter column member_id drop not null;
alter table public.devices add column if not exists user_id uuid;
update public.devices d set user_id = m.user_id from public.members m where m.id = d.member_id and d.user_id is null;
drop function if exists public.finish_match(uuid, text, text, text);

create table if not exists public.super_admins (user_id uuid primary key, added_at timestamptz not null default now());
create table if not exists public.team_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  team_name text not null check (char_length(team_name) between 2 and 40),
  town text not null default '' check (char_length(town) <= 60),
  person text not null check (char_length(person) between 2 and 30),
  contact text not null default '' check (char_length(contact) <= 60),
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'rejected')),
  reason text not null default '' check (char_length(reason) <= 200),
  created_at timestamptz not null default now()
);
create unique index if not exists one_waiting_request on public.team_requests (user_id) where status = 'waiting';
create table if not exists public.notices (                  -- pushes for one person, waiting to be sent
  id uuid primary key default gen_random_uuid(), user_id uuid not null, title text not null, body text not null
);
alter table public.super_admins enable row level security;
alter table public.team_requests enable row level security;
alter table public.notices enable row level security;
revoke all on public.super_admins, public.team_requests, public.notices from anon, authenticated;

-- The person who started the very first team looks after the app.
insert into public.super_admins (user_id)
select m.user_id from public.members m join public.teams t on t.id = m.team_id
where m.role = 'admin' and not exists (select 1 from public.super_admins) order by t.created_at, m.joined_at limit 1
on conflict do nothing;

-- ---------- changing phones, match reminders (version 5) ----------
create table if not exists public.move_codes (
  code text primary key,
  member_id uuid not null references public.members on delete cascade,
  boss boolean not null default false,       -- also moves the app admin role; only for a code made on the own phone
  expires_at timestamptz not null
);
alter table public.move_codes enable row level security;
revoke all on public.move_codes from anon, authenticated;
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'matches' and column_name = 'reminded') then
    alter table public.matches add column reminded boolean not null default false;
    update public.matches set reminded = true where starts_at < now() + interval '12 hours';  -- no late reminder on the day of the upgrade
  end if;
end $$;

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
  if m.role <> 'admin' then raise exception 'Only the team admin can do this.'; end if;
  return m;
end $$;

create or replace function public.tc_captain() returns public.members
language plpgsql stable security definer set search_path = '' as $$
declare m public.members := public.tc_me();
begin
  if m.role not in ('admin', 'captain') then raise exception 'Only a captain can do this.'; end if;
  return m;
end $$;

create or replace function public.tc_boss() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.super_admins where user_id = auth.uid()) then raise exception 'Only the app admin can do this.'; end if;
  return auth.uid();
end $$;

create or replace function public.tc_check_team(team_name text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if char_length(trim(coalesce(team_name, ''))) not between 2 and 40 then raise exception 'A team name needs 2 to 40 letters.'; end if;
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

-- ---------- starting a team ----------
create or replace function public.tc_new_team(who uuid, person text, team_name text, town text) returns void
language plpgsql security definer set search_path = '' as $$
declare tid uuid;
begin
  insert into public.teams (name, code, town) values (trim(team_name), public.tc_code(), trim(coalesce(town, ''))) returning id into tid;
  insert into public.members (team_id, user_id, name, role) values (tid, who, trim(person), 'admin');
end $$;

-- A new team waits for the app admin. Only the very first one starts at once, and its creator becomes the app admin.
create or replace function public.request_team(team_name text, my_name text, town text, contact text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then raise exception 'You are already in a team.'; end if;
  perform public.tc_check_team(team_name);
  if char_length(trim(coalesce(my_name, ''))) not between 2 and 30 then raise exception 'Your name needs 2 to 30 letters.'; end if;
  if not exists (select 1 from public.super_admins) then
    insert into public.super_admins (user_id) values (auth.uid());
    perform public.tc_new_team(auth.uid(), my_name, team_name, town);
    return;
  end if;
  if exists (select 1 from public.super_admins where user_id = auth.uid()) then
    perform public.tc_new_team(auth.uid(), my_name, team_name, town);
    return;
  end if;
  if (select count(*) from public.team_requests where status = 'waiting') >= 200 then raise exception 'Too many teams are waiting right now. Try again tomorrow.'; end if;
  delete from public.team_requests where user_id = auth.uid();
  insert into public.team_requests (user_id, team_name, town, person, contact) values (auth.uid(), trim(team_name), trim(coalesce(town, '')), trim(my_name), trim(coalesce(contact, '')));
  insert into public.notices (user_id, title, body) select user_id, 'New team request: ' || trim(team_name), trim(my_name) || ' wants to start a team. Open the app to approve it.' from public.super_admins;
end $$;

-- For apps that have not been updated yet.
create or replace function public.create_team(team_name text, my_name text) returns void
language sql security definer set search_path = '' as $$ select public.request_team(team_name, my_name, '', '') $$;

create or replace function public.cancel_request() returns void
language sql security definer set search_path = '' as $$ delete from public.team_requests where user_id = auth.uid() $$;

create or replace function public.decide_request(rid uuid, approve boolean, why text) returns void
language plpgsql security definer set search_path = '' as $$
declare boss uuid := public.tc_boss(); q public.team_requests;
begin
  select * into q from public.team_requests where id = rid and status = 'waiting' for update;
  if q.id is null then raise exception 'This request was already answered or taken back.'; end if;
  if approve then
    if exists (select 1 from public.members where user_id = q.user_id) then raise exception '% has joined another team in the meantime.', q.person; end if;
    perform public.tc_new_team(q.user_id, q.person, q.team_name, q.town);
    update public.team_requests set status = 'approved' where id = rid;
    insert into public.notices (user_id, title, body) values (q.user_id, q.team_name || ' is approved', 'You are the admin. Open the app to set up your team.');
  else
    update public.team_requests set status = 'rejected', reason = left(trim(coalesce(why, '')), 200) where id = rid;
    insert into public.notices (user_id, title, body) values (q.user_id, q.team_name || ' was not approved', coalesce(nullif(left(trim(why), 200), ''), 'Open the app for details.'));
  end if;
end $$;

-- The app admin gives a team a new admin, for example when the old one lost their phone.
create or replace function public.make_admin(member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare boss uuid := public.tc_boss(); m public.members;
begin
  update public.members set is_captain = is_captain or role = 'captain', role = 'admin' where id = member returning * into m;
  if m.id is null then raise exception 'That person is not in the team any more.'; end if;
  insert into public.notices (user_id, title, body) select m.user_id, 'You are now the admin of ' || name, 'Open the app to manage your team.' from public.teams where id = m.team_id and m.user_id <> boss;
end $$;

-- Everything one phone needs: its team, its own request, and the app admin's lists.
create or replace function public.home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then return null; end if;
  return jsonb_build_object('state', public.state(),
    'request', (select jsonb_build_object('team', team_name, 'status', status, 'reason', reason, 'at', created_at) from public.team_requests
                where user_id = auth.uid() and status <> 'approved' order by created_at desc limit 1),
    'boss', case when exists (select 1 from public.super_admins where user_id = auth.uid()) then jsonb_build_object(
      'requests', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'team', team_name, 'town', town, 'person', person, 'contact', contact, 'at', created_at) order by created_at)
                   from public.team_requests where status = 'waiting'), '[]'::jsonb),
      'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'town', t.town, 'at', t.created_at,
                    'matches', (select count(*) from public.matches where team_id = t.id and not cancelled),
                    'members', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'role', p.role) order by p.role, lower(p.name)) from public.members p where p.team_id = t.id)) order by t.created_at)
                   from public.teams t), '[]'::jsonb)) end);
end $$;

-- ---------- joining ----------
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
  delete from public.team_requests where user_id = auth.uid() and status <> 'approved';
end $$;

-- ---------- matches: helpers ----------
create or replace function public.tc_match_title(m public.matches) returns text
language sql stable security definer set search_path = '' as $$
  select left(case when s.kind in ('bo3', 'bo5') then 'Match ' || m.no || ' of ' || right(s.kind, 1)
    when m.round <> '' then m.round else 'Match' end || ' vs ' || m.opponent, 90)
  from (select 1) one left join public.series s on s.id = m.series_id
$$;

create or replace function public.tc_match(mid uuid, me public.members) returns public.matches
language plpgsql stable security definer set search_path = '' as $$
declare x public.matches;
begin
  select * into x from public.matches where id = mid and team_id = me.team_id;
  if x.id is null then raise exception 'This match was removed.'; end if;
  return x;
end $$;

-- The match, for someone allowed to score it: any captain, or the scorer the captain chose.
create or replace function public.tc_scoring(mid uuid) returns public.matches
language plpgsql stable security definer set search_path = '' as $$
declare me public.members := public.tc_me(); x public.matches := public.tc_match(mid, me);
begin
  if me.role = 'player' and x.scorer is distinct from me.id then raise exception 'Only a captain or a scorer can do this.'; end if;
  if x.cancelled then raise exception 'This match is cancelled.'; end if;
  return x;
end $$;

-- Tells everyone something. The captain who sent it does not have to tap "Got it".
create or replace function public.tc_tell(m public.members, title text, detail text, mid uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare qid uuid;
begin
  insert into public.questions (team_id, kind, title, detail, options, created_by, closes_at, match_id)
  values (m.team_id, 'update', left(tc_tell.title, 90), left(tc_tell.detail, 400), array['Got it'], m.id, now() + interval '3 days', mid)
  returning id into qid;
  insert into public.answers (question_id, member_id, choice) values (qid, m.id, 0);
end $$;

create or replace function public.tc_ask_match(me public.members, x public.matches, unsure boolean, remind int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if x.starts_at is null or x.starts_at <= now() then raise exception 'The match time is already over.'; end if;
  insert into public.questions (team_id, kind, title, detail, options, created_by, closes_at, remind_minutes, match_id)
  values (x.team_id, 'match', public.tc_match_title(x), x.detail, case when unsure then array['In', 'Out', 'Not sure yet'] else array['In', 'Out'] end,
    me.id, x.starts_at, remind, x.id);
end $$;

create or replace function public.tc_when(t timestamptz, place text) returns text
language sql stable set search_path = '' as $$
  select coalesce(to_char(t at time zone 'Asia/Kolkata', 'FMDy, FMDD Mon, FMHH12:MI am'), '') || case when trim(place) <> '' then ', ' || trim(place) else '' end
$$;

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
    'team', jsonb_build_object('name', t.name, 'code', t.code, 'color', t.color, 'town', t.town, 'ground', t.ground, 'about', t.about),
    'record', (select jsonb_build_object('won', count(*) filter (where result = 'won'), 'lost', count(*) filter (where result = 'lost'),
                 'tied', count(*) filter (where result = 'tied')) from public.matches where team_id = m.team_id and not cancelled),
    'members', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'role', p.role, 'captain', p.role = 'captain' or (p.role = 'admin' and p.is_captain), 'shirt', p.shirt, 'skill', p.skill,
                  -- matches already played since this player joined, how many they said In to, and how often they were picked
                  'alerts', case when m.role in ('admin', 'captain') then exists (select 1 from public.devices where member_id = p.id) end,
                  'matches', g.n, 'in', g.said_in, 'picked', g.picked, 'runs', b.runs, 'wickets', b.wickets) order by array_position(array['admin', 'captain', 'scorer', 'player'], p.role), lower(p.name))
                from public.members p cross join lateral (
                  select count(*) n, count(*) filter (where p.id::text = any (x.xi) or exists (
                      select 1 from public.questions q join public.answers a on a.question_id = q.id
                      where q.match_id = x.id and q.kind = 'match' and a.member_id = p.id and a.choice = 0)) said_in,
                    count(*) filter (where p.id::text = any (x.xi)) picked
                  from public.matches x where x.team_id = m.team_id and not x.cancelled and x.starts_at between p.joined_at and now()) g
                cross join lateral (
                  select coalesce(sum(z.r) filter (where z.s = p.id::text), 0) runs,
                    count(*) filter (where z.b = p.id::text and z.w is not null and z.w <> 'run out') wickets
                  from public.balls z where z.match_id in (select id from public.matches where team_id = m.team_id) and p.id::text in (z.s, z.b)) b
                where p.team_id = m.team_id),
    'series', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'name', name) order by created_at desc)
                from public.series where team_id = m.team_id), '[]'::jsonb),
    'matches', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'seriesId', x.series_id, 'no', x.no, 'round', x.round, 'title', public.tc_match_title(x),
        'opponent', x.opponent, 'overs', x.overs, 'side', x.side, 'startsAt', x.starts_at, 'place', x.place, 'detail', x.detail, 'cancelled', x.cancelled,
        'xi', x.xi, 'names', x.names, 'cap', x.cap, 'keeper', x.keeper, 'scorer', x.scorer, 'tossUs', x.toss_us, 'tossBat', x.toss_bat,
        'closed', x.closed, 'result', x.result, 'score', x.score, 'potm', x.potm,
        'qid', (select id from public.questions where match_id = x.id and kind = 'match' order by created_at desc limit 1),
        'totals', x.totals,
        -- a total typed in counts before the balls
        'innings', coalesce((select jsonb_agg(jsonb_build_object('runs', coalesce((x.totals->k.i::text->>'r')::int, i.runs), 'wkts', coalesce((x.totals->k.i::text->>'w')::int, i.wkts),
              'balls', coalesce((x.totals->k.i::text->>'b')::int, i.legal)) order by k.i)
          from (values (1), (2)) k(i) left join (
            select inn, sum(r + xr) runs, count(w) wkts, count(*) filter (where z.x is null or z.x not in ('wd', 'nb')) legal
            from public.balls z where match_id = x.id group by inn) i on i.inn = k.i
          where i.inn is not null or x.totals ? k.i::text), '[]'::jsonb)) order by x.starts_at desc nulls last)
      from (select * from public.matches where team_id = m.team_id order by starts_at desc nulls last limit 80) x), '[]'::jsonb),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'kind', q.kind, 'title', q.title, 'detail', q.detail, 'options', q.options, 'matchId', q.match_id,
        'by', (select name from public.members where id = q.created_by),
        'at', q.created_at, 'closesAt', q.closes_at, 'open', public.tc_open(q),
        -- for a match question these come from the match itself
        'startsAt', case when q.kind = 'match' then x.starts_at end, 'place', case when q.kind = 'match' then x.place else '' end,
        'cancelled', q.kind = 'match' and coalesce(x.cancelled, false),
        'squad', case when q.kind = 'match' then (select array_agg(i) from unnest(x.xi) i where i not like 'g:%') end,
        'result', case when q.kind = 'match' then x.result end, 'score', case when q.kind = 'match' then x.score else '' end,
        'remind', q.remind_minutes, 'lastSentAt', q.last_sent_at,
        'mine', (select choice from public.answers where question_id = q.id and member_id = m.id),
        'answered', (select count(*) from public.answers where question_id = q.id),
        -- money answers are private: players only see their own
        'answers', case when m.role in ('admin', 'captain') or q.kind <> 'money' then coalesce(
          (select jsonb_object_agg(member_id, choice) from public.answers where question_id = q.id), '{}'::jsonb) end,
        'paid', case when q.kind = 'money' then coalesce((select jsonb_agg(member_id) from public.answers
          where question_id = q.id and paid and (m.role in ('admin', 'captain') or member_id = m.id)), '[]'::jsonb) end,
        'notes', case when m.role in ('admin', 'captain') or q.kind <> 'money' then coalesce(
          (select jsonb_object_agg(member_id, note) from public.answers where question_id = q.id and note <> ''), '{}'::jsonb) else '{}'::jsonb end
      ) order by q.created_at desc)
      from (select * from public.questions where team_id = m.team_id order by created_at desc limit 80) q
      left join public.matches x on x.id = q.match_id), '[]'::jsonb));
end $$;

-- ---------- asking and answering ----------
create or replace function public.ask(kind text, title text, detail text, options text[], closes_at timestamptz, remind int,
  starts_at timestamptz default null, place text default '', match_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_captain(); qid uuid; o text; mid uuid := ask.match_id;
begin
  if closes_at is not null and closes_at <= now() then raise exception 'The answer-by time is already over.'; end if;
  if starts_at is not null and starts_at <= now() then raise exception 'The match time is already over.'; end if;
  if char_length(place) > 80 then raise exception 'Keep the ground name under 80 letters.'; end if;
  foreach o in array options loop
    if o is null or char_length(trim(o)) not between 1 and 30 then raise exception 'Each answer needs 1 to 30 letters.'; end if;
  end loop;
  if mid is not null then perform public.tc_match(mid, m); end if;
  if ask.kind = 'match' and mid is null then  -- from an app that has not been updated yet
    insert into public.matches (team_id, opponent, starts_at, place, detail)
    values (m.team_id, regexp_replace(trim(ask.title), '^.*\mvs?\.?\s+', '', 'i'), ask.starts_at, trim(coalesce(ask.place, '')), trim(coalesce(ask.detail, '')))
    returning id into mid;
  end if;
  insert into public.questions (team_id, kind, title, detail, options, created_by, closes_at, remind_minutes, match_id)
  values (m.team_id, ask.kind, trim(ask.title), trim(coalesce(ask.detail, '')), ask.options, m.id, least(ask.closes_at, ask.starts_at), ask.remind, mid)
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
    values (qid, m.id, m.name || ' dropped out', q.title || case when exists (
      select 1 from public.matches where id = q.match_id and m.id::text = any (xi)) then '. They were in your playing XI.' else '' end);
  end if;
  insert into public.answers (question_id, member_id, choice) values (qid, m.id, pick)
  on conflict (question_id, member_id) do update set choice = excluded.choice, at = now();
end $$;

-- ---------- matches: creating and changing ----------
-- spec: format, name, opponent, overs, side, place, detail, round, starts (one time for each match), ask, unsure, remind, series
create or replace function public.create_match(spec jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me public.members := public.tc_captain(); sid uuid := nullif(spec->>'series', '')::uuid; fmt text := coalesce(spec->>'format', 'single');
  want int; first_id uuid; t text; i int; x public.matches;
begin
  want := case fmt when 'bo3' then 3 when 'bo5' then 5 when 'single' then 1 when 'tournament' then 1 end;
  if want is null then raise exception 'Pick a match type.'; end if;
  if jsonb_array_length(spec->'starts') is distinct from want then raise exception 'Set a time for each match.'; end if;
  if char_length(trim(coalesce(spec->>'opponent', ''))) not between 1 and 60 then raise exception 'Enter the other team''s name.'; end if;
  if sid is not null then
    if not exists (select 1 from public.series where id = sid and team_id = me.team_id and kind = 'tournament') then raise exception 'This tournament was removed.'; end if;
  elsif fmt <> 'single' then
    insert into public.series (team_id, kind, name) values (me.team_id, fmt, coalesce(nullif(trim(spec->>'name'), ''),
      'Best of ' || right(fmt, 1) || ' vs ' || trim(spec->>'opponent'))) returning id into sid;
  end if;
  i := coalesce((select max(no) from public.matches where series_id = sid), 0);
  for t in select jsonb_array_elements_text(spec->'starts') loop
    i := i + 1;
    if t::timestamptz <= now() then raise exception 'The time of match % is already over.', i; end if;
    insert into public.matches (team_id, series_id, no, round, opponent, overs, side, starts_at, place, detail)
    values (me.team_id, sid, i, left(trim(coalesce(spec->>'round', '')), 30), trim(spec->>'opponent'), (spec->>'overs')::int, coalesce((spec->>'side')::int, 11),
      t::timestamptz, trim(coalesce(spec->>'place', '')), trim(coalesce(spec->>'detail', ''))) returning * into x;
    first_id := coalesce(first_id, x.id);
    if coalesce((spec->>'ask')::boolean, false) then
      perform public.tc_ask_match(me, x, coalesce((spec->>'unsure')::boolean, false), coalesce((spec->>'remind')::int, 60));
    end if;
  end loop;
  return first_id;
end $$;

create or replace function public.ask_match(mid uuid, unsure boolean, remind int) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.members := public.tc_captain(); x public.matches := public.tc_match(mid, me);
begin
  if x.cancelled then raise exception 'This match is cancelled.'; end if;
  if exists (select 1 from public.questions where match_id = mid and kind = 'match') then raise exception 'The team was already asked.'; end if;
  perform public.tc_ask_match(me, x, unsure, remind);
end $$;

-- again: clears every answer and the playing XI, and asks the whole team from the start. Otherwise they get an update.
create or replace function public.change_match(mid uuid, spec jsonb, again boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.members := public.tc_captain(); x public.matches := public.tc_match(mid, me); old public.matches := x; q public.questions; t timestamptz := (spec->>'starts')::timestamptz;
begin
  if x.cancelled or x.result is not null then raise exception 'This match is over.'; end if;
  if t is null or t <= now() then raise exception 'The match time is already over.'; end if;
  if char_length(trim(coalesce(spec->>'opponent', ''))) not between 1 and 90 then raise exception 'Enter the other team''s name.'; end if;
  if x.totals <> '{}' or exists (select 1 from public.balls where match_id = mid) then raise exception 'Scoring has started, so the match cannot change now.'; end if;
  update public.matches set reminded = false, opponent = trim(spec->>'opponent'), starts_at = t, place = trim(coalesce(spec->>'place', '')), detail = trim(coalesce(spec->>'detail', '')),
    overs = coalesce((spec->>'overs')::int, overs), side = coalesce((spec->>'side')::int, side), round = coalesce(left(trim(spec->>'round'), 30), round),
    xi = case when again then null else xi end where id = mid returning * into x;
  select * into q from public.questions where match_id = mid and kind = 'match' order by created_at desc limit 1;
  update public.questions set title = public.tc_match_title(x), detail = x.detail,
    -- keep an earlier answer-by time only while it is still ahead of us
    closes_at = case when closes_at < old.starts_at and closes_at > now() then least(closes_at, t) else t end,
    closed = case when again then false else closed end, last_sent_at = case when again then null else last_sent_at end where id = q.id;
  if again and q.id is null then perform public.tc_ask_match(me, x, false, 60);
  elsif again then delete from public.answers where question_id = q.id;
  elsif old.starts_at is distinct from x.starts_at or old.place <> x.place or old.opponent <> x.opponent or old.overs <> x.overs then
    perform public.tc_tell(me, 'Match changed: ' || public.tc_match_title(x), public.tc_when(x.starts_at, x.place), mid);
  end if;
end $$;

create or replace function public.drop_match(mid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.members := public.tc_captain(); x public.matches := public.tc_match(mid, me);
begin
  if x.cancelled then raise exception 'This match is already cancelled.'; end if;
  if x.result is not null then raise exception 'This match is over.'; end if;
  update public.matches set cancelled = true where id = mid;
  update public.questions set closed = true where match_id = mid;
  perform public.tc_tell(me, 'Cancelled: ' || public.tc_match_title(x), 'This match is not happening.', mid);
end $$;

-- ---------- matches: playing XI, toss, scoring, result ----------
create or replace function public.set_xi(mid uuid, players text[], captain text, wk text, tell boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.members := public.tc_captain(); x public.matches := public.tc_match(mid, me); i text; who jsonb := '{}'; nm text; line text := '';
begin
  if x.cancelled then raise exception 'This match is cancelled.'; end if;
  if coalesce(cardinality(players), 0) not between 1 and 15 then raise exception 'Pick 1 to 15 players.'; end if;
  foreach i in array players loop
    if i like 'g:%' then
      nm := trim(substr(i, 3));
      if char_length(nm) not between 2 and 30 or i <> 'g:' || nm then raise exception 'A guest''s name needs 2 to 30 letters.'; end if;
    else
      select name into nm from public.members where id::text = i and team_id = me.team_id;
      if nm is null then raise exception 'One of these players is not in the team any more.'; end if;
    end if;
    if who ? i then raise exception '% is in the list twice.', nm; end if;
    who := who || jsonb_build_object(i, nm);
    line := line || case when line = '' then '' else ', ' end || nm || case when i = captain then ' (c)' else '' end || case when i = wk then ' (wk)' else '' end;
  end loop;
  -- someone who already batted or bowled has to stay
  if exists (select 1 from public.balls z cross join lateral (values (z.s), (z.n), (z.b)) v(p) where z.match_id = mid and v.p not like 'o:%' and not v.p = any (players)) then
    raise exception 'A player who already batted or bowled must stay in.';
  end if;
  update public.matches set xi = players, names = who, cap = case when captain = any (players) then captain end, keeper = case when wk = any (players) then wk end where id = mid;
  if tell then perform public.tc_tell(me, 'Playing XI: ' || public.tc_match_title(x), line, mid); end if;
end $$;

create or replace function public.set_scorer(mid uuid, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.members := public.tc_captain(); x public.matches := public.tc_match(mid, me);
begin
  if member is not null and not exists (select 1 from public.members where id = member and team_id = me.team_id) then raise exception 'That player is not in the team.'; end if;
  update public.matches set scorer = member where id = x.id;
end $$;

create or replace function public.set_toss(mid uuid, us boolean, bat boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare x public.matches := public.tc_scoring(mid);
begin
  if us is null or bat is null then raise exception 'Say who won the toss and what they chose.'; end if;
  if x.totals <> '{}' or exists (select 1 from public.balls where match_id = mid) then raise exception 'Scoring has started, so the toss cannot change now.'; end if;
  update public.matches set toss_us = us, toss_bat = bat where id = x.id;
end $$;

-- seq is the number of this ball in its innings. Sending the same ball twice is harmless, so a phone with bad signal can retry.
create or replace function public.add_ball(mid uuid, inn int, seq int, ball jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.members := public.tc_me(); x public.matches := public.tc_scoring(mid); z public.balls; k text;
begin
  if x.toss_us is null then raise exception 'Do the toss first.'; end if;
  if x.result is not null then raise exception 'This match is over.'; end if;
  if x.totals ? inn::text then raise exception 'This innings was entered as a total.'; end if;
  z.r := coalesce((ball->>'r')::int, 0); z.xr := coalesce((ball->>'xr')::int, 0); z.x := ball->>'x'; z.w := ball->>'w';
  if z.r not between 0 and 7 or z.xr not between 0 and 8 or z.x not in ('wd', 'nb', 'b', 'lb')
    or z.w not in ('bowled', 'caught', 'lbw', 'run out', 'stumped', 'hit wicket') then raise exception 'That ball does not look right.'; end if;
  foreach k in array array['s', 'n', 'b', 'o', 'f'] loop
    if char_length(ball->>k) > 40 then raise exception 'A name is too long.'; end if;
  end loop;
  select * into z from public.balls y where y.match_id = mid and y.inn = add_ball.inn and y.seq = add_ball.seq;
  if z.match_id is not null then
    if (z.r, z.xr, z.x, z.w, z.s, z.b) is not distinct from (coalesce((ball->>'r')::int, 0), coalesce((ball->>'xr')::int, 0), ball->>'x', ball->>'w', ball->>'s', ball->>'b') then return; end if;
    raise exception 'Someone else is scoring this match too. Your screen has been refreshed.';
  end if;
  if seq <> (select count(*) + 1 from public.balls y where y.match_id = mid and y.inn = add_ball.inn) then
    raise exception 'Someone else is scoring this match too. Your screen has been refreshed.';
  end if;
  insert into public.balls (match_id, inn, seq, r, x, xr, w, o, s, n, b, f, by_member)
  values (mid, add_ball.inn, add_ball.seq, coalesce((ball->>'r')::int, 0), ball->>'x', coalesce((ball->>'xr')::int, 0), ball->>'w', ball->>'o', ball->>'s', ball->>'n', ball->>'b', ball->>'f', me.id);
end $$;

create or replace function public.undo_ball(mid uuid, inn int, seq int) returns void
language plpgsql security definer set search_path = '' as $$
declare x public.matches := public.tc_scoring(mid);
begin
  if x.result is not null then raise exception 'This match is over.'; end if;
  if exists (select 1 from public.balls y where y.match_id = mid and (y.inn > undo_ball.inn or (y.inn = undo_ball.inn and y.seq > undo_ball.seq))) then
    raise exception 'Only the last ball can be undone.';
  end if;
  delete from public.balls y where y.match_id = mid and y.inn = undo_ball.inn and y.seq = undo_ball.seq;
end $$;

-- One innings as a single total, when nobody scores ball by ball, or stops halfway. Null runs takes the total away again.
create or replace function public.set_total(mid uuid, inn int, runs int, wkts int, legal int) returns void
language plpgsql security definer set search_path = '' as $$
declare x public.matches := public.tc_scoring(mid);
begin
  if x.result is not null then raise exception 'This match is over.'; end if;
  if inn not in (1, 2) then raise exception 'Pick an innings.'; end if;
  if x.toss_us is null then raise exception 'Say who batted first.'; end if;
  if inn = 1 and (x.totals ? '2' or exists (select 1 from public.balls y where y.match_id = mid and y.inn = 2)) and runs is null then
    raise exception 'The second innings has started, so the first one has to stay.';
  end if;
  if runs is null then update public.matches set totals = totals - inn::text where id = mid; return; end if;
  if runs not between 0 and 999 then raise exception 'Check the runs.'; end if;
  if wkts is null or wkts not between 0 and x.side - 1 then raise exception 'With % a side, wickets go from 0 to %.', x.side, x.side - 1; end if;
  if legal is null or legal not between 0 and x.overs * 6 then raise exception 'This is a % over match. Check the overs.', x.overs; end if;
  update public.matches set totals = totals || jsonb_build_object(inn::text, jsonb_build_object('r', runs, 'w', wkts, 'b', legal)) where id = mid;
end $$;

create or replace function public.finish_match(mid uuid, result text, score text, best text, tell boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.members := public.tc_me(); x public.matches := public.tc_scoring(mid);
begin
  if finish_match.result is not null and finish_match.result not in ('won', 'lost', 'tied', 'off') then raise exception 'Pick a result.'; end if;
  if char_length(finish_match.score) > 80 then raise exception 'Keep the score under 80 letters.'; end if;
  if x.starts_at > now() and x.totals = '{}' and not exists (select 1 from public.balls where match_id = mid) then raise exception 'You can add the result once the match has started.'; end if;
  update public.matches m set result = finish_match.result, score = trim(coalesce(finish_match.score, '')), potm = best where m.id = mid;
  update public.questions set closed = true where match_id = mid and kind = 'match';
  if tell and finish_match.result is not null then
    perform public.tc_tell(me, case finish_match.result when 'won' then 'We won! ' when 'lost' then 'We lost. ' when 'tied' then 'It''s a tie. ' else 'No result. ' end || public.tc_match_title(x),
      trim(coalesce(finish_match.score, '')) || case when best is not null then '. Player of the match: ' || coalesce((select name from public.members where id::text = best), regexp_replace(best, '^[go]:', '')) else '' end, mid);
  end if;
end $$;

-- 1: the first innings is over early. 2: both are. 0: carry on after all.
create or replace function public.close_innings(mid uuid, done int) returns void
language plpgsql security definer set search_path = '' as $$
declare x public.matches := public.tc_scoring(mid);
begin
  if done not between 0 and 2 or x.result is not null then raise exception 'This match is over.'; end if;
  update public.matches set closed = done where id = mid;
end $$;

create or replace function public.live(mid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.members := public.tc_me(); x public.matches := public.tc_match(mid, me);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('inn', inn, 'r', r, 'x', b.x, 'xr', xr, 'w', w, 'o', o, 's', s, 'n', n, 'b', b, 'f', f)
    order by inn, seq) from (select * from public.balls where match_id = mid) b), '[]'::jsonb);
end $$;

-- ---------- the same actions for apps that have not been updated yet ----------
create or replace function public.tc_mid(qid uuid) returns uuid
language sql stable security definer set search_path = '' as $$ select match_id from public.questions where id = qid and kind = 'match' $$;
create or replace function public.announce_squad(qid uuid, players uuid[]) returns void
language sql security definer set search_path = '' as $$ select public.set_xi(public.tc_mid(qid), players::text[], null, null, true) $$;
create or replace function public.cancel_match(qid uuid) returns void
language sql security definer set search_path = '' as $$ select public.drop_match(public.tc_mid(qid)) $$;
create or replace function public.set_result(qid uuid, result text, score text) returns void
language sql security definer set search_path = '' as $$ select public.finish_match(public.tc_mid(qid), result, score, null) $$;
create or replace function public.edit_match(qid uuid, title text, detail text, starts_at timestamptz, place text, ask_again boolean) returns void
language sql security definer set search_path = '' as $$
  select public.change_match(public.tc_mid(qid), jsonb_build_object('opponent', regexp_replace(trim(title), '^.*\mvs?\.?\s+', '', 'i'), 'detail', detail, 'starts', starts_at, 'place', place), ask_again)
$$;

-- For a player who phoned the captain instead.
create or replace function public.answer_for(qid uuid, member uuid, pick int) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_captain(); q public.questions;
begin
  select * into q from public.questions where id = qid and team_id = m.team_id;
  if q.id is null or not public.tc_open(q) then raise exception 'This question is closed.'; end if;
  if not exists (select 1 from public.members where id = member and team_id = m.team_id) then raise exception 'That player is not in the team.'; end if;
  if pick is null or pick < 0 or pick >= cardinality(q.options) then raise exception 'Pick one of the answers.'; end if;
  insert into public.answers (question_id, member_id, choice) values (qid, member, pick)
  on conflict (question_id, member_id) do update set choice = excluded.choice, at = now();
end $$;

create or replace function public.close_question(qid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_captain();
begin
  update public.questions set closed = true where id = qid and team_id = m.team_id;
end $$;

-- For good: an alert with its answers (captain), or a match with its alerts, answers and score (admin).
create or replace function public.delete_question(qid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_captain();
begin
  if exists (select 1 from public.questions where id = qid and team_id = m.team_id and kind = 'match') then raise exception 'Delete the match instead.'; end if;
  delete from public.questions where id = qid and team_id = m.team_id;
  if not found then raise exception 'This alert was already removed.'; end if;
end $$;

create or replace function public.delete_match(mid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin(); x public.matches := public.tc_match(mid, m);
begin
  delete from public.questions where match_id = x.id;
  delete from public.matches where id = x.id;
  delete from public.series z where z.id = x.series_id and not exists (select 1 from public.matches where series_id = z.id);
end $$;

create or replace function public.remind_now(qid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_captain();
begin
  update public.questions set last_sent_at = null
  where id = qid and team_id = m.team_id and (last_sent_at is null or last_sent_at < now() - interval '1 minute');
  if not found then raise exception 'A reminder just went out. Try again in a minute.'; end if;
end $$;

-- ---------- managing the team ----------
-- A one-time code that moves a player to another phone: 30 minutes for your own, a day when the team admin makes it for someone.
create or replace function public.make_move_code(member uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare me public.members := public.tc_me(); who public.members := me; c text;
begin
  if member is not null and member <> me.id then
    me := public.tc_admin();
    select * into who from public.members where id = member and team_id = me.team_id;
    if who.id is null then raise exception 'That player is not in the team.'; end if;
  end if;
  delete from public.move_codes where member_id = who.id or expires_at < now();
  c := public.tc_code() || left(public.tc_code(), 1);
  insert into public.move_codes (code, member_id, boss, expires_at) values (c, who.id,
    who.user_id = auth.uid() and exists (select 1 from public.super_admins where user_id = auth.uid()),
    now() + case when who.id = me.id then interval '30 minutes' else interval '1 day' end);
  return c;
end $$;

create or replace function public.use_move_code(move_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare k public.move_codes; old uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then raise exception 'This phone is already in a team.'; end if;
  delete from public.move_codes where code = upper(regexp_replace(move_code, '[^A-Za-z0-9]', '', 'g')) and expires_at > now() returning * into k;
  if k.code is null then raise exception 'That code is wrong or too old. Get a new one.'; end if;
  select user_id into old from public.members where id = k.member_id;
  update public.members set user_id = auth.uid() where id = k.member_id;
  if k.boss then update public.super_admins set user_id = auth.uid() where user_id = old; end if;
  delete from public.devices where member_id = k.member_id;  -- the old phone goes quiet
  delete from public.team_requests where user_id = auth.uid() and status <> 'approved';
end $$;

-- One captain at a time, and up to two scorers.
create or replace function public.set_role(member uuid, new_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin();
begin
  if member = m.id then raise exception 'You cannot change your own role.'; end if;
  if new_role not in ('admin', 'captain', 'scorer', 'player') then raise exception 'Pick a role.'; end if;
  if not exists (select 1 from public.members where id = member and team_id = m.team_id) then raise exception 'That player is not in the team.'; end if;
  perform 1 from public.teams where id = m.team_id for update;  -- two admins at once cannot make three scorers
  if new_role = 'scorer' and (select count(*) from public.members where team_id = m.team_id and role = 'scorer' and id <> member) >= 2 then
    raise exception 'You already have two scorers. Make one of them a player first.';
  end if;
  if new_role = 'captain' then update public.members set is_captain = false, role = case role when 'captain' then 'player' else role end where team_id = m.team_id and id <> member and (is_captain or role = 'captain'); end if;
  -- a captain who becomes an admin stays the captain
  update public.members set is_captain = new_role = 'admin' and (is_captain or role = 'captain'), role = new_role where id = member;
end $$;

-- Makes someone the captain. An admin keeps the admin role as well, so one person can be both.
create or replace function public.set_captain(member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin();
begin
  if not exists (select 1 from public.members p where p.id = set_captain.member and p.team_id = m.team_id) then raise exception 'That player is not in the team.'; end if;
  perform 1 from public.teams where id = m.team_id for update;
  update public.members set is_captain = false, role = case role when 'captain' then 'player' else role end where team_id = m.team_id and id <> set_captain.member and (is_captain or role = 'captain');
  update public.members set is_captain = role = 'admin', role = case role when 'admin' then 'admin' else 'captain' end where id = set_captain.member;
  if set_captain.member <> m.id then
    insert into public.notices (user_id, title, body) select user_id, 'You are the captain now', m.name || ' made you the captain. You can create matches and send alerts.' from public.members where id = set_captain.member;
  end if;
end $$;

create or replace function public.save_team(team_name text, town text, ground text, about text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin();
begin
  perform public.tc_check_team(team_name);
  if char_length(town) > 60 or char_length(ground) > 80 or char_length(about) > 200 then raise exception 'One of the details is too long.'; end if;
  update public.teams t set name = trim(team_name), town = trim(save_team.town), ground = trim(save_team.ground), about = trim(save_team.about) where t.id = m.team_id;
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

-- The captain ticks who has paid. Someone who pays without answering counts as contributing.
create or replace function public.mark_paid(qid uuid, member uuid, paid boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.members := public.tc_captain();
begin
  if not exists (select 1 from public.questions q where q.id = mark_paid.qid and q.team_id = me.team_id and q.kind = 'money') then raise exception 'This collection was removed.'; end if;
  if not exists (select 1 from public.members p where p.id = mark_paid.member and p.team_id = me.team_id) then raise exception 'This player is not in your team.'; end if;
  if mark_paid.paid then
    insert into public.answers as a (question_id, member_id, choice, paid) values (mark_paid.qid, mark_paid.member, 0, true)
    on conflict (question_id, member_id) do update set paid = true, choice = 0;
  else
    update public.answers a set paid = false where a.question_id = mark_paid.qid and a.member_id = mark_paid.member;
  end if;
end $$;

create or replace function public.leave_team() returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_me();
begin
  if m.role = 'admin' and not exists (select 1 from public.members where team_id = m.team_id and id <> m.id and role = 'admin') then
    raise exception 'You are the only admin. Make someone else an admin first.';
  end if;
  delete from public.members where id = m.id;
end $$;

create or replace function public.new_code() returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members := public.tc_admin();
begin
  update public.teams set code = public.tc_code() where id = m.team_id;
end $$;

create or replace function public.register_device(kind text, token text, sub jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if kind = 'web' and token !~ '^https://' then raise exception 'Bad push address.'; end if;
  insert into public.devices (token, member_id, user_id, kind, sub)
  values (register_device.token, (select id from public.members where user_id = auth.uid()), auth.uid(), register_device.kind, register_device.sub)
  on conflict on constraint devices_pkey do update
    set member_id = excluded.member_id, user_id = excluded.user_id, kind = excluded.kind, sub = excluded.sub, seen_at = now();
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
      where c.role in ('admin', 'captain') and c.id <> g.about
        and c.team_id = (select team_id from public.members where id = g.about)
    ), '[]'::jsonb))), '[]'::jsonb) into out from gone g;
  -- "Match today", to everyone who is in: three hours ahead, or the evening before when it starts before 10 am.
  with soon as (
    update public.matches x set reminded = true
    where not x.reminded and not x.cancelled and x.result is null and x.toss_us is null and hr between 7 and 21
      and x.starts_at > now() and x.created_at < now() - interval '2 hours'
      and now() >= case when extract(hour from x.starts_at at time zone 'Asia/Kolkata') < 10
        then (date_trunc('day', x.starts_at at time zone 'Asia/Kolkata') - interval '5 hours') at time zone 'Asia/Kolkata' else x.starts_at - interval '3 hours' end
    returning x.*
  )
  select out || coalesce(jsonb_agg(jsonb_build_object('id', coalesce(a.qid, x.id), 'kind', 'info', 'title', 'Reminder: ' || public.tc_match_title(x::public.matches),
    'detail', public.tc_when(x.starts_at, x.place), 'options', '[]'::jsonb, 'again', false,
    'devices', coalesce((select jsonb_agg(jsonb_build_object('token', d.token, 'kind', d.kind, 'sub', d.sub)) from public.devices d
      where d.member_id::text = any (x.xi) or exists (select 1 from public.answers z where z.question_id = a.qid and z.member_id = d.member_id and z.choice = 0)), '[]'::jsonb))), '[]'::jsonb)
  into out from soon x left join lateral (select id as qid from public.questions where match_id = x.id and kind = 'match' order by created_at desc limit 1) a on true;
  with gone as (delete from public.notices where id is not null returning *)
  select out || coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'kind', 'info', 'title', g.title, 'detail', g.body, 'options', '[]'::jsonb, 'again', false,
    'devices', coalesce((select jsonb_agg(jsonb_build_object('token', d.token, 'kind', d.kind, 'sub', d.sub)) from public.devices d where d.user_id = g.user_id), '[]'::jsonb))), '[]'::jsonb)
  into out from gone g;
  return out;
end $$;

create or replace function public.drop_devices(tokens text[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.devices where token = any (tokens)
$$;

-- ---------- who may call what ----------
revoke execute on function
  public.tc_me(), public.tc_admin(), public.tc_captain(), public.tc_boss(), public.tc_check_team(text), public.tc_new_team(uuid, text, text, text), public.tc_tell(public.members, text, text, uuid), public.tc_match_title(public.matches), public.tc_match(uuid, public.members),
  public.tc_scoring(uuid), public.tc_ask_match(public.members, public.matches, boolean, int), public.tc_when(timestamptz, text), public.tc_mid(uuid), public.tc_code(), public.tc_open(public.questions), public.state(),
  public.create_team(text, text), public.join_team(text, text),
  public.ask(text, text, text, text[], timestamptz, int, timestamptz, text, uuid), public.answer_for(uuid, uuid, int),
  public.announce_squad(uuid, uuid[]), public.cancel_match(uuid), public.rename_me(text), public.leave_team(), public.answer(uuid, int),
  public.create_match(jsonb), public.ask_match(uuid, boolean, int), public.change_match(uuid, jsonb, boolean), public.drop_match(uuid),
  public.set_xi(uuid, text[], text, text, boolean), public.set_scorer(uuid, uuid), public.set_toss(uuid, boolean, boolean),
  public.add_ball(uuid, int, int, jsonb), public.undo_ball(uuid, int, int), public.close_innings(uuid, int),
  public.finish_match(uuid, text, text, text, boolean), public.set_total(uuid, int, int, int, int), public.live(uuid),
  public.home(), public.request_team(text, text, text, text), public.cancel_request(), public.decide_request(uuid, boolean, text), public.make_admin(uuid),
  public.save_team(text, text, text, text), public.make_move_code(uuid), public.use_move_code(text),
  public.save_me(text, int, text), public.set_color(text), public.add_note(uuid, text), public.mark_paid(uuid, uuid, boolean), public.set_result(uuid, text, text),
  public.edit_match(uuid, text, text, timestamptz, text, boolean),
  public.close_question(uuid), public.delete_question(uuid), public.delete_match(uuid), public.remind_now(uuid), public.set_role(uuid, text), public.set_captain(uuid), public.remove_member(uuid),
  public.new_code(), public.register_device(text, text, jsonb), public.claim_due(), public.drop_devices(text[])
from public, anon, authenticated;
grant execute on function
  public.state(), public.create_team(text, text), public.join_team(text, text),
  public.ask(text, text, text, text[], timestamptz, int, timestamptz, text, uuid), public.answer_for(uuid, uuid, int),
  public.announce_squad(uuid, uuid[]), public.cancel_match(uuid), public.rename_me(text), public.leave_team(), public.answer(uuid, int),
  public.create_match(jsonb), public.ask_match(uuid, boolean, int), public.change_match(uuid, jsonb, boolean), public.drop_match(uuid),
  public.set_xi(uuid, text[], text, text, boolean), public.set_scorer(uuid, uuid), public.set_toss(uuid, boolean, boolean),
  public.add_ball(uuid, int, int, jsonb), public.undo_ball(uuid, int, int), public.close_innings(uuid, int),
  public.finish_match(uuid, text, text, text, boolean), public.set_total(uuid, int, int, int, int), public.live(uuid),
  public.home(), public.request_team(text, text, text, text), public.cancel_request(), public.decide_request(uuid, boolean, text), public.make_admin(uuid),
  public.save_team(text, text, text, text), public.make_move_code(uuid), public.use_move_code(text),
  public.save_me(text, int, text), public.set_color(text), public.add_note(uuid, text), public.mark_paid(uuid, uuid, boolean), public.set_result(uuid, text, text),
  public.edit_match(uuid, text, text, timestamptz, text, boolean),
  public.close_question(uuid), public.delete_question(uuid), public.delete_match(uuid), public.remind_now(uuid), public.set_role(uuid, text), public.set_captain(uuid), public.remove_member(uuid),
  public.new_code(), public.register_device(text, text, jsonb)
to authenticated;
grant execute on function public.claim_due(), public.drop_devices(text[]) to service_role;
