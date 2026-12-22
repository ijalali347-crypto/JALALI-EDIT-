-- Jalali Edit shared Sound Library: run ONCE in Supabase SQL Editor (project owner)
create table if not exists public.jalali_sounds(id uuid primary key default gen_random_uuid(),title text not null,author text,storage_path text not null,owner_key text,created_at timestamptz default now());
alter table public.jalali_sounds enable row level security;
create policy "sounds read" on public.jalali_sounds for select using(true);
create policy "sounds insert" on public.jalali_sounds for insert with check(char_length(title) between 1 and 120);
insert into storage.buckets(id,name,public) values('jalali-sounds','jalali-sounds',true) on conflict(id) do nothing;
create policy "sound files read" on storage.objects for select using(bucket_id='jalali-sounds');
create policy "sound files upload" on storage.objects for insert with check(bucket_id='jalali-sounds');
