-- The city the concert map measures distances from. Unset means your most
-- visited city. Roughly where someone lives, so it's private: unlike the
-- other profile columns it gets no select grant (see 0007), and only the
-- server reads and writes it, for the signed-in user (/api/profile/home).
alter table profiles
  add column if not exists home_city_id bigint references cities (geoname_id) on delete set null;
