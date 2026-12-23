-- Plánovač připomínek a denního souhrnu. Jde pustit opakovaně, úlohy se jen přepíšou.
-- Klíč v souboru není: převezme se ze stávající úlohy. V novém projektu ho předej takto:
--   psql -v klic="$CRON_SECRET" -c "select set_config('zentero.klic', :'klic', false)" -f supabase/planovac.sql
-- Připomínky běží každých 5 minut, souhrn každou hodinu ve 2. minutě (aby se běhy nepotkaly).
do $do$
declare
  klic text := nullif(current_setting('zentero.klic', true), '');
  adresa constant text := 'https://kdzztkclpfgnjjqovkns.supabase.co/functions/v1/';
  uloha record;
begin
  if klic is null then
    select substring(command from '''x-cron-secret''\s*,\s*''([^'']+)''') into klic
    from cron.job where jobname = 'task-reminders-job';
  end if;
  if coalesce(length(klic), 0) < 32 then raise exception 'Chybí klíč plánovače.'; end if;

  for uloha in select * from (values
    ('task-reminders-job',  '*/5 * * * *', 'task-reminders'),
    ('push-notify-hourly',  '*/5 * * * *', 'push-notify'),
    ('push-digest-job',     '2 * * * *',   'push-notify?hourly=1'),
    ('daily-reminders-job', '2 * * * *',   'daily-reminders?hourly=1')
  ) as t(nazev, kdy, cesta) loop
    perform cron.schedule(uloha.nazev, uloha.kdy, format(
      $t$select net.http_post(url := %L, headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', %L), body := '{}'::jsonb, timeout_milliseconds := 60000);$t$,
      adresa || uloha.cesta, klic));
  end loop;
end $do$;
