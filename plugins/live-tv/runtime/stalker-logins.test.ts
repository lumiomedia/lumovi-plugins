import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetForTests, readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID, getLiveTvLists, getXtreamLogins } from './live-tv-data'
import {
  STALKER_BRIDGE_BASE,
  deleteStalkerLogin,
  getStalkerLogins,
  isStalkerXtream,
  normalizeMac,
  randomMagMac,
  registerAllStalkerLogins,
  saveStalkerLogin,
  testStalkerLogin,
} from './stalker-logins'

type Call = { url: string; method: string; body: unknown }

function stubHost(calls: Call[], testReply: unknown = { ok: true, expDate: null, status: 'active', streamNeedsCookie: false }) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ url, method, body })
    if (url === '/api/stalker/test') return { ok: true, status: 200, json: async () => testReply } as Response
    if (url.startsWith('/api/stalker/register')) return { ok: true, status: 204, json: async () => ({}) } as Response
    // Importen (live-tv/import m.fl.) ska inte störa testerna.
    return { ok: true, status: 200, json: async () => ({}) } as Response
  }))
}

const INPUT = { portal: 'http://portal.example:8080/c/', mac: '00:1a:79:12:34:56' }

beforeEach(() => {
  __resetForTests()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('saveStalkerLogin', () => {
  it('registrerar och skapar en Xtream-inloggning mot bryggan', async () => {
    const calls: Call[] = []
    stubHost(calls)
    const { login, xtream } = await saveStalkerLogin(INPUT)

    const register = calls.find((c) => c.url === '/api/stalker/register' && c.method === 'POST')
    expect(register).toBeTruthy()
    const body = register!.body as { login: { id: string; portal: string; mac: string }; bridgeKey: string }
    expect(body.login.id).toBe(login.id)
    expect(body.login.mac).toBe('00:1A:79:12:34:56')
    expect(body.bridgeKey).toBe(login.bridgeKey)
    expect(login.bridgeKey.length).toBeGreaterThanOrEqual(32)

    expect(xtream).toMatchObject({ base: STALKER_BRIDGE_BASE, username: login.id, password: login.bridgeKey, format: 'ts', categoryIds: [], via: 'stalker' })
    expect(getXtreamLogins().map((x) => x.id)).toContain(xtream.id)
    expect(getXtreamLogins().find((x) => x.id === xtream.id)?.via).toBe('stalker')
    expect(getLiveTvLists().some((list) => list.xtreamLoginId === xtream.id)).toBe(true)
    expect(getStalkerLogins()).toHaveLength(1)
  })

  it('skickar cookiekravet från testet vidare till registreringen', async () => {
    const calls: Call[] = []
    stubHost(calls)
    await saveStalkerLogin({ ...INPUT, streamNeedsCookie: true })
    const register = calls.find((c) => c.url === '/api/stalker/register')
    expect((register!.body as { streamNeedsCookie?: boolean }).streamNeedsCookie).toBe(true)
  })

  it('MAC och portal hamnar aldrig i XtreamLogin eller listan', async () => {
    stubHost([])
    await saveStalkerLogin(INPUT)
    const xtreamJson = JSON.stringify(readPluginJson(LIVE_TV_PLUGIN_ID, 'xtream_logins', []))
    const listsJson = JSON.stringify(getLiveTvLists())
    for (const text of [xtreamJson, listsJson]) {
      expect(text).not.toContain('00:1A:79:12:34:56')
      expect(text.toLowerCase()).not.toContain('00:1a:79:12:34:56')
      expect(text).not.toContain('portal.example')
    }
  })

  it('avvisar en ogiltig MAC utan att registrera något', async () => {
    const calls: Call[] = []
    stubHost(calls)
    await expect(saveStalkerLogin({ ...INPUT, mac: 'inte-en-mac' })).rejects.toThrow()
    expect(calls.some((c) => c.url.startsWith('/api/stalker/register'))).toBe(false)
    expect(getStalkerLogins()).toHaveLength(0)
  })

  it('sparar om samma inloggning med samma id och bryggnyckel', async () => {
    stubHost([])
    const first = await saveStalkerLogin(INPUT)
    const second = await saveStalkerLogin({ ...INPUT, id: first.login.id, login: 'konto' })
    expect(second.login.id).toBe(first.login.id)
    expect(second.login.bridgeKey).toBe(first.login.bridgeKey)
    expect(getStalkerLogins()).toHaveLength(1)
    expect(getXtreamLogins().filter((x) => x.via === 'stalker')).toHaveLength(1)
  })
})

describe('saveStalkerLogin: lagning och dubbletter', () => {
  it('lagning på en ny enhet behåller den synkade bryggnyckeln (xtream_logins synkas)', async () => {
    // Enhet 2: Xtream-inloggningen mot bryggan har synkats hit, stalker_logins inte.
    writePluginJson(LIVE_TV_PLUGIN_ID, 'xtream_logins', [
      { id: 'L1', base: STALKER_BRIDGE_BASE, username: 'L1', password: 'synkad-nyckel-fran-enhet-1', format: 'ts', categoryIds: ['7'], via: 'stalker' },
    ])
    const calls: Call[] = []
    stubHost(calls)
    const { login, xtream } = await saveStalkerLogin({ ...INPUT, id: 'L1' })
    expect(login.bridgeKey).toBe('synkad-nyckel-fran-enhet-1')
    expect(xtream.password).toBe('synkad-nyckel-fran-enhet-1')
    expect(xtream.categoryIds).toEqual(['7'])
    const register = calls.find((c) => c.url === '/api/stalker/register' && c.method === 'POST')
    expect((register!.body as { bridgeKey: string }).bridgeKey).toBe('synkad-nyckel-fran-enhet-1')
  })

  it('samma portal och MAC utan id återanvänder inloggningen (samma id och nyckel)', async () => {
    stubHost([])
    const first = await saveStalkerLogin(INPUT)
    // Annan stavning av samma portal och MAC.
    const second = await saveStalkerLogin({ portal: ' HTTP://Portal.Example:8080/c ', mac: '00-1A-79-12-34-56' })
    expect(second.login.id).toBe(first.login.id)
    expect(second.login.bridgeKey).toBe(first.login.bridgeKey)
    expect(getStalkerLogins()).toHaveLength(1)
    expect(getXtreamLogins().filter((x) => x.via === 'stalker')).toHaveLength(1)
    expect(getLiveTvLists().filter((list) => list.kind === 'xtream')).toHaveLength(1)
  })

  it('annan MAC på samma portal blir en egen inloggning', async () => {
    stubHost([])
    const first = await saveStalkerLogin(INPUT)
    const second = await saveStalkerLogin({ ...INPUT, mac: '00:1A:79:00:00:09' })
    expect(second.login.id).not.toBe(first.login.id)
    expect(getStalkerLogins()).toHaveLength(2)
  })
})

describe('deleteStalkerLogin', () => {
  it('avregistrerar och tar bort inloggningen och listan', async () => {
    const calls: Call[] = []
    stubHost(calls)
    const { login, xtream } = await saveStalkerLogin(INPUT)
    await deleteStalkerLogin(login.id)
    expect(calls.some((c) => c.method === 'DELETE' && c.url === `/api/stalker/register/${encodeURIComponent(login.id)}`)).toBe(true)
    expect(getStalkerLogins()).toHaveLength(0)
    expect(getXtreamLogins().some((x) => x.id === xtream.id)).toBe(false)
    expect(getLiveTvLists().some((list) => list.xtreamLoginId === xtream.id)).toBe(false)
  })
})

describe('registerAllStalkerLogins', () => {
  it('registrerar varje sparad inloggning', async () => {
    stubHost([])
    await saveStalkerLogin(INPUT)
    await saveStalkerLogin({ ...INPUT, mac: '00:1A:79:00:00:02' })
    const calls: Call[] = []
    stubHost(calls)
    await registerAllStalkerLogins()
    expect(calls.filter((c) => c.url === '/api/stalker/register' && c.method === 'POST')).toHaveLength(2)
  })

  it('är tyst när värden inte svarar', async () => {
    stubHost([])
    await saveStalkerLogin(INPUT)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('nere') }))
    await expect(registerAllStalkerLogins()).resolves.toBeUndefined()
  })
})

