alter table public.woocommerce_connections
  add column revoked_at timestamptz,
  add column settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object');

alter table public.woocommerce_events
  drop constraint woocommerce_events_event_type_check,
  drop constraint woocommerce_events_status_check,
  add constraint woocommerce_events_event_type_check check (event_type in (
    'order_placed', 'payment_due', 'order_shipped', 'checkout_abandoned',
    'payment_confirmed', 'payment_failed', 'order_cancelled', 'order_completed', 'order_refunded',
    'cod_confirmation_requested', 'invoice_requested', 'review_requested', 'subscription_renewed', 'booking_confirmed',
    'membership_payment', 'course_completed', 'digital_order_completed', 'appointment_confirmed',
    'form_submitted', 'test_message', 'checkout_recovered', 'product_back_in_stock'
  )),
  add constraint woocommerce_events_status_check check (status in (
    'processing', 'preview', 'sent', 'failed', 'retryable', 'unknown', 'recorded'
  )),
  add column cart_id text check (cart_id is null or cart_id ~ '^[a-f0-9]{48}$'),
  add column phone_number_id text,
  add column delivery_status text check (delivery_status is null or delivery_status in ('sent', 'delivered', 'read', 'failed'));

create index woocommerce_delivery_lookup on public.woocommerce_events(phone_number_id, message_id)
  where message_id is not null;
create index woocommerce_cart_messages on public.woocommerce_events(connection_id, cart_id)
  where cart_id is not null;

create table public.woocommerce_recovered_orders (
  connection_id uuid not null references public.woocommerce_connections(id) on delete cascade,
  order_id text not null,
  cart_id text not null check (cart_id ~ '^[a-f0-9]{48}$'),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  total numeric(20,6) not null check (total >= 0),
  created_at timestamptz not null default now(),
  primary key (connection_id, order_id),
  unique (connection_id, cart_id)
);
alter table public.woocommerce_recovered_orders enable row level security;
revoke all on public.woocommerce_recovered_orders from public, anon, authenticated;
grant select, insert, update, delete on public.woocommerce_recovered_orders to service_role;

alter table public.codex_connections
  drop constraint codex_connections_scope_allowlist,
  add constraint codex_connections_scope_allowlist check (
    scopes <@ array[
      'conversations:read', 'messages:read', 'contacts:read', 'templates:read',
      'messages:send', 'contacts:write', 'templates:write', 'broadcasts:send', 'wordpress:read', 'wordpress:manage'
    ]::text[] and array_position(scopes, null) is null
  );

create function public.b4u_wordpress_report(workspace uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'sites', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'site', c.site, 'live', c.enabled, 'automations', c.settings))
      from public.woocommerce_connections c where c.account_id = workspace and c.revoked_at is null
    ), '[]'::jsonb),
    'events_last_30_days', coalesce((
      select jsonb_agg(to_jsonb(counts))
      from (
        select e.event_type, coalesce(e.delivery_status, e.status) as status, count(*) as count
        from public.woocommerce_events e join public.woocommerce_connections c on c.id = e.connection_id
        where c.account_id = workspace and e.created_at >= now() - interval '30 days'
        group by e.event_type, coalesce(e.delivery_status, e.status)
      ) counts
    ), '[]'::jsonb),
    'paid_recovery_last_30_days', coalesce((
      select jsonb_agg(to_jsonb(totals))
      from (
        select r.currency, count(*) as orders, sum(r.total)::text as gross_total
        from public.woocommerce_recovered_orders r join public.woocommerce_connections c on c.id = r.connection_id
        where c.account_id = workspace and r.created_at >= now() - interval '30 days'
        group by r.currency order by r.currency
      ) totals
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.b4u_wordpress_report(uuid) from public, anon, authenticated;
grant execute on function public.b4u_wordpress_report(uuid) to service_role;

-- Set one automation switch without overwriting mappings or settings from a concurrent admin edit.
create function public.b4u_set_wordpress_automation(workspace uuid, site_id uuid, event_name text, enabled_value boolean)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  with updated as (
    update public.woocommerce_connections
    set settings = jsonb_set(
      settings,
      array[event_name],
      coalesce(settings -> event_name, '{}'::jsonb) || jsonb_build_object('enabled', enabled_value),
      true
    )
    where id = site_id and account_id = workspace and revoked_at is null
    returning id
  )
  select exists(select 1 from updated);
$$;

revoke all on function public.b4u_set_wordpress_automation(uuid,uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.b4u_set_wordpress_automation(uuid,uuid,text,boolean) to service_role;

alter table public.woocommerce_connections add column remote_management boolean not null default false;

create table public.woocommerce_commands (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.woocommerce_connections(id) on delete cascade,
  requested_by uuid not null,
  command_key uuid not null,
  operation text not null check (operation in ('list_products', 'list_orders', 'create_product', 'set_inventory')),
  input jsonb not null check (jsonb_typeof(input) = 'object'),
  state text not null default 'queued' check (state in ('queued','processing','done','failed')),
  result jsonb,
  lease uuid,
  lease_expires_at timestamptz,
  expires_at timestamptz not null default (now() + interval '1 day'),
  created_at timestamptz not null default now(),
  unique (connection_id, command_key)
);
create index woocommerce_commands_queue on public.woocommerce_commands(connection_id, created_at, id)
  where state in ('queued', 'processing');
alter table public.woocommerce_commands enable row level security;
revoke all on public.woocommerce_commands from public, anon, authenticated;
grant select, insert, update, delete on public.woocommerce_commands to service_role;

-- The oldest job holds the queue until acknowledged or until its lease expires.
-- A row lock prevents two polls from giving out different writes out of order.
create function public.b4u_claim_wordpress_command(site uuid, credential_hash text)
returns setof public.woocommerce_commands
language sql
security invoker
set search_path = ''
as $$
  with next_job as (
    select j.id from public.woocommerce_commands j
      join public.woocommerce_connections c on c.id = j.connection_id
    where j.connection_id = $1 and c.secret_hash = $2
      and c.revoked_at is null and c.remote_management and j.expires_at > now()
      and j.state in ('queued', 'processing')
    order by j.created_at, j.id
    limit 1
    for update of j
  )
  update public.woocommerce_commands j
  set state='processing', lease=gen_random_uuid(), lease_expires_at=now() + interval '2 minutes'
  where j.id in (select id from next_job) and coalesce(j.lease_expires_at, '-infinity'::timestamptz) < now()
  returning j.*;
$$;

revoke all on function public.b4u_claim_wordpress_command(uuid,text) from public, anon, authenticated;
grant execute on function public.b4u_claim_wordpress_command(uuid,text) to service_role;
