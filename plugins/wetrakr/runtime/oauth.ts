import type { OauthReply, OauthTransport } from '../../_shared/tracker-kit/device-auth'
import type { WetrakrApi } from './api'

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as Record<string, unknown>) } : {})

/// Tracker-kitets enhetsflöde mot WeTrakr. Felkoderna är redan Trakts
/// (authorization_pending, slow_down, expired_token, access_denied); här
/// mappas bara adresserna och tre WeTrakr-svar som kitet annars missförstår:
/// 404/409 på pollningen (okänd eller redan använd kod — kitet hade pollat
/// tills tiden tog slut) blir `expired_token`, och en avvisad förnyelse blir
/// `invalid_grant` så att kitet kopplar från i stället för att försöka igen.
export function createWetrakrTransport(
  api: WetrakrApi,
  clientId: string,
  readRefreshToken: () => string | null,
  /** En giltig access-token (förnyad om den gått ut) för utloggningen; utan den skickas kitets. */
  freshAccessToken?: () => Promise<string | null>,
): OauthTransport {
  const reply = (r: Awaited<ReturnType<WetrakrApi['call']>>): OauthReply => ({ status: r.status, data: obj(r.ok ? r.data : r.data) })
  return {
    async device() {
      const r = reply(await api.call('POST', '/oauth/device/code', { body: { client_id: clientId }, anonymous: true, noPause: true }))
      if (typeof r.data.verification_url === 'string' && r.data.verification_uri === undefined) r.data.verification_uri = r.data.verification_url
      if (r.status === 429 && !r.data.error) r.data.error = 'too_many_requests'
      return r
    },
    async token(form) {
      if (form.grant_type === 'refresh_token') {
        const r = reply(await api.call('POST', '/oauth/token/refresh', { body: { refresh_token: form.refresh_token, client_id: clientId }, anonymous: true, noPause: true }))
        if (r.status >= 400 && r.status < 500 && r.status !== 429) r.data.error = 'invalid_grant'
        return r
      }
      const r = reply(await api.call('POST', '/oauth/device/token', { body: { code: form.code ?? form.device_code, client_id: clientId }, anonymous: true, noPause: true }))
      if (r.status === 404 || r.status === 409) r.data.error = 'expired_token'
      return r
    },
    async revoke(form) {
      // En access-token äldre än 7 dygn ger 401, och då återkallas aldrig refresh-token.
      const token = (await freshAccessToken?.().catch(() => null)) ?? form.token ?? null
      return reply(await api.call('POST', '/oauth/logout', { body: { refresh_token: readRefreshToken() }, token, noPause: true }))
    },
  }
}
