-- Хранилище для картинок в описаниях задач (Supabase Storage).
-- Выполнить один раз: Supabase → SQL Editor → New query → вставить этот файл → Run.
-- Хранилище закрытое: картинки доступны только вошедшим пользователям по временным ссылкам.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-images', 'task-images', false, 10485760,
        array['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "task images: read"   on storage.objects;
drop policy if exists "task images: upload" on storage.objects;
drop policy if exists "task images: delete" on storage.objects;

create policy "task images: read" on storage.objects
  for select to authenticated using (bucket_id = 'task-images');

create policy "task images: upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'task-images');

create policy "task images: delete" on storage.objects
  for delete to authenticated using (bucket_id = 'task-images');
