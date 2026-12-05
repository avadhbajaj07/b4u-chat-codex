const credentialPatterns = [
  /\b(?:wacrm_live_|sb_secret_|sk_(?:live|test)_|rk_(?:live|test)_|gh[pousr]_|github_pat_|xox[baprs]-)[A-Za-z0-9_-]{12,}\b/g,
  /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b/g,
  /\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{16,}\b/g,
  /\b((?:otp|verification code|one-time (?:passcode|code))\s*(?:is\s+|[:=]\s*)?)(\d{4,8})\b/gi,
]

function redactText(value: string) {
  const otp = credentialPatterns.at(-1)!
  const text = credentialPatterns.slice(0, -1).reduce(
    (result, pattern) => result.replace(pattern, '[credential redacted]'),
    value,
  )
  return text.replace(otp, '$1[code redacted]')
}

export function redactCodexContent(value: unknown): unknown {
  if (typeof value === 'string') return redactText(value)
  if (Array.isArray(value)) return value.map(redactCodexContent)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, field]) => [key, redactCodexContent(field)]))
  }
  return value
}

export async function protectCodexResponse(response: Response) {
  if (!response.headers.get('content-type')?.includes('application/json')) return response
  const body = await response.json()
  const headers = new Headers(response.headers)
  headers.delete('content-length')
  headers.set('Cache-Control', 'no-store')
  return Response.json(redactCodexContent(body), { status: response.status, headers })
}
