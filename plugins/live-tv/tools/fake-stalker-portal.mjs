#!/usr/bin/env node
/**
 * Fejkad Stalker/Ministra-portal för lokal testning av appens Stalker-brygga.
 *
 * Varför den finns: det finns ingen portal att testa mot (Stalker-stödet är
 * EXPERIMENTELLT), och bryggan i appen (src-tauri/src/stalker*.rs) ska ändå
 * gå att köra hela vägen: handskakning → profil → kanaler/filmer/serier →
 * tv-guide → create_link med en NY play_token varje gång.
 *
 * Kör:   node tools/fake-stalker-portal.mjs [--port 8788] [--cookie-on-stream]
 * Portal i appen: http://127.0.0.1:8788/c/  MAC: valfri (loggas maskerad)
 *
 * --cookie-on-stream: strömmarna (/stream/*) kräver MAC-cookien, som hos
 * portaler där bryggan måste proxa i stället för att peka vidare (302). Då
 * serveras en lokal HLS (huvudlista → variant → segment, relativa och
 * absoluta adresser) där varje steg kräver cookien.
 *
 * Svarar på de två vanliga sökvägarna: /portal.php och
 * /stalker_portal/server/load.php. get_all_channels svarar TOMT så att
 * appens paginerade reserv (get_ordered_list) körs.
 */
import { createServer } from 'node:http'

const args = process.argv.slice(2)
const port = Number(args[args.indexOf('--port') + 1]) || 8788
const cookieOnStream = args.includes('--cookie-on-stream')
const PAGE = 14

const HLS = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'
const BIPBOP = 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8'

const genres = [
  { id: '1', title: 'Nyheter' },
  { id: '2', title: 'Sport & <fotboll>' },
  { id: '3', title: 'Film' },
]
const channels = Array.from({ length: 30 }, (_, i) => ({
  id: String(100 + i),
  name: `Testkanal ${i + 1}${i === 3 ? ' & <special>' : ''}`,
  number: String(i + 1),
  logo: '',
  tv_genre_id: genres[i % genres.length].id,
  cmd: `ffrt http://localhost/ch/${100 + i}`,
  tv_archive: i < 5 ? '1' : '0',
  tv_archive_duration: i < 5 ? '72' : '0',
  xmltv_id: i % 2 === 0 ? `test${i + 1}.se` : '',
}))
const vodCategories = [{ id: '10', title: 'Drama' }, { id: '11', title: 'Komedi' }]
const vods = Array.from({ length: 20 }, (_, i) => ({
  id: String(500 + i),
  name: `Testfilm ${i + 1}`,
  category_id: vodCategories[i % 2].id,
  cmd: `/media/film-${500 + i}.mpg`,
  year: String(2000 + i),
  rating_imdb: '7.1',
  added: '2026-01-01 10:00:00',
  screenshot_uri: '',
}))
const seriesCategories = [{ id: '20', title: 'Serier' }]
const series = Array.from({ length: 3 }, (_, i) => ({
  id: String(900 + i),
  name: `Testserie ${i + 1}`,
  category_id: '20',
  cmd: `/media/serie-${900 + i}.mpg`,
  series: [1, 2, 3, 4],
}))

let tokenCounter = 0
let playCounter = 0
const tokens = new Set()

function macOf(cookie) {
  const m = /mac=([^;]+)/.exec(cookie ?? '')
  return m ? decodeURIComponent(m[1]) : null
}

function maskMac(cookie) {
  const mac = macOf(cookie)
  if (!mac) return '(ingen mac)'
  return `${mac.slice(0, 8)}:**:**:**`
}

function js(res, value) {
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ js: value }))
}

function page(rows, p) {
  const n = Math.max(1, Number(p) || 1)
  return { total_items: rows.length, max_page_items: PAGE, data: rows.slice((n - 1) * PAGE, n * PAGE) }
}

function epgFor(chId) {
  const now = Math.floor(Date.now() / 1000)
  const start = now - (now % 3600) - 6 * 3600
  return Array.from({ length: 30 }, (_, i) => ({
    id: `${chId}-${i}`,
    ch_id: chId,
    name: `Program ${i + 1} på ${chId}`,
    descr: i % 3 === 0 ? 'Beskrivning & <detaljer>' : '',
    start_timestamp: String(start + i * 3600),
    stop_timestamp: String(start + (i + 1) * 3600),
  }))
}

