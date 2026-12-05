// Only this exact local path can be resumed through the login form.
export function codexLoginDestination(value: string | null) {
  if (!value) return null
  return /^\/connect\/codex(?:\?request=[A-Za-z0-9_.-]{1,5500})?$/.test(value) ? value : null
}
