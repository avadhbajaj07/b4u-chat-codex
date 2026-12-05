import { origin, scope } from '@/lib/codex/oauth'

export function GET() {
  return Response.json({
    issuer: origin,
    authorization_endpoint: origin + '/api/codex/authorize',
    token_endpoint: origin + '/api/codex/token',
    registration_endpoint: origin + '/api/codex/register',
    revocation_endpoint: origin + '/api/codex/revoke',
    scopes_supported: [scope],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
  }, { headers: { 'Access-Control-Allow-Origin': '*' } })
}
