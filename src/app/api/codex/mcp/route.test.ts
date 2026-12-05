import { expect, it, vi } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { GET, POST } from './route'

vi.mock('@/lib/flows/admin-client', () => ({ supabaseAdmin: () => ({}) }))
vi.mock('@/lib/api-keys/store', () => ({ getAccountName: async () => 'Training workspace' }))
vi.mock('@/lib/codex/oauth', { spy: true })

import { authenticate, resource } from '@/lib/codex/oauth'

it('advertises sign-in and exposes the existing tools after workspace authentication', async () => {
  vi.mocked(authenticate).mockResolvedValueOnce(null)
  const challenge = await GET(new Request(resource))
  expect(challenge.status).toBe(401)
  expect(challenge.headers.get('www-authenticate')).toContain('oauth-protected-resource')

  vi.mocked(authenticate).mockResolvedValue({ id: 'grant', account_id: 'account-a', user_id: 'owner-a', scopes: ['messages:send', 'templates:write', 'broadcasts:send'] })
  const client = new Client({ name: 'test', version: '1' })
  const transport = new StreamableHTTPClientTransport(new URL(resource), {
    fetch: (input, init) => POST(new Request(input, init)),
    requestInit: { headers: { Authorization: 'Bearer mock-token' } },
  })

  try {
    await client.connect(transport)
    const { tools } = await client.listTools()
    expect(tools.map(tool => tool.name)).toEqual(expect.arrayContaining([
      'list_messages', 'send_message', 'create_template', 'send_broadcast',
    ]))
    expect(tools.map(tool => tool.name)).not.toContain('update_contact')

    vi.mocked(authenticate).mockResolvedValue({
      id: 'read-only', account_id: 'account-a', user_id: 'owner-a',
      scopes: ['messages:read', 'conversations:read', 'contacts:read', 'templates:read'],
    })
    const readOnlyTools = (await client.listTools()).tools.map(tool => tool.name)
    expect(readOnlyTools).toContain('list_messages')
    expect(readOnlyTools).not.toContain('send_message')
    expect(readOnlyTools).not.toContain('send_broadcast')
    expect(readOnlyTools).not.toContain('create_template')
    const identity = await client.callTool({ name: 'whoami', arguments: {} })
    expect(JSON.stringify(identity)).toContain('Training workspace')
  } finally {
    await client.close()
  }
})
