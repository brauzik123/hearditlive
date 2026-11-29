-- Completed songs counts a band as its people: Migos on a song needs Quavo,
-- Offset and Takeoff. artist_groups (0018) only knows the members someone
-- has logged; this marks a band whose whole lineup was fetched from
-- MusicBrainz, so a half-known band is never split into its members.
alter table artists add column if not exists members_checked_at timestamptz;

-- Your own say on whether a name on a song counts as an artist: a label
-- credited over a crowd ("Dreamville") doesn't, and is left out
-- automatically; this overrides that guess either way. Keyed by the name
-- (lowercase, letters and digits), since such names often aren't artists
-- in the app at all.
create table if not exists credit_choices (
  user_id  uuid not null references profiles (id) on delete cascade,
  name_key text not null check (char_length(name_key) between 1 and 120),
  counts   boolean not null,
  primary key (user_id, name_key)
);

alter table credit_choices enable row level security;
drop policy if exists "credit_choices own" on credit_choices;
create policy "credit_choices own" on credit_choices for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
