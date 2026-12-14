import { describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ChipButton, formatLabel, sizeLabel } from '../v2-parts'
import type { Track } from '../../model'

const t = (extra: Partial<Track>): Track => ({ id: '1', sourceId: 's', title: 'x', artist: 'a', album: 'b', ...extra })

describe('format badge', () => {
  it('lossless shows bit depth and sample rate', () => {
    expect(formatLabel(t({ suffix: 'flac', bitDepth: 16, sampleRate: 44100 }), 'sv')).toBe('FLAC 16/44,1')
    expect(formatLabel(t({ suffix: 'flac', bitDepth: 24, sampleRate: 96000 }), 'en')).toBe('FLAC 24/96')
  })
  it('lossy shows the bitrate; nothing known gives nothing', () => {
    expect(formatLabel(t({ suffix: 'mp3', bitRate: 320 }), 'en')).toBe('MP3 320')
    expect(formatLabel(t({ suffix: 'flac' }), 'en')).toBe('FLAC')
    expect(formatLabel(t({}), 'en')).toBe('')
  })
})

describe('size label', () => {
  it('megabytes under a gigabyte, then gigabytes', () => {
    expect(sizeLabel(312_000_000, 'sv')).toBe('312 MB')
    expect(sizeLabel(1_450_000_000, 'sv')).toBe('1,5 GB')
    expect(sizeLabel(0, 'sv')).toBe('')
  })
})

describe('chip button on the phone', () => {
  it('shares the row and shortens a long label instead of wrapping the row', () => {
    render(<ChipButton platform="phone" testId="chip" label="Minuterie de sommeil" onPress={() => {}} />)
    const chip = screen.getByTestId('chip')
    expect(chip.style.flex).toBe('1 1 0px')
    expect(chip.style.minWidth).toMatch(/^0(px)?$/)
    const label = screen.getByText('Minuterie de sommeil')
    expect(label.style.textOverflow).toBe('ellipsis')
    expect(label.style.whiteSpace).toBe('nowrap')
    cleanup()
  })
})
