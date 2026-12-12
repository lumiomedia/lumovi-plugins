import { describe, expect, it } from 'vitest'
import { tvText } from './tv-strings'
import { hubText } from '../hub-strings'

describe('tv-strings', () => {
  it('ersätter variabler', () => {
    expect(tvText('en', 'minutesLeft', { min: 12 })).toBe('12 min left')
    expect(tvText('sv', 'minutesLeft', { min: 12 })).toBe('12 min kvar')
  })
  it('faller tillbaka på engelska för okänt språk', () => {
    expect(tvText('x-tlh', 'railHome')).toBe('Home')
  })
  it('en kanal är singular, även när talet redan är formaterat (Mi Box 2026-12-12)', () => {
    expect(tvText('en', 'channelsCount', { count: 1 })).toBe('1 channel')
    expect(tvText('en', 'channelsCount', { count: '1' })).toBe('1 channel')
    expect(tvText('en', 'channelsCount', { count: 2 })).toBe('2 channels')
    expect(tvText('sv', 'channelsCount', { count: 1 })).toBe('1 kanal')
    expect(tvText('fr', 'channelsCount', { count: 1 })).toBe('1 chaîne')
    expect(hubText('en', 'channelsCount', { count: '1' })).toBe('1 channel')
    expect(hubText('es', 'channelsCount', { count: 1 })).toBe('1 canal')
    expect(hubText('en', 'channelsCount', { count: '1,921' })).toBe('1,921 channels')
  })
  it('ett konto med en anslutning skriver singular (Mi Box 2026-12-13)', () => {
    expect(tvText('en', 'xtreamMaxConnections', { count: 1 })).toBe('1 connection')
    expect(tvText('en', 'xtreamMaxConnections', { count: 2 })).toBe('2 connections')
    expect(tvText('sv', 'xtreamMaxConnections', { count: 1 })).toBe('1 anslutning')
    expect(hubText('en', 'xtreamMaxConnections', { count: 1 })).toBe('1 connection')
    expect(hubText('de', 'xtreamMaxConnections', { count: 1 })).toBe('1 Verbindung')
  })
})
