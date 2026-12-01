import { describe, expect, it } from 'vitest'
import { pick, S } from './strings'

const LANGS = ['en', 'sv', 'de', 'fr', 'es'] as const
const holders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',')
const REQUIRED = [
  'pluginName', 'description', 'connect', 'cancel', 'disconnect', 'enterCodeAt', 'codeExpiresIn', 'connectedAs',
  'reconnectNeeded', 'syncNow', 'syncing', 'lastSync', 'never', 'prefScrobble', 'prefWatched', 'prefWatchlist',
  'importTitle', 'importBody', 'importOpen', 'importDismiss', 'dataFromWetrakr', 'errorOffline', 'errorPaused',
  'errorDenied', 'errorExpired', 'errorTooManyCodes',
] as const

describe('strings', () => {
  it('har alla nycklar som pluginet använder', () => {
    for (const key of REQUIRED) expect(S, key).toHaveProperty(key)
  })

  it('varje text finns på alla fem språken med samma platshållare', () => {
    for (const [key, text] of Object.entries(S)) {
      for (const l of LANGS) {
        expect(text[l], `${key}.${l}`).toBeTruthy()
        expect(holders(text[l]), `${key}.${l}`).toBe(holders(text.en))
      }
    }
  })

  it('ingen text antyder samarbete med eller godkännande av WeTrakr', () => {
    for (const text of Object.values(S)) {
      for (const l of LANGS) expect(text[l]).not.toMatch(/official|officiell|offiziell|officiel|oficial|partner|endorse/i)
    }
  })

  it('pick faller tillbaka på engelska', () => {
    expect(pick(S.cancel, 'sv')).toBe(S.cancel.sv)
    expect(pick(S.cancel, 'x')).toBe(S.cancel.en)
    expect(pick(S.cancel, undefined)).toBe(S.cancel.en)
  })
})
