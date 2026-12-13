import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetForTests } from '@/lib/plugin-sdk'
import { __resetLogoQueueForTests } from './live-tv-logo-image'
import { ChannelBadge, PinGate } from './live-tv-ui'

// happy-dom har en riktig IntersectionObserver som aldrig rapporterar
// intersection i test — utan den odefinierad hänger badgets logotyp i
// laddkön för evigt och `src`-attributet sätts aldrig.
vi.stubGlobal('IntersectionObserver', undefined)

// Laddkön är modulglobal (se live-tv-logo-image.tsx) — utan nollställning tar
// återanvända URL:er cache-genvägen i stället för att gå genom kön.
beforeEach(() => {
  __resetLogoQueueForTests()
})

afterEach(cleanup)

describe('ChannelBadge', () => {
  it('kanalkortet skickar med reserven', () => {
    const { container } = render(
      <ChannelBadge channel={{ name: 'K', logo: 'http://p/a.png', logoFallback: 'http://p/b.png' }} />,
    )
    const img = container.querySelector('img') as HTMLImageElement
    fireEvent.load(img) // släpp förbi laddkön
    fireEvent.error(img)
    expect(img.getAttribute('src')).toContain(encodeURIComponent('http://p/b.png'))
  })

  it('kanal utan leverantörslogotyp går direkt på reserven', () => {
    const { container } = render(
      <ChannelBadge channel={{ name: 'K', logo: null, logoFallback: 'http://p/b.png' }} />,
    )
    const img = container.querySelector('img') as HTMLImageElement
    expect(img.getAttribute('src')).toContain(encodeURIComponent('http://p/b.png'))
  })

  it('kanal utan både och visar initialerna', () => {
    const { container, getByText } = render(
      <ChannelBadge channel={{ name: 'Kanal Ett', logo: null, logoFallback: null }} />,
    )
    expect(container.querySelector('img')).toBeNull()
    expect(getByText('KE')).toBeInTheDocument()
  })
})

describe('PinGate: spärr efter fem fel (2026-12-13)', () => {
  it('efter fem fel frågas inte appen, grinden säger hur länge', async () => {
    __resetForTests()
    const onVerify = vi.fn(async () => false)
    render(<PinGate open title="Enter PIN" wrongText="Wrong PIN" unlockLabel="Unlock" cancelLabel="Cancel" lockedOutText="Too many tries. Wait {min} min." onVerify={onVerify} onClose={() => {}} onUnlocked={() => {}} />)
    const input = screen.getByLabelText('Enter PIN').querySelector('input')!
    for (let i = 0; i < 5; i++) {
      fireEvent.change(input, { target: { value: '1111' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      await waitFor(() => expect(onVerify).toHaveBeenCalledTimes(i + 1))
    }
    await waitFor(() => expect(screen.getByText('Too many tries. Wait 5 min.')).toBeInTheDocument())
    fireEvent.change(input, { target: { value: '1234' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await new Promise((r) => setTimeout(r, 10))
    expect(onVerify).toHaveBeenCalledTimes(5)
  })
})
