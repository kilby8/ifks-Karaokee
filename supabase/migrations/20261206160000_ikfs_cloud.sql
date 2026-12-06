-- IKFS online database.
-- One schema for every KJ. Each row belongs to a KJ account (kj_id = the
-- Supabase auth user), and row level security keeps each KJ to their own rows.
-- Song files never leave the KJ's device: only song names are stored here, so
-- singers can search the catalog and send requests from their phones.

create extension if not exists pg_trgm with schema extensions;

-- A KJ account. One row per signed-in KJ.
create table public.kj_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'KJ' check (char_length(display_name) between 1 and 80),
  created_at timestamptz not null default now()
);

-- A night of karaoke. Singers join with the short code shown on the TV screen.
create table public.shows (
  id uuid primary key default gen_random_uuid(),
  kj_id uuid not null default auth.uid() references public.kj_profiles (id) on delete cascade,
  name text not null default 'Karaoke night' check (char_length(name) between 1 and 80),
  join_code text not null unique check (join_code ~ '^[A-Z0-9]{4,8}$'),
  is_open boolean not null default true,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index shows_kj_idx on public.shows (kj_id, created_at desc);

-- The KJ's song catalog (names only), synced from the app's local library.
create table public.songs (
  kj_id uuid not null default auth.uid() references public.kj_profiles (id) on delete cascade,
  track_id text not null check (char_length(track_id) between 1 and 200),
  artist text not null check (char_length(artist) <= 300),
  title text not null check (char_length(title) <= 300),
  format text not null default '' check (char_length(format) <= 20),
  search_text text generated always as (lower(artist || ' ' || title)) stored,
  updated_at timestamptz not null default now(),
  primary key (kj_id, track_id)
);
create index songs_search_idx on public.songs using gin (search_text extensions.gin_trgm_ops);

-- A singer's request from their phone.
create type public.request_status as enum ('pending', 'accepted', 'declined', 'sung');
create table public.song_requests (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references public.shows (id) on delete cascade,
  kj_id uuid not null references public.kj_profiles (id) on delete cascade,
  track_id text not null,
  artist text not null,
  title text not null,
  singer_name text not null check (char_length(btrim(singer_name)) between 1 and 40),
  note text check (note is null or char_length(note) <= 200),
  status public.request_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index song_requests_show_idx on public.song_requests (show_id, created_at);
create index song_requests_kj_idx on public.song_requests (kj_id);

-- Each singer's key and tempo per song, backed up from the app.
create table public.singer_key_prefs (
  kj_id uuid not null default auth.uid() references public.kj_profiles (id) on delete cascade,
  singer_key text not null check (char_length(singer_key) between 1 and 80),
  track_id text not null,
  key_shift smallint not null default 0 check (key_shift between -12 and 12),
  tempo real not null default 1 check (tempo between 0.5 and 1.5),
  updated_at timestamptz not null default now(),
  primary key (kj_id, singer_key, track_id)
);

-- Row level security: a KJ sees and changes only their own rows.
alter table public.kj_profiles enable row level security;
alter table public.shows enable row level security;
alter table public.songs enable row level security;
alter table public.song_requests enable row level security;
alter table public.singer_key_prefs enable row level security;

create policy "own profile" on public.kj_profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "own shows" on public.shows for all to authenticated
  using (kj_id = (select auth.uid())) with check (kj_id = (select auth.uid()));
create policy "own songs" on public.songs for all to authenticated
  using (kj_id = (select auth.uid())) with check (kj_id = (select auth.uid()));
create policy "own requests" on public.song_requests for select to authenticated
  using (kj_id = (select auth.uid()));
create policy "update own requests" on public.song_requests for update to authenticated
  using (kj_id = (select auth.uid())) with check (kj_id = (select auth.uid()));
create policy "delete own requests" on public.song_requests for delete to authenticated
  using (kj_id = (select auth.uid()));
create policy "own key prefs" on public.singer_key_prefs for all to authenticated
  using (kj_id = (select auth.uid())) with check (kj_id = (select auth.uid()));

-- Singers have no table access. They use only the three functions below,
-- which work for open shows only and return just what a singer needs.

create or replace function public.show_by_code(p_code text)
returns table (show_id uuid, show_name text, kj_name text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, p.display_name
  from public.shows s join public.kj_profiles p on p.id = s.kj_id
  where s.join_code = upper(btrim(p_code)) and s.is_open;
$$;

create or replace function public.search_show_songs(p_code text, p_query text, p_limit int default 50)
returns table (track_id text, artist text, title text)
language sql stable security definer set search_path = '' as $$
  with q as (select lower(btrim(p_query)) as text)
  select so.track_id, so.artist, so.title
  from public.shows s
  join public.songs so on so.kj_id = s.kj_id
  cross join q
  where s.join_code = upper(btrim(p_code)) and s.is_open
    and char_length(q.text) >= 2
    and (q.text operator(extensions.<%) so.search_text or so.search_text like '%' || q.text || '%')
  order by (so.search_text like '%' || q.text || '%') desc,
           extensions.word_similarity(q.text, so.search_text) desc, so.artist, so.title
  limit least(greatest(p_limit, 1), 100);
$$;

create or replace function public.submit_request(p_code text, p_track_id text, p_singer_name text, p_note text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_show public.shows;
  v_song public.songs;
  v_id uuid;
begin
  select * into v_show from public.shows where join_code = upper(btrim(p_code)) and is_open;
  if not found then raise exception 'This show is closed or the code is wrong'; end if;

  select * into v_song from public.songs where kj_id = v_show.kj_id and track_id = p_track_id;
  if not found then raise exception 'That song is not in this KJ''s library'; end if;

  if (select count(*) from public.song_requests where show_id = v_show.id and status = 'pending') >= 300 then
    raise exception 'The request list is full right now';
  end if;

  insert into public.song_requests (show_id, kj_id, track_id, artist, title, singer_name, note)
  values (v_show.id, v_show.kj_id, v_song.track_id, v_song.artist, v_song.title,
          btrim(p_singer_name), nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.show_by_code(text) from public;
revoke all on function public.search_show_songs(text, text, int) from public;
revoke all on function public.submit_request(text, text, text, text) from public;
grant execute on function public.show_by_code(text) to anon, authenticated;
grant execute on function public.search_show_songs(text, text, int) to anon, authenticated;
grant execute on function public.submit_request(text, text, text, text) to anon, authenticated;

-- Create the KJ profile automatically when a KJ signs up.
create or replace function public.handle_new_kj()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.kj_profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_kj() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_kj();

-- Requests show up live on the KJ's screen.
alter publication supabase_realtime add table public.song_requests;
