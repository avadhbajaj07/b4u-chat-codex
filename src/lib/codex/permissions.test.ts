import { expect, it } from 'vitest'
import { approvedScopes, storedScopes } from './permissions'

it('grants read-only access by default and includes only explicitly approved writes', () => {
  expect(approvedScopes([])).toEqual([
    'conversations:read', 'messages:read', 'contacts:read', 'templates:read',
  ])
  expect(approvedScopes(['messages:send', 'messages:send'])).toEqual([
    ...approvedScopes([])!, 'messages:send',
  ])
})

it('rejects unrelated or malformed permissions', () => {
  expect(approvedScopes(['webhooks:manage'])).toBeNull()
  expect(storedScopes(['messages:read', 'webhooks:manage'])).toBeNull()
  expect(storedScopes(null)).toBeNull()
})
