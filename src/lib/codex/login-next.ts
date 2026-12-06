// Only known local connection pages can be resumed through the login form.
export function connectionLoginDestination(value: string | null) {
  if (!value) return null
  if (/^\/connect\/woocommerce(?:\?pair=[a-f0-9-]{36})?$/.test(value)) return value
  return /^\/connect\/codex(?:\?request=[A-Za-z0-9_.-]{1,5500})?$/.test(value) ? value : null
}
