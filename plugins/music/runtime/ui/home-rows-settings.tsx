import type { ReactNode } from 'react'
import { TV, cardStyle, station } from '../../../_shared/tv-kit/tv-ui'
import { useMusicText } from '../music-strings'
import { MUSIC_ACC_TEXT } from './accent'
import { tvSize, type Platform } from './cover'
import { HOME_ROW_LABEL, moveHomeRow, resetHomeLayout, toggleHomeRow, useHomeLayout, type HomeRowId } from './home-rows'
import { PillButton } from './music-home'
import { SectionPage } from './sections/section-shell'

/**
 * Startsidans rader: slå av och på, och flytta upp och ner. Ändringen gäller
 * direkt och sparas per profil.
 */
export function HomeRowsSettings({ platform }: { platform: Platform }) {
  const { mt } = useMusicText()
  const layout = useHomeLayout()
  const tv = platform === 'tv'
  const phone = platform === 'phone'
  const size = tvSize(platform, 40, 32, 52)
  const arrow = (id: HomeRowId, delta: -1 | 1, disabled: boolean): ReactNode => (
    <div {...(disabled ? { 'aria-disabled': 'true' } : station(() => moveHomeRow(id, delta), undefined, {}))} data-testid={`music-homerow-${delta < 0 ? 'up' : 'down'}-${id}`} aria-label={mt(delta < 0 ? 'moveUp' : 'moveDown')} title={mt(delta < 0 ? 'moveUp' : 'moveDown')}
      style={{ width: size, height: size, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: disabled ? 'default' : 'pointer', background: TV.s08, color: TV.text, opacity: disabled ? 0.3 : 1 }}>
      <svg width={tv ? 20 : 14} height={tv ? 20 : 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: delta > 0 ? 'rotate(180deg)' : undefined }}><path d="M6 15l6-6 6 6" /></svg>
    </div>
  )
  return (
    <SectionPage id="home-rows" title={mt('homeRowsTitle')} sub={mt('homeRowsHint')} platform={platform} underBack>
      <div style={{ ...cardStyle, padding: tvSize(platform, 6, 6, 10), display: 'flex', flexDirection: 'column', gap: 2, maxWidth: tv ? 1000 : 640 }}>
        {layout.order.map((id, i) => {
          const on = !layout.hidden.includes(id)
          return (
            <div key={id} data-testid={`music-homerow-${id}`} style={{ display: 'flex', alignItems: 'center', gap: tvSize(platform, 8, 8, 14), minHeight: tvSize(platform, 52, 44, 68), padding: tv ? '6px 14px' : phone ? '4px 8px' : '4px 10px', borderRadius: 8 }}>
              <div style={{ flex: 1, minWidth: 0, fontSize: tvSize(platform, 15, 14, 23), fontWeight: 600, color: on ? TV.text : TV.dim, overflowWrap: 'anywhere' }}>{mt(HOME_ROW_LABEL[id])}</div>
              {arrow(id, -1, i === 0)}
              {arrow(id, 1, i === layout.order.length - 1)}
              <div {...station(() => toggleHomeRow(id), undefined, { 'data-testid': `music-homerow-toggle-${id}`, role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': mt(HOME_ROW_LABEL[id]), ...(i === 0 ? { 'data-init': '' } : {}) })}
                style={{ minWidth: tvSize(platform, 56, 52, 84), height: size, boxSizing: 'border-box', padding: '0 12px', borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0,
                  fontSize: tvSize(platform, 13, 12, 19), fontWeight: 600, background: on ? TV.accMix(32) : TV.s08, color: on ? MUSIC_ACC_TEXT : TV.dim }}>
                {mt(on ? 'on' : 'off')}
              </div>
            </div>
          )
        })}
      </div>
      <div><PillButton platform={platform} testId="music-homerows-reset" onPress={resetHomeLayout}>{mt('filterReset')}</PillButton></div>
      {phone ? <div aria-hidden="true" style={{ height: 8 }} /> : null}
    </SectionPage>
  )
}
