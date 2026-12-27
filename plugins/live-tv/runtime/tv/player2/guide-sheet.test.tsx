import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { channelKey } from '../../live-tv-data'
import type { LiveTvPlayerTvProps } from '../tv-player-types'
import { GuideSheet, guideChannels, guideRows } from './guide-sheet'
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
const draw = (over: Partial<Parameters<typeof GuideSheet>[0]> = {}) =>
  render(<GuideSheet channels={channels} guideChannel={2} row={0} playingKey={channelKey(channels[2])} rows={rows} loading={false} reminded={() => false} nowMs={now} locale="en-GB" timeZone="UTC" {...over} />)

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

describe('GuideSheet', () => {
  it('pågående program är mörkblått med tid kvar och förlopp när fokus står på en annan rad', () => {
    draw({ row: 1 })
    const r = screen.getAllByTestId('p2-guide-row')
    expect(r[0].style.background).toBe(P2.selected)
    expect(r[1].style.background).toBe(P2.focus)
    expect(r[0]).toHaveTextContent('Coventry – Chelsea')
    expect(r[0]).toHaveTextContent('Premier League')
    expect(r[0]).toHaveTextContent('S2026 E166')
    expect(r[0]).toHaveTextContent('39 min left')
    expect(r[0].querySelector('[data-p2-progress]')).not.toBeNull()
    expect(r[0]).toHaveTextContent('14:00')
    expect(r[0]).toHaveTextContent('15:39')
  })
  it('kommande program visar längd, och Reminder set när påminnelse är satt', () => {
    draw({ row: 1, reminded: (p) => p.title === 'Premier League Studio' })
    const r = screen.getAllByTestId('p2-guide-row')
    expect(r[1]).toHaveTextContent('60 min')
    expect(r[1]).toHaveTextContent('Reminder set')
    expect(r[2]).not.toHaveTextContent('Reminder set')
  })
  it('en annan kanals pågående program får Watch channel; den spelande kanalens får det inte', () => {
    draw({ guideChannel: 0 })
    expect(screen.getAllByTestId('p2-guide-row')[0]).toHaveTextContent('Watch channel')
    cleanup()
    draw({ guideChannel: 2 })
    expect(screen.getAllByTestId('p2-guide-row')[0]).not.toHaveTextContent('Watch channel')
  })
  it('listan rullar när fokus går förbi rad fyra', () => {
    draw({ row: 3 })
    expect(screen.getByTestId('p2-guide-list').style.transform).toBe('translateY(0px)')
    cleanup()
    draw({ row: 4 })
    expect(screen.getByTestId('p2-guide-list').style.transform).toBe('translateY(-124px)')
  })
  it('kanalraden: vald kanal vit när raden −1 har fokus, annars markerad', () => {
    draw({ row: -1 })
    expect(document.querySelector<HTMLElement>('[data-p2-guide-channel="2"]')!.style.background).toBe(P2.focus)
    cleanup()
    draw({ row: 0 })
    expect(document.querySelector<HTMLElement>('[data-p2-guide-channel="2"]')!.style.background).toBe(P2.selected)
    expect(document.querySelector('[data-p2-guide-channel="2"]')).toHaveTextContent('V Sport Premium')
  })
  it('kanal utan tablå säger det; medan den hämtas står det inget fel', () => {
    draw({ rows: [] })
    expect(screen.getByTestId('p2-guide')).toHaveTextContent('No programme information for this channel')
    cleanup()
    draw({ rows: [], loading: true })
    expect(screen.getByTestId('p2-guide')).not.toHaveTextContent('No programme information')
  })
  it('beskrivningen står på en rad utan datum', () => {
    draw()
    const desc = screen.getAllByTestId('p2-guide-row')[0].querySelector<HTMLElement>('[data-p2-desc]')!
    expect(desc).toHaveTextContent('Omgång 17. Från Coventry')
    expect(desc.style.whiteSpace).toBe('nowrap')
  })
})
