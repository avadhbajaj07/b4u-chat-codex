-- Keep access previously approved under the original workspace consent.
-- The application supplies an explicit set of permissions for each new grant.
alter table public.codex_connections
  add column scopes text[] not null default array[
    'conversations:read', 'messages:read', 'contacts:read', 'templates:read',
    'messages:send', 'contacts:write', 'templates:write', 'broadcasts:send'
  ]::text[];

alter table public.codex_connections
  alter column scopes set default array[
    'conversations:read', 'messages:read', 'contacts:read', 'templates:read'
  ]::text[],
  add constraint codex_connections_scope_allowlist check (
    scopes <@ array[
      'conversations:read', 'messages:read', 'contacts:read', 'templates:read',
      'messages:send', 'contacts:write', 'templates:write', 'broadcasts:send'
    ]::text[] and array_position(scopes, null) is null
  );
