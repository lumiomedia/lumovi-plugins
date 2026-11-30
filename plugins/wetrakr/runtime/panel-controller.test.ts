import { describe, expect, it, vi } from 'vitest'
import { createPanelController, titleRef } from './panel-controller'
import type { TitleState } from './title-api'

const STATE: TitleState = {
  wtId: 126,
  community: { rating: 8.9, votes: 1011 },
  mine: { rating: null, favorite: false },
  collectionId: 12,
  collection: { status: 'watching', watched: 2, released: 4 },
  lists: [{ id: 1, name: 'A', included: true }, { id: 2, name: 'B', included: false }],
}

function fakeApi(overrides: Record<string, unknown> = {}) {
  return {
    loadTitleResult: vi.fn(async () => ({ ok: true as const, state: structuredClone(STATE) })),
    loadComments: vi.fn(async () => ({ enabled: true, comments: [{ id: 9, author: 'Rachel', text: 'Twist!', spoiler: true, at: null }] })),
    findNote: vi.fn(async () => null),
    setRating: vi.fn(async () => ({ ok: true as const })),
    removeRating: vi.fn(async () => ({ ok: true as const })),
    setFavorite: vi.fn(async () => ({ ok: true as const })),
    saveLists: vi.fn(async () => ({ ok: true as const })),
    saveNote: vi.fn(async () => ({ ok: true as const })),
    removeNote: vi.fn(async () => ({ ok: true as const })),
    planCollection: vi.fn(async () => ({ ok: true as const, collection: { status: 'planning', watched: 2, released: 4 } })),
    ...overrides,
  }
}

async function opened(api = fakeApi(), forget = vi.fn()) {
  const c = createPanelController({ api, ref: { tmdbId: '155', kind: 'movie' }, forgetLists: forget })
  await c.open()
  return { c, api, forget }
}

describe('titleRef', () => {
  it('film/serie och TMDb-id ur appens objekt; utan TMDb-id ingen knapp', () => {
    expect(titleRef({ id: 'movie-155', type: 'movie' })).toEqual({ tmdbId: '155', kind: 'movie' })
    expect(titleRef({ id: 'tv-1396', type: 'tv' })).toEqual({ tmdbId: '1396', kind: 'show' })
    expect(titleRef({ id: '155', type: 'movie' })).toEqual({ tmdbId: '155', kind: 'movie' })
    expect(titleRef({ id: 'x', type: 'movie', tmdbId: 603 } as never)).toEqual({ tmdbId: '603', kind: 'movie' })
    expect(titleRef({ id: 'stremio:abc', type: 'movie' })).toBeNull()
  })
})

