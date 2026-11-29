-- Errors from people's browsers (a failed save, a page crash), kept here
-- because the hosting plan's logs only last about an hour. Written by the
-- server (/api/client-error) only, like api_usage. Old rows are swept by the
-- same route.
create table if not exists client_errors (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id    uuid references profiles(id) on delete set null,
  where_     text,
  message    text,
  code       text,
  details    text,
  user_agent text
);

create index if not exists client_errors_created_idx on client_errors (created_at desc);

alter table client_errors enable row level security;
revoke all on client_errors from anon, authenticated;
