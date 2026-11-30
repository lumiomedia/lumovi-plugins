import { beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetForTests, __setKidsForTests, __setKidsRatingsForTests } from '@/lib/plugin-sdk'
import { __resetVodKidsForTests, ensureVodKidsAllowed, filterVodForKids, requestVodKidsVerdicts, vodKidsAllowed, vodKidsPending } from './kids-vod'
import type { VodItem } from './vod-client'

const vod = (key: string, kind: 'movie' | 'series', tmdbId?: number): VodItem =>
  ({ key, kind, title: key, categoryId: '1', categoryName: 'X', ...(tmdbId != null ? { tmdbId } : {}) })

const kidsMovie = vod('pippi', 'movie', 1)
const mommy = vod('mommy', 'movie', 500)
const xiii = vod('xiii', 'series', 600)
const bluey = vod('bluey', 'series', 2)
const unmatched = vod('okand', 'movie')

beforeEach(() => {
  __resetForTests()
  __resetVodKidsForTests()
  __setKidsRatingsForTests(['movie:1', 'tv:2'])
})

describe('VOD i barnprofilen', () => {
  it('vanlig profil: allt visas och spelas, listan orörd', () => {
    const items = [mommy, unmatched]
    expect(filterVodForKids(items)).toBe(items)
    expect(vodKidsAllowed(mommy)).toBe(true)
  })

  it('barnprofil: okontrollerat döljs; efter kontroll bara godkänt, serier på tv-id', async () => {
    __setKidsForTests({ enabled: true, liveTv: true })
    const items = [kidsMovie, mommy, xiii, bluey, unmatched]
    expect(filterVodForKids(items)).toEqual([])
    expect(vodKidsPending(items)).toBe(true)
    await requestVodKidsVerdicts(items)
    expect(filterVodForKids(items).map((i) => i.key)).toEqual(['pippi', 'bluey'])
    expect(vodKidsAllowed(mommy)).toBe(false)
    expect(vodKidsAllowed(xiii)).toBe(false)
    expect(vodKidsPending(items)).toBe(false)
  })

  it('titlar utan TMDb-träff döljs, utom när allowUnratedAddons är på', async () => {
    __setKidsForTests({ enabled: true, liveTv: true })
    expect(vodKidsAllowed(unmatched)).toBe(false)
    __setKidsForTests({ allowUnratedAddons: true })
    expect(vodKidsAllowed(unmatched)).toBe(true)
    // En titel MED träff följer fortfarande registret.
    expect(vodKidsAllowed(mommy)).toBe(false)
  })

  it('äldre värd utan kidsAllowedTitles: inget med TMDb-id visas eller spelas', async () => {
    __setKidsForTests({ enabled: true, liveTv: true })
    __setKidsRatingsForTests(['movie:1'], null)
    await requestVodKidsVerdicts([kidsMovie])
    expect(filterVodForKids([kidsMovie])).toEqual([])
    expect(vodKidsPending([kidsMovie])).toBe(false)
    expect(await ensureVodKidsAllowed(kidsMovie)).toBe(false)
  })

  it('ensureVodKidsAllowed frågar registret och svarar för en enskild titel', async () => {
    __setKidsForTests({ enabled: true, liveTv: true })
    expect(await ensureVodKidsAllowed(kidsMovie)).toBe(true)
    expect(await ensureVodKidsAllowed(mommy)).toBe(false)
  })

  it('fel i registret: dolt, och nästa fråga försöker igen', async () => {
    __setKidsForTests({ enabled: true, liveTv: true })
    const fn = vi.fn().mockRejectedValueOnce(new Error('nät')).mockResolvedValue(new Map([['movie:1', true]]))
    __setKidsRatingsForTests([], fn)
    await requestVodKidsVerdicts([kidsMovie])
    expect(vodKidsAllowed(kidsMovie)).toBe(false)
    await requestVodKidsVerdicts([kidsMovie])
    expect(vodKidsAllowed(kidsMovie)).toBe(true)
  })

  it('ändrade barninställningar släpper svaren', async () => {
    __setKidsForTests({ enabled: true, liveTv: true })
    await requestVodKidsVerdicts([kidsMovie])
    expect(vodKidsAllowed(kidsMovie)).toBe(true)
    __setKidsForTests({ maxAge: 3 })
    expect(vodKidsAllowed(kidsMovie)).toBe(false)
  })
})