describe('panelen', () => {
  it('öppnas: läge och kommentarer läses, inget innan', async () => {
    const api = fakeApi()
    const c = createPanelController({ api, ref: { tmdbId: '155', kind: 'movie' }, forgetLists: vi.fn() })
    expect(api.loadTitleResult).not.toHaveBeenCalled()
    await c.open()
    expect(c.get()).toMatchObject({ phase: 'ready', title: { community: { rating: 8.9 } }, comments: { enabled: true } })
    expect(api.loadComments).toHaveBeenCalledWith(126, 'movie')
  })

  it('okänd titel hos WeTrakr: fas missing', async () => {
    const { c } = await opened(fakeApi({ loadTitleResult: vi.fn(async () => ({ ok: false, reason: 'missing' })) }))
    expect(c.get().phase).toBe('missing')
  })

  it('betyg sätts direkt med ett tryck, och backar med felet om WeTrakr säger nej', async () => {
    const { c, forget } = await opened()
    const pending = c.rate(8)
    expect(c.get().title?.mine.rating).toBe(8)
    await pending
    expect(forget).toHaveBeenCalledWith(['ratings:'])
    const bad = await opened(fakeApi({ setRating: vi.fn(async () => ({ ok: false, error: 'rejected' })) }))
    await bad.c.rate(3)
    expect(bad.c.get().title?.mine.rating).toBeNull()
    expect(bad.c.get().error).toBe('rejected')
  })

  it('samma betyg igen tar bort betyget', async () => {
    const { c, api } = await opened()
    await c.rate(7)
    await c.rate(7)
    expect(api.removeRating).toHaveBeenCalledWith('155', 'movie')
    expect(c.get().title?.mine.rating).toBeNull()
  })

  it('favorit växlar och backar vid fel', async () => {
    const { c, api } = await opened()
    await c.toggleFavorite()
    expect(api.setFavorite).toHaveBeenCalledWith('155', 'movie', true)
    expect(c.get().title?.mine.favorite).toBe(true)
    const bad = await opened(fakeApi({ setFavorite: vi.fn(async () => ({ ok: false, error: 'paused' })) }))
    await bad.c.toggleFavorite()
    expect(bad.c.get().title?.mine.favorite).toBe(false)
    expect(bad.c.get().error).toBe('paused')
  })

  it('listor: bockas lokalt och sparas som helhet; fel backar till det sparade', async () => {
    const { c, api, forget } = await opened()
    c.toggleList(2)
    expect(c.get().title?.lists.map((l) => l.included)).toEqual([true, true])
    expect(c.get().listsDirty).toBe(true)
    await c.saveLists()
    expect(api.saveLists).toHaveBeenCalledWith(126, 'movie', [{ id: 1, included: true }, { id: 2, included: true }])
    expect(c.get().listsDirty).toBe(false)
    expect(forget).toHaveBeenCalledWith(['mine:'])
    const bad = await opened(fakeApi({ saveLists: vi.fn(async () => ({ ok: false, error: 'x' })) }))
    bad.c.toggleList(1)
    await bad.c.saveLists()
    expect(bad.c.get().title?.lists.map((l) => l.included)).toEqual([true, false])
  })

  it('anteckning läses först på begäran, sparas och tas bort', async () => {
    const { c, api } = await opened(fakeApi({ findNote: vi.fn(async () => ({ text: 'IMAX', spoiler: false })) }))
    expect(api.findNote).not.toHaveBeenCalled()
    await c.openNote()
    expect(c.get().note).toMatchObject({ loaded: true, text: 'IMAX', spoiler: false })
    c.editNote('IMAX cut')
    c.setNoteSpoiler(true)
    await c.saveNote()
    expect(api.saveNote).toHaveBeenCalledWith('155', 'movie', 'IMAX cut', true)
    expect(c.get().note).toMatchObject({ loaded: true, text: 'IMAX cut', spoiler: true })
    await c.removeNote()
    expect(c.get().note).toMatchObject({ loaded: true, text: '', spoiler: false })
  })

  it('planera samlingen: låst medan anropet pågår, nytt läge ur svaret', async () => {
    const { c, api } = await opened()
    const pending = c.planCollection()
    expect(c.get().busy).toBe(true)
    void c.planCollection()
    await pending
    expect(api.planCollection).toHaveBeenCalledTimes(1)
    expect(c.get().title?.collection).toEqual({ status: 'planning', watched: 2, released: 4 })
    expect(c.get().busy).toBe(false)
  })

  it('spoiler visas först efter tryck', async () => {
    const { c } = await opened()
    expect(c.get().revealed.has('9')).toBe(false)
    c.reveal(9)
    expect(c.get().revealed.has('9')).toBe(true)
  })

  it('lyssnare får varje ändring, och slutar efter avregistrering', async () => {
    const { c } = await opened()
    const seen = vi.fn()
    const off = c.subscribe(seen)
    c.reveal(9)
    off()
    c.toggleList(1)
    expect(seen).toHaveBeenCalledTimes(1)
  })
})

