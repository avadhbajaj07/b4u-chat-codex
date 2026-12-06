import { normalizeScopes, type ApiScope } from '@/lib/api-keys/scopes'

const readScopes: ApiScope[] = [
  'conversations:read', 'messages:read', 'contacts:read', 'templates:read',
]

export const optionalPermissions = [
  { scope: 'messages:send', label: 'Send WhatsApp replies and approved templates' },
  { scope: 'contacts:write', label: 'Create and update contacts' },
  { scope: 'templates:write', label: 'Submit message templates to Meta' },
  { scope: 'wordpress:manage', label: 'Enable and pause WordPress automation rules' },
  { scope: 'wordpress:read', label: 'Read WordPress automation and checkout recovery reports' },
  { scope: 'broadcasts:send', label: 'Launch and track broadcasts' },
] as const satisfies ReadonlyArray<{ scope: ApiScope; label: string }>

export function approvedScopes(values: readonly string[]): ApiScope[] | null {
  const requested = new Set(values)
  const scopes = optionalPermissions.filter(permission => requested.delete(permission.scope))
  return requested.size ? null : [...readScopes, ...scopes.map(permission => permission.scope)]
}

export function storedScopes(input: unknown) {
  const granted = normalizeScopes(input)
  if (!granted) return null
  const allowed = new Set<ApiScope>([...readScopes, ...optionalPermissions.map(p => p.scope)])
  return granted.every(scope => allowed.has(scope)) ? granted : null
}