describe('testStalkerLogin', () => {
  it('skickar inloggningen till värdens test och returnerar svaret', async () => {
    const calls: Call[] = []
    stubHost(calls, { ok: true, expDate: 1_900_000_000, status: 'active', streamNeedsCookie: false })
    const result = await testStalkerLogin(INPUT)
    expect(result).toEqual({ ok: true, expDate: 1_900_000_000, status: 'active', streamNeedsCookie: false })
    const body = calls[0].body as { login: { mac: string } }
    expect(body.login.mac).toBe('00:1A:79:12:34:56')
  })

  it('ger upp efter 30 s och svarar unreachable', async () => {
    const asked: number[] = []
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
      asked.push(ms)
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), 0)
      return controller.signal
    })
    // Värden svarar aldrig — bara signalen kan avbryta.
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason))
    })))
    await expect(testStalkerLogin(INPUT)).resolves.toMatchObject({ ok: false, error: 'unreachable' })
    expect(asked).toEqual([30_000])
  })

  it('ett nätverksfel blir error unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('nere') }))
    await expect(testStalkerLogin(INPUT)).resolves.toMatchObject({ ok: false, error: 'unreachable' })
  })
})

describe('isStalkerXtream', () => {
  it('känner igen bryggan på fältet eller adressen', () => {
    expect(isStalkerXtream({ base: 'http://panel:8080' })).toBe(false)
    expect(isStalkerXtream({ base: STALKER_BRIDGE_BASE })).toBe(true)
    expect(isStalkerXtream({ base: 'http://x', via: 'stalker' })).toBe(true)
  })
})

describe('MAC', () => {
  it('normalizeMac', () => {
    expect(normalizeMac('00-1a-79-ab-cd-ef')).toBe('00:1A:79:AB:CD:EF')
    expect(normalizeMac(' 001A79ABCDEF ')).toBe('00:1A:79:AB:CD:EF')
    expect(normalizeMac('zz')).toBeNull()
    expect(normalizeMac('00:1A:79:AB:CD')).toBeNull()
  })
  it('randomMagMac har MAG-prefixet och är giltig', () => {
    const mac = randomMagMac()
    expect(mac).toMatch(/^00:1A:79(:[0-9A-F]{2}){3}$/)
    expect(normalizeMac(mac)).toBe(mac)
    expect(randomMagMac()).not.toBe(mac)
  })
})