describe('granskning steg 3: panelen', () => {
  const deferred = <T,>() => { let resolve!: (v: T) => void; const promise = new Promise<T>((r) => { resolve = r }); return { promise, resolve } }

  it('betyg: tryck medan en skrivning pågår ignoreras, så WeTrakr och panelen aldrig glider isär (I3)', async () => {
    const first = deferred<{ ok: false; error: string }>()
    const api = fakeApi({ setRating: vi.fn().mockReturnValueOnce(first.promise) })
    const { c } = await opened(api)
    const a = c.rate(7)
    await c.rate(8)
    expect(api.setRating).toHaveBeenCalledTimes(1)
    first.resolve({ ok: false, error: 'paused' })
    await a
    expect(c.get().title?.mine.rating).toBeNull()
  })

  it('favorit: dubbeltryck skickar en skrivning (I3)', async () => {
    const first = deferred<{ ok: true }>()
    const api = fakeApi({ setFavorite: vi.fn().mockReturnValueOnce(first.promise) })
    const { c } = await opened(api)
    const a = c.toggleFavorite()
    await c.toggleFavorite()
    first.resolve({ ok: true })
    await a
    expect(api.setFavorite).toHaveBeenCalledTimes(1)
    expect(c.get().title?.mine.favorite).toBe(true)
  })

  it('listor: bockar medan sparningen pågår går inte, och det sparade är det som skickades (I4)', async () => {
    const pending = deferred<{ ok: true }>()
    const api = fakeApi({ saveLists: vi.fn().mockReturnValueOnce(pending.promise) })
    const { c } = await opened(api)
    c.toggleList(2)
    const save = c.saveLists()
    c.toggleList(1)
    pending.resolve({ ok: true })
    await save
    expect(c.get().title?.lists.map((l) => l.included)).toEqual([true, true])
    expect(c.get().listsDirty).toBe(false)
  })

  it('anteckningens utkast: spoilerflaggan följer med när texten ändras, och utkastet står kvar när sparningen faller (I5, I6)', async () => {
    const api = fakeApi({ findNote: vi.fn(async () => ({ text: 'Twist', spoiler: true })), saveNote: vi.fn(async () => ({ ok: false, error: 'paused' })) })
    const { c } = await opened(api)
    await c.openNote()
    c.editNote('Twist!')
    expect(c.get().note.draftSpoiler).toBe(true)
    await c.saveNote()
    expect(api.saveNote).toHaveBeenCalledWith('155', 'movie', 'Twist!', true)
    expect(c.get().note.draftText).toBe('Twist!')
    expect(c.get().error).toBe('paused')
  })

  it('tom anteckning: tar bort den som finns, annars ett tydligt fel (M4)', async () => {
    const api = fakeApi({ findNote: vi.fn(async () => ({ text: 'x', spoiler: false })) })
    const { c } = await opened(api)
    await c.openNote()
    c.editNote('   ')
    await c.saveNote()
    expect(api.removeNote).toHaveBeenCalled()
    const empty = await opened()
    await empty.c.openNote()
    empty.c.editNote('  ')
    await empty.c.saveNote()
    expect(empty.c.get().error).toBe('note-empty')
  })

  it('planens gräns (420) säger vad som tog slut (M5)', async () => {
    const api = fakeApi({ saveLists: vi.fn(async () => ({ ok: false, error: 'limit' })), saveNote: vi.fn(async () => ({ ok: false, error: 'limit' })) })
    const { c } = await opened(api)
    c.toggleList(2)
    await c.saveLists()
    expect(c.get().error).toBe('limit-list')
    await c.openNote()
    c.editNote('x')
    await c.saveNote()
    expect(c.get().error).toBe('limit-note')
  })

  it('tillfälligt fel: fas error med skälet och försök igen (I8)', async () => {
    const api = fakeApi({ loadTitleResult: vi.fn().mockResolvedValueOnce({ ok: false, reason: 'paused' }).mockResolvedValue({ ok: true, state: structuredClone(STATE) }) })
    const { c } = await opened(api)
    expect(c.get()).toMatchObject({ phase: 'error', error: 'paused' })
    await c.open()
    expect(c.get().phase).toBe('ready')
  })

  it('planerad samling glömmer raden Planerade filmer (M1)', async () => {
    const { c, forget } = await opened()
    await c.planCollection()
    expect(forget).toHaveBeenCalledWith(['status:planning:'])
  })
})

import { commentCredit } from './panel-controller'

describe('kommentarens kredit (I2)', () => {
  it('källan och WeTrakr, på användarens språk', () => {
    expect(commentCredit('wetrakr', 'en')).toBe('Review from WeTrakr')
    expect(commentCredit('tvtime', 'en')).toBe('TV Time review from WeTrakr')
    expect(commentCredit('letterboxd', 'sv')).toBe('Letterboxd-recension från WeTrakr')
    expect(commentCredit('wetrakr', 'sv')).toBe('Recension från WeTrakr')
    expect(commentCredit('newsite', 'de')).toBe('Newsite-Rezension von WeTrakr')
  })
})