function api(req, res, url) {
  const q = url.searchParams
  const type = q.get('type')
  const action = q.get('action')
  const auth = req.headers.authorization ?? ''
  console.log(`[portal] ${type}/${action} mac=${maskMac(req.headers.cookie)} ua=${(req.headers['user-agent'] ?? '').includes('MAG200') ? 'MAG' : 'ANNAN'}`)

  if (type === 'stb' && action === 'handshake') {
    const token = `T${++tokenCounter}`
    tokens.add(token)
    return js(res, { token })
  }
  const bearer = auth.replace(/^Bearer\s+/, '')
  if (!tokens.has(bearer)) {
    res.writeHead(200, { 'Content-Type': 'text/plain' })
    return res.end('Authorization failed.')
  }
  if (type === 'stb' && action === 'get_profile') return js(res, { id: 1, status: 0, phone: '', expire_billing_date: '2030-12-31 23:59:59' })
  if (type === 'stb' && action === 'do_auth') return js(res, true)
  if (type === 'account_info' && action === 'get_main_info') return js(res, { phone: '', end_date: '2030-12-31' })

  if (type === 'itv' && action === 'get_genres') return js(res, [{ id: '*', title: 'Alla' }, ...genres])
  if (type === 'itv' && action === 'get_all_channels') return js(res, { total_items: 0, data: [] })
  if (type === 'itv' && action === 'get_ordered_list') return js(res, page(channels, q.get('p')))
  if (type === 'itv' && action === 'get_epg_info') {
    const data = {}
    for (const ch of channels) data[ch.id] = epgFor(ch.id)
    return js(res, { data })
  }
  if (type === 'itv' && action === 'get_short_epg') return js(res, epgFor(q.get('ch_id')).slice(5, 10))
  if (type === 'vod' && action === 'get_categories') return js(res, [{ id: '*', title: 'Alla' }, ...vodCategories])
  if (type === 'vod' && action === 'get_ordered_list') {
    const cat = q.get('category')
    const movieId = q.get('movie_id')
    if (movieId) {
      // En film slagen direkt på id (bryggans riktade uppslag efter en cachemiss).
      const film = vods.find((row) => row.id === movieId)
      if (film) return js(res, page([film], 1))
      // Säsonger för en serie: avsnittsnumren ligger direkt i säsongsraden.
      const s = series.find((row) => row.id === movieId)
      return js(res, page(s ? [1, 2].map((n) => ({ id: `${movieId}:${n}`, name: `Säsong ${n}`, season_number: String(n), cmd: s.cmd, series: [1, 2, 3, 4] })) : [], 1))
    }
    return js(res, page(vods.filter((v) => !cat || cat === '*' || v.category_id === cat), q.get('p')))
  }
  if (type === 'series' && action === 'get_categories') return js(res, seriesCategories)
  if (type === 'series' && action === 'get_ordered_list') {
    const movieId = q.get('movie_id')
    if (movieId) {
      const s = series.find((row) => row.id === movieId)
      return js(res, page(s ? [1, 2].map((n) => ({ id: `${movieId}:${n}`, name: `Säsong ${n}`, season_number: String(n), cmd: s.cmd, series: [1, 2, 3, 4] })) : [], 1))
    }
    return js(res, page(series, q.get('p')))
  }
  if (action === 'create_link') {
    const token = `play${++playCounter}`
    const cmd = q.get('cmd') ?? ''
    const archive = type === 'tv_archive' ? ' (arkiv)' : ''
    console.log(`[portal] create_link ${type} → ny play_token=${token}${archive}`)
    // Riktiga portaler lägger MAC:en i länken (`mac=…`): bryggan får aldrig
    // logga länken eller skicka den i ett felsvar.
    const mac = macOf(req.headers.cookie) ?? ''
    return js(res, { cmd: `ffmpeg http://127.0.0.1:${port}/stream/${type}.m3u8?play_token=${token}&mac=${encodeURIComponent(mac)}&src=${encodeURIComponent(cmd)}` })
  }
  return js(res, [])
}

/** En MPEG-TS-nullpaketsföljd: giltig TS, ingen bild — räcker för att se att kedjan går. */
function nullSegment(packets = 64) {
  const buf = Buffer.alloc(188 * packets, 0xff)
  for (let i = 0; i < packets; i++) buf.set([0x47, 0x1f, 0xff, 0x10], i * 188)
  return buf
}

/**
 * Lokal HLS bakom cookien (--cookie-on-stream): huvudlistan pekar RELATIVT på
 * varianten, varianten har ett relativt och ett ABSOLUT segment. Varje steg
 * kräver MAC-cookien — precis det bryggans proxyläge måste klara.
 */
function localHls(res, pathname) {
  if (/^\/stream\/[a-z_]+\.m3u8$/.test(pathname)) {
    res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' })
    return res.end('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nhls/variant.m3u8?v=1\n')
  }
  if (pathname === '/stream/hls/variant.m3u8') {
    res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' })
    return res.end([
      '#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:2', '#EXT-X-MEDIA-SEQUENCE:0',
      '#EXTINF:2.0,', 'seg0.ts',
      '#EXTINF:2.0,', `http://127.0.0.1:${port}/stream/hls/seg1.ts`,
      '#EXT-X-ENDLIST', '',
    ].join('\n'))
  }
  if (/^\/stream\/hls\/seg\d+\.ts$/.test(pathname)) {
    res.writeHead(200, { 'Content-Type': 'video/mp2t' })
    return res.end(nullSegment())
  }
  res.writeHead(404)
  res.end()
}

function proxyStream(req, res, url) {
  if (cookieOnStream && !/mac=/.test(req.headers.cookie ?? '')) {
    console.log(`[portal] ${url.pathname} utan cookie → 403`)
    res.writeHead(403)
    return res.end()
  }
  if (cookieOnStream) {
    console.log(`[portal] ${url.pathname} med cookie`)
    return localHls(res, url.pathname)
  }
  const target = new URL(req.url.includes('/stream/vod') ? BIPBOP : HLS)
  console.log(`[portal] ström → ${target.host}`)
  res.writeHead(302, { Location: target.toString() })
  res.end()
}

createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`)
  if (url.pathname === '/portal.php' || url.pathname === '/stalker_portal/server/load.php') return api(req, res, url)
  if (url.pathname.startsWith('/stream/')) return proxyStream(req, res, url)
  res.writeHead(404)
  res.end()
}).listen(port, '127.0.0.1', () => {
  console.log(`Fejkad Stalker-portal: http://127.0.0.1:${port}/c/${cookieOnStream ? '  (cookie krävs på strömmen)' : ''}`)
})

