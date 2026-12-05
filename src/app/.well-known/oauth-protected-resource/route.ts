import { protectedMetadata } from '@/lib/codex/oauth'

export function GET() {
  return Response.json(protectedMetadata, { headers: { 'Access-Control-Allow-Origin': '*' } })
}
