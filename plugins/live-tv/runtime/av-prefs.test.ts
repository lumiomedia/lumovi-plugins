import { describe, expect, it } from 'vitest'
import {
  applyAvPrefToAll,
  clampAudioDelay,
  langMatches,
  pickTrackForLang,
  planAvApply,
  resolveAvPref,
  sanitizeAvPrefs,
  trackLabel,
  withChannelAvPref,
  type AvPrefs,
  type LiveTrack,
} from './av-prefs'

const EMPTY: AvPrefs = { all: {}, channels: {} }

describe('resolveAvPref', () => {
  it('channel fields override the all-channels fields one by one', () => {
    const prefs: AvPrefs = { all: { audioLang: 'en', sub: 'off', delayMs: 100 }, channels: { k: { sub: 'sv' } } }
    expect(resolveAvPref(prefs, 'k')).toEqual({ audioLang: 'en', sub: 'sv', delayMs: 100 })
  })
  it('an unknown channel gets the all-channels choice', () => {
    expect(resolveAvPref({ all: { delayMs: -50 }, channels: {} }, 'x')).toEqual({ delayMs: -50 })
  })
})

describe('withChannelAvPref', () => {
  it('stores a choice for one channel only', () => {
    const next = withChannelAvPref(EMPTY, 'k', { audioLang: 'de' })
    expect(next.channels.k).toEqual({ audioLang: 'de' })
    expect(next.all).toEqual({})
  })
  it('a delay of zero removes the field instead of storing it', () => {
    const next = withChannelAvPref({ all: {}, channels: { k: { delayMs: 200 } } }, 'k', { delayMs: 0 })
    expect(next.channels.k).toBeUndefined()
  })
})

describe('applyAvPrefToAll', () => {
  it('moves the choice to all channels and clears that field from every channel', () => {
    const prefs: AvPrefs = { all: {}, channels: { a: { audioLang: 'fr', delayMs: 50 }, b: { audioLang: 'es' } } }
    const next = applyAvPrefToAll(prefs, { audioLang: 'en' })
    expect(next.all).toEqual({ audioLang: 'en' })
    expect(next.channels).toEqual({ a: { delayMs: 50 } })
  })
})

describe('clampAudioDelay', () => {
  it('rounds to 50 ms steps and stays within ±1000 ms', () => {
    expect(clampAudioDelay(73)).toBe(50)
    expect(clampAudioDelay(-2400)).toBe(-1000)
    expect(clampAudioDelay(Number.NaN)).toBe(0)
  })
})

describe('sanitizeAvPrefs', () => {
  it('drops broken entries from storage', () => {
    expect(sanitizeAvPrefs({ all: { audioLang: 5, delayMs: 30 }, channels: { k: 'x', j: { sub: 'off' } } }))
      .toEqual({ all: { delayMs: 50 }, channels: { j: { sub: 'off' } } })
    expect(sanitizeAvPrefs(null)).toEqual(EMPTY)
  })
})

describe('langMatches', () => {
  it('treats two- and three-letter codes for the same language as one', () => {
    expect(langMatches('swe', 'sv')).toBe(true)
    expect(langMatches('en-US', 'eng')).toBe(true)
    expect(langMatches('de', 'fr')).toBe(false)
    expect(langMatches(null, 'en')).toBe(false)
  })
})

describe('pickTrackForLang', () => {
  const tracks: LiveTrack[] = [
    { id: 1, lang: 'eng', title: null, channels: 2, codec: 'aac', selected: true },
    { id: 2, lang: 'swe', title: null, channels: 6, codec: 'ac3', selected: false },
  ]
  it('finds the track in the wanted language', () => {
    expect(pickTrackForLang(tracks, 'sv')).toBe(2)
  })
  it('returns null when no track has that language', () => {
    expect(pickTrackForLang(tracks, 'fi')).toBeNull()
  })
})

describe('trackLabel', () => {
  it('names the language and adds surround and the stream title', () => {
    expect(trackLabel({ id: 2, lang: 'swe', title: 'Kommentar', channels: 6, codec: 'ac3', selected: false }, 'en', 'Track 1'))
      .toBe('Swedish · 5.1 · Kommentar')
  })
  it('falls back to a numbered track when the stream has no language', () => {
    expect(trackLabel({ id: 7, lang: null, title: null, channels: 2, codec: null, selected: false }, 'en', 'Track 2')).toBe('Track 2')
  })
})

describe('planAvApply', () => {
  const audio: LiveTrack[] = [
    { id: 1, lang: 'eng', title: null, channels: 2, codec: null, selected: true },
    { id: 2, lang: 'swe', title: null, channels: 2, codec: null, selected: false },
  ]
  const subs: LiveTrack[] = [{ id: 5, lang: 'swe', title: null, channels: null, codec: null, selected: false }]
  it('switches to the saved audio language and subtitle language', () => {
    expect(planAvApply({ audio, subs, selectedAudio: 1, selectedSub: null }, { audioLang: 'sv', sub: 'sv' })).toEqual({ audio: 2, sub: 5 })
  })
  it('turns subtitles off when the choice is off and one is showing', () => {
    expect(planAvApply({ audio, subs, selectedAudio: 1, selectedSub: 5 }, { sub: 'off' })).toEqual({ sub: null })
  })
  it('does nothing when the stream already matches or the language is missing', () => {
    expect(planAvApply({ audio, subs, selectedAudio: 2, selectedSub: null }, { audioLang: 'sv', sub: 'off' })).toEqual({})
    expect(planAvApply({ audio, subs, selectedAudio: 1, selectedSub: null }, { audioLang: 'fi', sub: 'de' })).toEqual({})
  })
})
