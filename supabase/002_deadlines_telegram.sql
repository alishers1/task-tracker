-- Дедлайны задач и напоминания в Telegram.
-- Выполнить один раз: Supabase → SQL Editor → New query → вставить этот файл → Run.
-- Повторный запуск безопасен.

-- 1. Новые поля
alter table public.tasks
  add column if not exists deadline        timestamptz,
  add column if not exists reminders       text[] not null default '{}',  -- '0','1h','6h','12h','1d','2d','3d'
  add column if not exists reminders_sent  text[] not null default '{}';  -- какие напоминания уже отправлены

alter table public.board_columns
  add column if not exists is_done boolean not null default false;      -- финальный статус: напоминания не нужны

-- Колонки «Готово» в уже созданных проектах считаем финальными
update public.board_columns set is_done = true where lower(name) in ('готово', 'done', 'закрыто');

create index if not exists tasks_deadline_idx on public.tasks(deadline) where deadline is not null;

-- 2. Настройки Telegram (одна строка с id = 'main')
create table if not exists public.telegram_settings (
  id          text primary key default 'main' check (id = 'main'),
  bot_token   text,
  chat_id     text,
  enabled     boolean not null default true,
  site_url    text,
  timezone    text not null default 'UTC',
  updated_at  timestamptz not null default now()
);
alter table public.telegram_settings enable row level security;
drop policy if exists "authenticated full access" on public.telegram_settings;
create policy "authenticated full access" on public.telegram_settings
  for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.telegram_settings to authenticated;

-- 3. При изменении дедлайна напоминания отправляются заново
create or replace function public.reset_reminders_sent() returns trigger
language plpgsql as $$
begin
  if new.deadline is distinct from old.deadline then
    new.reminders_sent := '{}';
  end if;
  return new;
end $$;

drop trigger if exists tasks_reset_reminders on public.tasks;
create trigger tasks_reset_reminders before update on public.tasks
  for each row execute function public.reset_reminders_sent();

-- 4. Отправка напоминаний
create extension if not exists pg_net;
create extension if not exists pg_cron;

create or replace function public.reminder_interval(code text) returns interval
language sql immutable as $$
  select case code
    when '0'   then interval '0'
    when '1h'  then interval '1 hour'
    when '6h'  then interval '6 hours'
    when '12h' then interval '12 hours'
    when '1d'  then interval '1 day'
    when '2d'  then interval '2 days'
    when '3d'  then interval '3 days'
  end
$$;

create or replace function public.reminder_label(code text) returns text
language sql immutable as $$
  select case code
    when '0'   then '🔴 Наступил дедлайн'
    when '1h'  then '⏰ До дедлайна 1 час'
    when '6h'  then '⏰ До дедлайна 6 часов'
    when '12h' then '⏰ До дедлайна 12 часов'
    when '1d'  then '⏰ До дедлайна 1 день'
    when '2d'  then '⏰ До дедлайна 2 дня'
    when '3d'  then '⏰ До дедлайна 3 дня'
  end
$$;

-- «2 дн. 5 ч.», «3 ч. 20 мин.», «15 мин.»
create or replace function public.human_interval(i interval) returns text
language sql immutable as $$
  select case
    when sec >= 86400 then (sec / 86400) || ' дн.' || case when sec % 86400 / 3600 > 0 then ' ' || (sec % 86400 / 3600) || ' ч.' else '' end
    when sec >= 3600  then (sec / 3600) || ' ч.' || case when sec % 3600 / 60 > 0 then ' ' || (sec % 3600 / 60) || ' мин.' else '' end
    else greatest(1, sec / 60) || ' мин.'
  end
  from (select round(extract(epoch from i))::bigint as sec) x
$$;

create or replace function public.html_escape(s text) returns text
language sql immutable as $$
  select replace(replace(replace(coalesce(s, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
$$;

-- Вызывается планировщиком каждые 5 минут.
-- Для каждой задачи отправляется не больше одного сообщения за запуск: о самом «свежем» сработавшем напоминании.
-- Напоминания, время которых уже прошло, помечаются отправленными, чтобы не прислать пачку старых сразу.
create or replace function public.send_due_reminders() returns integer
language plpgsql security definer set search_path = public as $$
declare
  s     public.telegram_settings;
  r     record;
  due   text[];
  best  text;
  link  text;
  msg   text;
  sent  integer := 0;
begin
  select * into s from public.telegram_settings where id = 'main';
  if s is null or not s.enabled or coalesce(s.bot_token, '') = '' or coalesce(s.chat_id, '') = '' then
    return 0;
  end if;

  for r in
    select t.id, t.project_id, t.title, t.deadline, t.reminders, t.reminders_sent,
           p.name as project_name, c.name as column_name
    from public.tasks t
    join public.projects p on p.id = t.project_id
    join public.board_columns c on c.id = t.column_id
    where t.deadline is not null
      and t.deadline > now() - interval '1 day'
      and not c.is_done
      and cardinality(t.reminders) > 0
  loop
    -- напоминания, время которых наступило и которые ещё не отправлены
    select array_agg(code order by public.reminder_interval(code)) into due
    from unnest(r.reminders) as code
    where public.reminder_interval(code) is not null
      and not (code = any (r.reminders_sent))
      and now() >= r.deadline - public.reminder_interval(code);

    continue when due is null;
    best := due[1]; -- ближайшее к дедлайну

    link := case when coalesce(s.site_url, '') <> ''
                 then s.site_url || '#/p/' || r.project_id || '/t/' || r.id end;

    -- если напоминание пришло вовремя — пишем его название, иначе фактически оставшееся время
    msg := case
             when best = '0' then public.reminder_label(best)
             when now() < r.deadline - public.reminder_interval(best) + interval '30 minutes' then public.reminder_label(best)
             else '⏰ До дедлайна осталось ' || public.human_interval(r.deadline - now())
           end || E'\n\n'
        || '<b>' || public.html_escape(r.title) || '</b>' || E'\n'
        || '📁 ' || public.html_escape(r.project_name) || ' · ' || public.html_escape(r.column_name) || E'\n'
        || '📅 Дедлайн: ' || to_char(r.deadline at time zone s.timezone, 'DD.MM.YYYY HH24:MI')
        || coalesce(E'\n🔗 <a href="' || link || '">Открыть задачу</a>', '');

    perform net.http_post(
      url     := 'https://api.telegram.org/bot' || s.bot_token || '/sendMessage',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body    := jsonb_build_object('chat_id', s.chat_id, 'text', msg, 'parse_mode', 'HTML',
                                    'disable_web_page_preview', true)
    );

    update public.tasks set reminders_sent = reminders_sent || due where id = r.id;
    sent := sent + 1;
  end loop;
  return sent;
end $$;

revoke all on function public.send_due_reminders() from public, anon, authenticated;

-- 5. Расписание: каждые 5 минут
select cron.unschedule(jobid) from cron.job where jobname = 'task-reminders';
select cron.schedule('task-reminders', '*/5 * * * *', 'select public.send_due_reminders()');
