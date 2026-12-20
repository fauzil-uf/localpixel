-- LocalPixel Supabase Schema, RLS Policies, Storage Bucket, and Quota Triggers
-- Run this in Supabase SQL Editor or via `supabase db push`.

-- 1. Tables -------------------------------------------------------------------

create table if not exists public.presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null check (
    tool in (
      'pdf_compress',
      'image_compress',
      'image_resize',
      'image_convert',
      'image_to_pdf',
      'pdf_to_image',
      'pdf_merge',
      'image_upscale'
    )
  ),
  name text not null check (char_length(name) between 1 and 40),
  settings jsonb not null check (pg_column_size(settings) < 2048),
  created_at timestamptz not null default now()
);

create index if not exists idx_presets_user_created
  on public.presets (user_id, created_at desc);

create table if not exists public.history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null check (
    tool in (
      'pdf_compress',
      'image_compress',
      'image_resize',
      'image_convert',
      'image_to_pdf',
      'pdf_to_image',
      'pdf_merge',
      'image_upscale'
    )
  ),
  file_label text not null check (char_length(file_label) <= 80),
  bytes_before bigint not null check (bytes_before >= 0),
  bytes_after bigint not null check (bytes_after >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_history_user_created
  on public.history (user_id, created_at desc);

create table if not exists public.saved_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 120),
  mime_type text not null default 'application/octet-stream',
  path text not null unique,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 5242880), -- 5 MB max per file
  sha256 text not null check (char_length(sha256) = 64),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  unique (user_id, sha256)
);

create index if not exists idx_saved_files_user_created
  on public.saved_files (user_id, created_at desc);

create index if not exists idx_saved_files_expires
  on public.saved_files (expires_at);

-- 2. Row Level Security -------------------------------------------------------

alter table public.presets enable row level security;
alter table public.history enable row level security;
alter table public.saved_files enable row level security;

drop policy if exists "own presets" on public.presets;
create policy "own presets" on public.presets
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own history" on public.history;
create policy "own history" on public.history
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own saved files" on public.saved_files;
create policy "own saved files" on public.saved_files
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Private Storage Bucket & Per-User Folder Policy --------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('results', 'results', false, 5242880)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880;

drop policy if exists "own folder" on storage.objects;
create policy "own folder" on storage.objects
  for all to authenticated
  using (
    bucket_id = 'results'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'results'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 4. Server-Side Quota & Retention Triggers -----------------------------------

-- Max 20 presets per user
create or replace function public.enforce_presets_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  current_count integer;
begin
  select count(*) into current_count
  from public.presets
  where user_id = new.user_id;

  if current_count >= 20 then
    raise exception 'PRESET_LIMIT_EXCEEDED: Maximum 20 presets per user';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_presets_limit on public.presets;
create trigger trg_enforce_presets_limit
  before insert on public.presets
  for each row execute function public.enforce_presets_limit();

-- Keep newest 50 history rows per user automatically
create or replace function public.trim_history_to_50()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.history
  where id in (
    select id
    from public.history
    where user_id = new.user_id
    order by created_at desc
    offset 50
  );
  return new;
end;
$$;

drop trigger if exists trg_trim_history_to_50 on public.history;
create trigger trg_trim_history_to_50
  after insert on public.history
  for each row execute function public.trim_history_to_50();

-- Max 25 MB total saved_files per user (26,214,400 bytes)
create or replace function public.enforce_saved_files_quota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  total_bytes bigint;
begin
  select coalesce(sum(size_bytes), 0) into total_bytes
  from public.saved_files
  where user_id = new.user_id;

  if total_bytes + new.size_bytes > 26214400 then
    raise exception 'QUOTA_EXCEEDED: Saved library limit is 25 MB per user';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_saved_files_quota on public.saved_files;
create trigger trg_enforce_saved_files_quota
  before insert on public.saved_files
  for each row execute function public.enforce_saved_files_quota();
