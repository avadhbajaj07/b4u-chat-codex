create table public.woocommerce_connections (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts(id) on delete cascade,
  site text not null,
  secret_hash text not null check (secret_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  enabled boolean not null default false
);
create index woocommerce_connections_workspace on public.woocommerce_connections(account_id);
create index woocommerce_connections_pending on public.woocommerce_connections(expires_at)
  where account_id is null;

create table public.woocommerce_events (
  connection_id uuid not null references public.woocommerce_connections(id) on delete cascade,
  event_key text not null,
  event_type text not null check (event_type in ('order_placed', 'payment_due', 'order_shipped', 'checkout_abandoned')),
  status text not null check (status in ('processing', 'preview', 'sent', 'failed')),
  message_id text,
  created_at timestamptz not null default now(),
  primary key (connection_id, event_key)
);
create index woocommerce_events_recent on public.woocommerce_events(connection_id, created_at desc);

alter table public.woocommerce_connections enable row level security;
alter table public.woocommerce_events enable row level security;
revoke all on public.woocommerce_connections, public.woocommerce_events from public, anon, authenticated;
grant select, insert, update, delete on public.woocommerce_connections, public.woocommerce_events to service_role;

create table public.woocommerce_opt_outs (
  account_id uuid not null references public.accounts(id) on delete cascade,
  phone text not null check (phone ~ '^[1-9][0-9]{7,14}$'),
  created_at timestamptz not null default now(),
  primary key (account_id, phone)
);
alter table public.woocommerce_opt_outs enable row level security;
revoke all on public.woocommerce_opt_outs from public, anon, authenticated;
grant select, insert, update, delete on public.woocommerce_opt_outs to service_role;
