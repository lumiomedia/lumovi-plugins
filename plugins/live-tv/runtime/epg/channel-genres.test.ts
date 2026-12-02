import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildGenreIndex, categoriesToGenre, loadGenreIndex, matchChannelGenre, packGenreIndex, unpackGenreIndex, GENRE_INDEX_STORAGE_KEY } from './channel-genres'

const row = (id: string, name: string, categories: string[], extra: Record<string, unknown> = {}) => ({ id, name, alt_names: [], country: id.split('.')[1]?.toUpperCase() ?? null, categories, ...extra })
const ch = (name: string, tvgId: string | null = null) => ({ name, tvgId })

describe('categoriesToGenre (iptv-org → våra åtta)', () => {
  it('översätter de vanliga och tar första som går att använda', () => {
    expect(categoriesToGenre(['sports'])).toBe('sport')
    expect(categoriesToGenre(['news'])).toBe('news')
    expect(categoriesToGenre(['animation', 'kids'])).toBe('kids')
    expect(categoriesToGenre(['movies'])).toBe('movie')
    expect(categoriesToGenre(['series'])).toBe('series')
    expect(categoriesToGenre(['education'])).toBe('documentary')
    expect(categoriesToGenre(['music'])).toBe('music')
    expect(categoriesToGenre(['comedy'])).toBe('entertainment')
    expect(categoriesToGenre(['general', 'news'])).toBe('news')
  })
  it('blandkanaler och sådant utan chip får ingen genre', () => {
    expect(categoriesToGenre(['general'])).toBeNull()
    expect(categoriesToGenre(['religious', 'shop'])).toBeNull()
    expect(categoriesToGenre([])).toBeNull()
    expect(categoriesToGenre(null)).toBeNull()
  })
})

describe('matchChannelGenre', () => {
  const index = buildGenreIndex([
    row('TV4Fakta.se', 'TV4 Fakta', ['documentary']),
    row('Eurosport1.fr', 'Eurosport 1', ['sports']),
    row('Eurosport1.se', 'Eurosport 1', ['sports']),
    row('CNN.us', 'CNN', ['news'], { alt_names: ['CNN International'] }),
    row('Nick.se', 'Nickelodeon', ['kids']),
    row('Nick.de', 'Nickelodeon', ['music']),
    row('SVT1.se', 'SVT1', []),
    row('Broken', '', ['news'], { country: null }),
  ])

  it('tvg-id först (också med kvalitetssuffix), sedan namnet', () => {
    expect(matchChannelGenre(index, ch('whatever', 'TV4Fakta.se'))).toBe('documentary')
    expect(matchChannelGenre(index, ch('SE: TV4 Fakta HD'))).toBe('documentary')
    expect(matchChannelGenre(index, ch('CNN International'))).toBe('news')
  })
  it('samma namn i flera länder med samma genre: genren', () => {
    expect(matchChannelGenre(index, ch('Eurosport 1 HD'))).toBe('sport')
  })
  it('samma namn med olika genre: landet ur tvg-id avgör, annars ingen gissning', () => {
    expect(matchChannelGenre(index, ch('Nickelodeon', 'Nickelodeon.se'))).toBe('kids')
    expect(matchChannelGenre(index, ch('Nickelodeon'))).toBeNull()
  })
  it('kanaler utan användbar kategori eller utan träff: null', () => {
    expect(matchChannelGenre(index, ch('SVT1 HD', 'SVT1.se'))).toBeNull()
    expect(matchChannelGenre(index, ch('Okänd kanal'))).toBeNull()
  })
  it('packad och uppackad ger samma svar (det som sparas lokalt)', () => {
    const again = unpackGenreIndex(packGenreIndex(index))!
    expect(matchChannelGenre(again, ch('SE: TV4 Fakta HD'))).toBe('documentary')
    expect(matchChannelGenre(again, ch('Nickelodeon', 'Nickelodeon.se'))).toBe('kids')
    expect(unpackGenreIndex('skräp')).toBeNull()
  })
})

describe('loadGenreIndex', () => {
  let mem = new Map<string, string>()
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) } }
  afterEach(() => { mem = new Map(); vi.restoreAllMocks() })
  const body = [row('Eurosport1.se', 'Eurosport 1', ['sports'])]
  const okFetch = () => vi.fn(async () => ({ ok: true, json: async () => body }) as unknown as Response)

  it('hämtar registret en gång och sparar den packade formen i en vecka', async () => {
    const f = okFetch()
    const now = 1_800_000_000_000
    const a = await loadGenreIndex({ fetchImpl: f, now: () => now, storage })
    expect(matchChannelGenre(a!, ch('Eurosport 1'))).toBe('sport')
    expect(mem.get(GENRE_INDEX_STORAGE_KEY)).toBeTruthy()
    await loadGenreIndex({ fetchImpl: f, now: () => now + 6 * 86_400_000, storage })
    expect(f).toHaveBeenCalledTimes(1)
    await loadGenreIndex({ fetchImpl: f, now: () => now + 8 * 86_400_000, storage })
    expect(f).toHaveBeenCalledTimes(2)
  })
  it('nätfel: den sparade (även gammal) används, annars null — inget kastas', async () => {
    const bad = vi.fn(async () => { throw new Error('offline') })
    expect(await loadGenreIndex({ fetchImpl: bad, now: () => 1, storage })).toBeNull()
    await loadGenreIndex({ fetchImpl: okFetch(), now: () => 1, storage })
    const old = await loadGenreIndex({ fetchImpl: bad, now: () => 1 + 30 * 86_400_000, storage })
    expect(matchChannelGenre(old!, ch('Eurosport 1'))).toBe('sport')
  })
})
