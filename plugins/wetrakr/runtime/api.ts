import type { ApiResult, Pagination } from './types'

/** Appens proxy (src-tauri/src/plugins_wetrakr.rs) — WeTrakr skickar inga CORS-headers. */
const PROXY = '/api/plugins/wetrakr/call'

export type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'

export interface CallOptions {
  query?: Record<string, string | number | boolean>
  body?: unknown
  /** Utan användarens token (räknas då mot appens nyckel). */
  anonymous?: boolean
  /** En annan token än den sparade (utloggningen skickar den som ska återkallas). */
  token?: string | null
  /** WeTrakrs Idempotency-Key: ett omförsök med samma nyckel och kropp görs inte två gånger. */
  idempotencyKey?: string
  /** OAuth: ett 429 här (slow_down, för många koder) gäller bara det anropet och pausar inte pluginet. */
  noPause?: boolean
}

export interface WetrakrApi {
  call<T>(method: Method, path: string, opts?: CallOptions): Promise<ApiResult<T>>
  /** Till hit (ms) skickas inget — WeTrakr eller appens kö bad oss vänta. */
  pausedUntil(): number
}

type ProxyBody = { status?: number; data?: unknown; pagination?: Pagination | null; retryAfter?: number | null; error?: string }

/// Anrop till WeTrakr genom appen. Användarens token skickas på allt som inte
/// är `anonymous` — då räknas kvoten mot användaren, inte mot appens nyckel.
/// Ett 401 förnyar token EN gång (delad mellan samtidiga anrop) och gör om
/// anropet; ett 429 pausar alla anrop till `retryAfter`.
export function createWetrakrApi(deps: {
  fetchImpl: typeof fetch
  clientId: string
  getToken(): Promise<string | null>
  now(): number
  log(message: string): void
  onUnauthorized(): Promise<string | null>
}): WetrakrApi {
  let pausedUntil = 0
  let renewing: Promise<string | null> | null = null

  const renew = () => {
    renewing ??= deps.onUnauthorized().finally(() => { renewing = null })
    return renewing
  }

  async function send<T>(method: Method, path: string, opts: CallOptions, token: string | null): Promise<ApiResult<T>> {
    if (!opts.noPause && deps.now() < pausedUntil) return { ok: false, status: 429, error: 'paused', retryAfter: Math.ceil((pausedUntil - deps.now()) / 1000) }
    const payload: Record<string, unknown> = { clientId: deps.clientId, method, path }
    if (opts.query) payload.query = opts.query
    if (opts.body !== undefined) payload.body = opts.body
    if (token) payload.token = token
    if (opts.idempotencyKey) payload.idempotencyKey = opts.idempotencyKey
    let res: Response
    try {
      res = await deps.fetchImpl(PROXY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    } catch (error) {
      return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) }
    }
    let body: ProxyBody = {}
    try { body = (await res.json()) as ProxyBody } catch { /* tom kropp */ }
    if (!res.ok) {
      if (res.status === 429) return opts.noPause ? { ok: false, status: 429, error: 'local queue full', retryAfter: body.retryAfter ?? 60 } : paused(body.retryAfter ?? 60)
      // 400/413 är vårt eget fel; 502 och annat är "nådde inte fram".
      if (res.status === 400 || res.status === 413) return { ok: false, status: res.status, error: body.error ?? `proxy ${res.status}` }
      return { ok: false, status: 0, error: body.error ?? `proxy ${res.status}` }
    }
    const status = typeof body.status === 'number' ? body.status : 0
    if (status === 429) {
      if (!opts.noPause) return paused(body.retryAfter ?? 60)
      const d = body.data as { error?: unknown } | null | undefined
      return { ok: false, status, error: typeof d?.error === 'string' ? d.error : 'rate limited', retryAfter: body.retryAfter ?? undefined, data: body.data }
    }
    if (status >= 200 && status < 300) return { ok: true, status, data: body.data as T, pagination: body.pagination ?? null }
    const data = body.data as { error?: unknown; message?: unknown } | null | undefined
    const error = typeof data?.error === 'string' ? data.error : typeof data?.message === 'string' ? data.message : `HTTP ${status}`
    return { ok: false, status, error, data: body.data }
  }

  function paused<T>(retryAfterS: number): ApiResult<T> {
    pausedUntil = Math.max(pausedUntil, deps.now() + retryAfterS * 1000)
    deps.log(`paus ${retryAfterS} s (429)`)
    return { ok: false, status: 429, error: 'rate limited', retryAfter: retryAfterS }
  }

  return {
    pausedUntil: () => pausedUntil,
    async call<T>(method: Method, path: string, opts: CallOptions = {}): Promise<ApiResult<T>> {
      const explicit = opts.token !== undefined
      const token = opts.anonymous ? null : explicit ? opts.token ?? null : await deps.getToken()
      const first = await send<T>(method, path, opts, token)
      if (first.ok || first.status !== 401 || opts.anonymous || explicit) return first
      const fresh = await renew()
      if (!fresh) return first
      return send<T>(method, path, opts, fresh)
    },
  }
}
