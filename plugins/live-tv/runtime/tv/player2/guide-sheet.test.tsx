import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { channelKey } from '../../live-tv-data'
import type { LiveTvPlayerTvProps } from '../tv-player-types'
import { guideChannels, guideRows } from './guide-sheet'
import { P2 } from './tokens'

afterEach(cleanup)

const now = Date.UTC(2026, 11, 27, 15, 0, 0)
const MIN = 60_000
const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const channels = [ch('SVT 1'), ch('SVT2'), ch('V Sport Premium FHD SE')]
const day = [
  { title: 'Morgon', start: now - 300 * MIN, stop: now - 60 * MIN },
  { title: 'Premier League : Coventry - Chelsea', description: 'S2026 E166 Omgång 17. Från Coventry (27/12-26).', start: now - 60 * MIN, stop: now + 39 * MIN },
  { title: 'Premier League Studio', description: 'Eftersnack.', start: now + 39 * MIN, stop: now + 99 * MIN },
  { title: 'Nyheter', start: now + 99 * MIN, stop: now + 129 * MIN },
  { title: 'Film', start: now + 129 * MIN, stop: now + 249 * MIN },
  { title: 'Sent', start: now + 249 * MIN, stop: now + 309 * MIN },
  { title: 'Natt', start: now + 309 * MIN, stop: now + 369 * MIN },
]
function tv(over: Partial<LiveTvPlayerTvProps> = {}): LiveTvPlayerTvProps {
  return { channelNumber: 2, quality: null, favourite: false, bannerHideMs: 0, neighbours: channels, pinnedKeys: [], nowFor: () => ({ now: null, next: null, later: null }), nowMs: now, locale: 'en-GB', gateOpen: false, phone: false, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(), ...over }
}
const rows = guideRows(day, now)
describe('tablåns rader', () => {
  it('guideRows: pågående först, det som redan sänts är borta', () => {
    expect(rows.map((p) => p.title)).toEqual(['Premier League : Coventry - Chelsea', 'Premier League Studio', 'Nyheter', 'Film', 'Sent', 'Natt'])
  })
  it('samma program två gånger i tablån (två EPG-källor) visas en gång', () => {
    // Sett på Mac 2026-12-27: Rapport 21:00 och nästa program stod dubbelt.
    const doubled = [day[1], { ...day[1] }, day[2], { ...day[2], description: 'Annan text från andra källan.' }, day[3]]
    expect(guideRows(doubled, now).map((p) => p.title)).toEqual(['Premier League : Coventry - Chelsea', 'Premier League Studio', 'Nyheter'])
  })
  it('guideChannels: kanalen som spelas först, högst åtta', () => {
    const many = Array.from({ length: 30 }, (_, i) => ch(`K${i}`))
    const list = guideChannels(many[10], tv({ neighbours: many }))
    expect(list[0]).toBe(many[10])
    expect(list).toHaveLength(8)
    expect(new Set(list.map(channelKey)).size).toBe(8)
  })
})
