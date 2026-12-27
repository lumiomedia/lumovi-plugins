import { describe, expect, it } from 'vitest'
import { cleanChannelName, cleanEventChannel, cleanProgrammeTitle, splitEpisode } from './title-clean'

describe('städning av titlar (handoffens tabell "Data som behöver städas")', () => {
  it('liga : lag - lag blir titel och typ', () => {
    expect(cleanProgrammeTitle('Premier League : Coventry - Chelsea')).toEqual({ title: 'Coventry – Chelsea', kind: 'Premier League' })
  })
  it('studioprogram: bara lagen blir kvar', () => {
    expect(cleanProgrammeTitle('Pl-studion: Coventry - Chelsea')).toEqual({ title: 'Coventry – Chelsea', kind: null })
  })
  it('vanliga titlar lämnas i fred', () => {
    expect(cleanProgrammeTitle('Rapport')).toEqual({ title: 'Rapport', kind: null })
    expect(cleanProgrammeTitle('Agenda: special')).toEqual({ title: 'Agenda: special', kind: null })
    expect(cleanProgrammeTitle('Du är den ende - en film om Lill Lindfors')).toEqual({ title: 'Du är den ende - en film om Lill Lindfors', kind: null })
  })
  it('händelsekanal: lagen med vanlig stavning och klockslaget', () => {
    expect(cleanEventChannel('NEXT | AVESTA BK VS BJÖRBO IF | Sun 27 Dec 14:25 CET (SE) | 8K EXCL')).toEqual({ title: 'Avesta BK – Björbo IF', time: '14:25' })
    expect(cleanEventChannel('SVT 1 Skåne')).toBeNull()
  })
  it('kanalnamn: kvalitet och landsmärke lyfts ur', () => {
    expect(cleanChannelName('V Sport Premium FHD SE')).toEqual({ name: 'V Sport Premium', quality: 'FHD' })
    expect(cleanChannelName('SVT 1 Skåne')).toEqual({ name: 'SVT 1 Skåne', quality: null })
    expect(cleanChannelName('ABN Andhra Jyoti (1080p)').name).toBe('ABN Andhra Jyoti (1080p)')
    expect(cleanChannelName('HD')).toEqual({ name: 'HD', quality: 'HD' })
  })
  it('avsnitt för sig, beskrivning utan datum', () => {
    expect(splitEpisode('S2026 E166 Omgång 17. Från Stockholm (27/12-26).')).toEqual({ episode: 'S2026 E166', description: 'Omgång 17. Från Stockholm' })
    expect(splitEpisode('En film om Lill Lindfors.')).toEqual({ episode: null, description: 'En film om Lill Lindfors.' })
    // Källan lägger ibland sändningens datum och tid först i texten (sett på Mac 2026-12-27).
    expect(splitEpisode('S2026 E55 2026-12-27 21:00 Nyheter från Sverige och världen.')).toEqual({ episode: 'S2026 E55', description: 'Nyheter från Sverige och världen.' })
    expect(splitEpisode('2026-12-27 21:00 Nyheter från Sverige och världen.')).toEqual({ episode: null, description: 'Nyheter från Sverige och världen.' })
  })
})
