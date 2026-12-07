-- Схема базы данных Task Tracker для Supabase.
-- Выполнить один раз: Supabase → SQL Editor → New query → вставить этот файл → Run.

create table if not exists public.projects (
  id               uuid primary key,
  name             text not null,
  position         double precision not null default 0,
  bell_column_ids  text[] not null default '{}',   -- статусы, которые считает колокольчик
  bell_enabled     boolean not null default true,
  created_at       timestamptz not null default now()
);

create table if not exists public.board_columns (
  id          uuid primary key,
  project_id  uuid not null references public.projects(id) on delete cascade,
  name        text not null,
  color       text not null default '#64748b',
  wip_limit   integer,
  position    double precision not null default 0
);

create table if not exists public.task_fields (
  id            uuid primary key,
  project_id    uuid not null references public.projects(id) on delete cascade,
  name          text not null,
  type          text not null default 'text',
  options       jsonb not null default '[]',
  show_on_card  boolean not null default false,
  position      double precision not null default 0
);

create table if not exists public.tasks (
  id            uuid primary key,
  project_id    uuid not null references public.projects(id) on delete cascade,
  column_id     uuid not null references public.board_columns(id) on delete cascade,
  title         text not null,
  field_values  jsonb not null default '{}',
  position      double precision not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists board_columns_project_idx on public.board_columns(project_id);
create index if not exists task_fields_project_idx   on public.task_fields(project_id);
create index if not exists tasks_project_idx         on public.tasks(project_id);
create index if not exists tasks_column_idx          on public.tasks(column_id);

-- Доступ только для вошедших пользователей
alter table public.projects      enable row level security;
alter table public.board_columns enable row level security;
alter table public.task_fields   enable row level security;
alter table public.tasks         enable row level security;

do $$
declare t text;
begin
  foreach t in array array['projects','board_columns','task_fields','tasks'] loop
    execute format('drop policy if exists "authenticated full access" on public.%I', t);
    execute format('create policy "authenticated full access" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- Права для вошедших пользователей (в новых проектах Supabase не выдаются автоматически)
grant usage on schema public to authenticated;
grant select, insert, update, delete
  on public.projects, public.board_columns, public.task_fields, public.tasks
  to authenticated;
