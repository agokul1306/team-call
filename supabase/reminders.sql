-- Repeat reminders. Run once, after the "notify" function is deployed.
-- Already run on the church-guys project.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('team-call-reminders', '*/5 * * * *',
  $$ select net.http_post(url := 'https://digypvkeadunvezisykw.supabase.co/functions/v1/notify') $$);
