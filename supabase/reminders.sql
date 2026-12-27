-- Repeat reminders. Run once, after the "notify" function is deployed.
-- Replace YOUR-PROJECT with your Supabase project id first.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('team-call-reminders', '*/5 * * * *',
  $$ select net.http_post(url := 'https://YOUR-PROJECT.supabase.co/functions/v1/notify') $$);
