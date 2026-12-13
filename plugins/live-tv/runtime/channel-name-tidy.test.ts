import { describe, expect, it } from 'vitest'
import { tidyChannelName } from './channel-name-tidy'

// Namnen är tagna ur en riktig leverantörslista (Mi Box 2026-12-13).
describe('tidyChannelName', () => {
  it('tar bort landsprefix', () => {
    expect(tidyChannelName('SE: MAX EXTRA 5')).toBe('MAX EXTRA 5')
    expect(tidyChannelName('UK: Sky Sports Main Event')).toBe('Sky Sports Main Event')
    expect(tidyChannelName('UK| BBC One')).toBe('BBC One')
    expect(tidyChannelName('|UK| BBC One')).toBe('BBC One')
    expect(tidyChannelName('[SE] SVT1')).toBe('SVT1')
  })

  it('tar bort landskod sist i namnet', () => {
    expect(tidyChannelName('SVT2 SE')).toBe('SVT2')
    expect(tidyChannelName('Kanal 9 SE')).toBe('Kanal 9')
    expect(tidyChannelName('DAZN WorldCup 1 AR')).toBe('DAZN WorldCup 1')
  })

  it('tar bort kvalitetsord, även efter ett streck', () => {
    expect(tidyChannelName('TV4 Hits FHD SE')).toBe('TV4 Hits')
    expect(tidyChannelName('Magenta Sport 12 HD DE')).toBe('Magenta Sport 12')
    expect(tidyChannelName('Sky Sports F1 | FHD')).toBe('Sky Sports F1')
    expect(tidyChannelName('Eurosport 1 UHD')).toBe('Eurosport 1')
    expect(tidyChannelName('Discovery HEVC')).toBe('Discovery')
  })

  it('gör stiliserade bokstäver till vanliga', () => {
    expect(tidyChannelName('SE: MAX EXTRA 5 ᴿᴬᵂ')).toBe('MAX EXTRA 5 RAW')
    expect(tidyChannelName('𝐒𝐊𝐘 𝐂𝐈𝐍𝐄𝐌𝐀')).toBe('SKY CINEMA')
    expect(tidyChannelName('ꜱᴋʏ ɴᴇᴡꜱ')).toBe('SKY NEWS')
    expect(tidyChannelName('ＴＶ４')).toBe('TV4')
  })

  it('rör inte vanliga namn eller ord som bara liknar en kod', () => {
    expect(tidyChannelName('Discovery Channel')).toBe('Discovery Channel')
    expect(tidyChannelName('NHL: Devils @ Bruins')).toBe('NHL: Devils @ Bruins')
    expect(tidyChannelName('H2')).toBe('H2')
    expect(tidyChannelName('SVT 1 Skåne')).toBe('SVT 1 Skåne')
    expect(tidyChannelName('Sky Showtime 1 [Multi-sub]')).toBe('Sky Showtime 1 [Multi-sub]')
  })

  it('lämnar originalet när inget skulle bli kvar', () => {
    expect(tidyChannelName('SE')).toBe('SE')
    expect(tidyChannelName('HD')).toBe('HD')
    expect(tidyChannelName('SE: FHD')).toBe('SE: FHD')
  })

  it('städar mellanrum och kvarlämnade streck', () => {
    expect(tidyChannelName('  TV4   Sport  | FHD |  ')).toBe('TV4 Sport')
    expect(tidyChannelName('TV4 FHD SE B')).toBe('TV4 B')
  })

  it('behåller parentes och hakparentes sist', () => {
    expect(tidyChannelName('V Sport Motor HD SE (backup)')).toBe('V Sport Motor (backup)')
    expect(tidyChannelName('Animal Planet [Multi-sub] SE')).toBe('Animal Planet [Multi-sub]')
  })

  it('rör inte kvalitetsord mitt i ett evenemangsnamn', () => {
    const event = 'ENDED | BOO HC VS FLEMINGSBERGS IK | Sat 12 Dec 12:10 CET (SE) | 8K EXCLUSIVE | SE: SVENSK HOCKEY PPV 60'
    expect(tidyChannelName(event)).toBe(event)
  })

  it('tar inte bort ord som bara ser ut som en landskod sist i namnet', () => {
    expect(tidyChannelName('SANDVIKENS IK VS BOLLNÄS IS')).toBe('SANDVIKENS IK VS BOLLNÄS IS')
    expect(tidyChannelName('JÄRNA SK')).toBe('JÄRNA SK')
    expect(tidyChannelName('Made IN')).toBe('Made IN')
  })
})

describe('avdelarrader i listan (2026-12-13)', () => {
  const ch = (name: string, tvgId: string | null = null) => ({ name, logo: null, group: 'G', url: 'http://x/1', tvgId })
  it('döljer rader med ##### och ▬ som inte är kanaler', async () => {
    const { isPlayableChannel } = await import('./live-tv-model')
    expect(isPlayableChannel(ch('####### PRIME PPV ᴿᴬᵂ #######'))).toBe(false)
    expect(isPlayableChannel(ch('##### MAX EXTRA  #####'))).toBe(false)
    expect(isPlayableChannel(ch('▬ Sweden [SE] ▬'))).toBe(false)
    expect(isPlayableChannel(ch('#1 Hits'))).toBe(true)
    expect(isPlayableChannel(ch('SVT1 SE'))).toBe(true)
    expect(isPlayableChannel(ch('##### MAX EXTRA #####', 'max.se'))).toBe(true)
  })
})

describe('kvalitetsmärket efter städning', () => {
  it('läser källnamnet, inte det städade', async () => {
    const { qualityFromName } = await import('./live-tv-model')
    expect(qualityFromName({ name: 'TV4 Hits', originalName: 'TV4 Hits FHD SE' })).toBe('FHD')
    expect(qualityFromName({ name: 'Kanal 9' })).toBe(null)
    expect(qualityFromName('SVT1 HD SE')).toBe('HD')
  })
})
