-- OAuth credentials are opaque and only their hashes are stored.
create table public.codex_connections (
  id uuid primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  redirect_uri text not null,
  code_hash text unique,
  code_challenge text,
  code_expires_at timestamptz not null,
  access_hash text unique,
  access_expires_at timestamptz,
  refresh_hash text unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index codex_connections_user_account on public.codex_connections (user_id, account_id);
create index codex_connections_account on public.codex_connections (account_id);
alter table public.codex_connections enable row level security;
revoke all on public.codex_connections from public, anon, authenticated;
grant select, insert, update, delete on public.codex_connections to service_role;
