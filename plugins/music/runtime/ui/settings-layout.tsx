import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { TV, station } from '../../../_shared/tv-kit/tv-ui'
import { useMusicText, type MusicStringKey } from '../music-strings'
import { tvSize, type Platform } from './cover'
import { setMusicSection, type MusicSection } from './music-nav'
import { usePlayerField } from '../player/engine'

/**
 * INSTÄLLNINGAR (Jerry 2026-12-15): kugghjulet i menyn leder hit. En egen
 * sidomeny står mellan huvudmenyn och innehållet med allt som går att ställa
 * in — Källor, Ljud, Startsidan — och den valda sidan ritas till höger.
 * Telefonen har ingen plats för en kolumn till: där är det en flikrad överst.
 */
export const SETTINGS_SECTIONS = ['sources', 'audio', 'layout'] as const
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]
export const isSettingsSection = (s: MusicSection): s is SettingsSection => (SETTINGS_SECTIONS as readonly string[]).includes(s)

const LABEL: Record<SettingsSection, MusicStringKey> = { sources: 'navSources', audio: 'navAudio', layout: 'navLayout' }

export function SettingsLayout({ platform, active, children }: { platform: Platform; active: SettingsSection; children: ReactNode }) {
  const { mt } = useMusicText()
  const phone = platform === 'phone'
  const tv = platform === 'tv'
  const playing = usePlayerField((p) => p.queue.current !== null)
  // Varje inställningssida börjar högst upp, inte där förra sidan var scrollad (Jerry 2026-12-18: "så man inte hamnar i mitten").
  const rootRef = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => { const sc = rootRef.current?.closest<HTMLElement>('[data-scroll]'); if (sc) sc.scrollTop = 0 }, [active])
  const item = (key: SettingsSection, i: number) => {
    const on = key === active
    return (
      <div key={key} {...station(() => setMusicSection(key), undefined, { 'data-testid': `music-settings-tab-${key}`, role: 'tab', 'aria-selected': on ? 'true' : 'false', ...(on ? { 'data-current': '' } : {}), ...(i === 0 && tv ? { 'data-init': '' } : {}) })}
        style={phone
          ? { minHeight: 40, padding: '0 16px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', cursor: 'pointer', whiteSpace: 'nowrap', fontSize: 14, fontWeight: 600, background: on ? TV.s14 : TV.s06, color: on ? TV.text : TV.muted }
          : { minHeight: tvSize(platform, 40, 40, 60), boxSizing: 'border-box', padding: tv ? '0 18px' : '0 12px', borderRadius: tv ? 14 : 10, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: tvSize(platform, 14, 14, 21), fontWeight: 600, background: on ? TV.s14 : 'transparent', color: on ? TV.text : 'rgba(243,244,248,0.62)' }}>
        {mt(LABEL[key])}
      </div>
    )
  }
  if (phone) {
    return (
      <div ref={rootRef} data-testid="music-settings" style={{ display: 'flex', flexDirection: 'column', flex: '1 0 auto', minWidth: 0 }}>
        <div role="tablist" style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '12px 16px 4px', scrollbarWidth: 'none' }}>{SETTINGS_SECTIONS.map(item)}</div>
        {children}
      </div>
    )
  }
  // TV: spelarens reserv längst ner (rummet + raden, 2 × 112) gör sidan längre än skärmen; kolumnen täcker den också,
  // så den inte tar slut ovanför spelaren när sidan scrollats ner (Jerry 2026-12-18). Den negativa marginalen håller sidan lika lång.
  const reserve = tv && playing ? 224 : 0
  return (
    <div ref={rootRef} data-testid="music-settings" style={{ display: 'flex', alignItems: 'stretch', flex: '1 0 auto', minWidth: 0 }}>
      <aside data-testid="music-settings-menu" style={{ width: tv ? 300 : 208, flexShrink: 0, boxSizing: 'border-box', borderRight: `1px solid ${TV.line}`, background: 'rgba(255,255,255,0.025)', minHeight: tv ? 1080 + reserve : undefined, marginBottom: tv && reserve ? -reserve : undefined }}>
        <div role="tablist" aria-label={mt('navSettings')} style={{ position: 'sticky', top: 0, display: 'flex', flexDirection: 'column', gap: 2, padding: tv ? '38px 16px 24px' : '32px 10px 24px' }}>
          <div style={{ fontSize: tvSize(platform, 20, 20, 34), fontWeight: 600, lineHeight: 1.3, padding: tv ? '0 18px 14px' : '0 12px 12px' }}>{mt('navSettings')}</div>
          {SETTINGS_SECTIONS.map(item)}
        </div>
      </aside>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>{children}</div>
    </div>
  )
}
