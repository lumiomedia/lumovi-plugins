import { useMusicText, type MusicStringKey } from '../../music-strings'
import { musicPlayer, usePlayerField, type Transition } from '../../player/engine'
import { TV, cardStyle, station } from '../../../../_shared/tv-kit/tv-ui'
import { tvSize } from '../cover'
import { Section } from '../music-home'
import { ScrobbleSettings } from '../scrobble-settings'
import { SectionPage, type SectionProps } from './section-shell'

const TRANSITIONS: Array<{ key: Transition; label: MusicStringKey }> = [
  { key: 'none', label: 'transNone' }, { key: 'crossfade', label: 'transCrossfade' }, { key: 'smart', label: 'transSmart' }, { key: 'gapless', label: 'transGapless' },
]

/** Ljud: övergången mellan låtar och var spelningar rapporteras. */
export function AudioSection({ platform }: SectionProps) {
  const { mt } = useMusicText()
  const transition = usePlayerField((s) => s.transition)
  const phone = platform === 'phone'
  return (
    <SectionPage id="audio" title={mt('navAudio')} platform={platform}>
      <Section title={mt('transition')} sub={mt('audioTransitionSub')} phone={phone} tv={platform === 'tv'}>
        <div role="radiogroup" style={{ ...cardStyle, padding: 6, display: 'flex', flexDirection: phone ? 'column' : 'row', gap: 4, alignSelf: 'flex-start', maxWidth: '100%' }}>
          {TRANSITIONS.map((t, i) => (
            <div key={t.key} {...station(() => musicPlayer.setTransition(t.key), undefined, { 'data-testid': `music-audio-transition-${t.key}`, role: 'radio', 'aria-checked': transition === t.key ? 'true' : 'false', ...(i === 0 ? { 'data-init': '' } : {}) })}
              style={{ minHeight: tvSize(platform, 44, 44, 56), boxSizing: 'border-box', padding: '0 20px', borderRadius: 12, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: tvSize(platform, 15, 16, 21), fontWeight: 600,
                background: transition === t.key ? TV.accMix(32) : 'transparent', color: transition === t.key ? TV.accText : TV.text }}>
              {mt(t.label)}
            </div>
          ))}
        </div>
      </Section>
      <ScrobbleSettings platform={platform} />
    </SectionPage>
  )
}
