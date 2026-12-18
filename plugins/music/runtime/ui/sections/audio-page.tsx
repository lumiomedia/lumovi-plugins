import { MUSIC_ACC_TEXT } from '../accent'
import { RAIL_LABEL_MODES, setRailHidden, setRailLabelMode, useRailHidden, useRailLabelMode } from '../rail-labels'
import { MINI_IDLE_CHOICES, setMiniIdle, useMiniIdle } from '../mini-idle'
import { useMusicText, type MusicStringKey } from '../../music-strings'
import { musicPlayer, usePlayerField, type Transition } from '../../player/engine'
import { TV, cardStyle, station } from '../../../../_shared/tv-kit/tv-ui'
import { tvSize } from '../cover'
import { Section } from '../music-home'
import { FLOW_SOURCES, TV_FLOWS, setFlowSource, setTvFlow, useFlowSource, useTvFlow, type FlowSource, type TvFlow } from '../cover-flow-model'
import { ScrobbleSettings } from '../scrobble-settings'
import { NP_START_MODES, setNpStartMode, useNpStartMode, type NpStartMode } from '../np-start-mode'
import { SectionPage, type SectionProps } from './section-shell'

const NP_START_LABEL: Record<NpStartMode, MusicStringKey> = { cover: 'modeCover', split: 'modeSplit', lyrics: 'modeLyrics', last: 'npStartLast' }
const FLOW_LABEL: Record<FlowSource, MusicStringKey> = { library: 'flowLibrary', recent: 'flowRecent', queue: 'flowQueue' }

const TRANSITIONS: Array<{ key: Transition; label: MusicStringKey }> = [
  { key: 'none', label: 'transNone' }, { key: 'crossfade', label: 'transCrossfade' }, { key: 'smart', label: 'transSmart' }, { key: 'gapless', label: 'transGapless' },
]

/** Ljud: övergången mellan låtar och var spelningar rapporteras. */
export function AudioSection({ platform }: SectionProps) {
  const { mt } = useMusicText()
  const transition = usePlayerField((s) => s.transition)
  const phone = platform === 'phone'
  const flow = useFlowSource()
  const tvFlow = useTvFlow()
  const tv = platform === 'tv'
  const miniIdle = useMiniIdle()
  const railLabels = useRailLabelMode()
  const railHidden = useRailHidden()
  const npStart = useNpStartMode()
  const TV_FLOW_LABEL: Record<TvFlow, MusicStringKey> = { flat: 'flowTvFlat', tilt: 'flowTvTilt', off: 'off' }
  return (
    <SectionPage id="audio" title={mt('navAudio')} platform={platform}>
      <Section title={mt('transition')} sub={mt('audioTransitionSub')} phone={phone} tv={platform === 'tv'}>
        {/* Telefon: blocket går hela vägen ut, som de andra korten (Jerry 2026-12-16). */}
        <div role="radiogroup" data-testid="music-audio-transitions" style={{ ...cardStyle, padding: 6, display: 'flex', flexDirection: phone ? 'column' : 'row', gap: 4, alignSelf: phone ? 'stretch' : 'flex-start', maxWidth: '100%' }}>
          {TRANSITIONS.map((t, i) => (
            <div key={t.key} {...station(() => musicPlayer.setTransition(t.key), undefined, { 'data-testid': `music-audio-transition-${t.key}`, role: 'radio', 'aria-checked': transition === t.key ? 'true' : 'false', ...(i === 0 ? { 'data-init': '' } : {}) })}
              style={{ minHeight: tvSize(platform, 44, 40, 56), boxSizing: 'border-box', padding: platform === 'desktop' ? '0 18px' : '0 20px', borderRadius: 12, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: tvSize(platform, 15, 14, 21), fontWeight: 600,
                background: transition === t.key ? TV.accMix(32) : 'transparent', color: transition === t.key ? MUSIC_ACC_TEXT : TV.text }}>
              {mt(t.label)}
            </div>
          ))}
        </div>
      </Section>
      {platform !== 'phone' ? (
        <Section title={mt('audioFlow')} sub={mt('audioFlowSub')} phone={false} tv={tv}>
          <div role="radiogroup" style={{ ...cardStyle, padding: 6, display: 'flex', gap: 4, alignSelf: 'flex-start', maxWidth: '100%' }}>
            {FLOW_SOURCES.map((key) => (
              <div key={key} {...station(() => setFlowSource(key), undefined, { 'data-testid': `music-audio-flow-${key}`, role: 'radio', 'aria-checked': flow === key ? 'true' : 'false' })}
                style={{ minHeight: tv ? 56 : 40, boxSizing: 'border-box', padding: tv ? '0 20px' : '0 18px', borderRadius: 12, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: tv ? 21 : 14, fontWeight: 600,
                  background: flow === key ? TV.accMix(32) : 'transparent', color: flow === key ? MUSIC_ACC_TEXT : TV.text }}>
                {mt(FLOW_LABEL[key])}
              </div>
            ))}
          </div>
        </Section>
      ) : null}
      {tv ? (
        <Section title={mt('flowTvTitle')} sub={mt('flowTvSub')} phone={false} tv>
          <div role="radiogroup" style={{ ...cardStyle, padding: 6, display: 'flex', gap: 4, alignSelf: 'flex-start', maxWidth: '100%' }}>
            {TV_FLOWS.map((key) => (
              <div key={key} {...station(() => setTvFlow(key), undefined, { 'data-testid': `music-audio-flow-tv-${key}`, role: 'radio', 'aria-checked': tvFlow === key ? 'true' : 'false' })}
                style={{ minHeight: 56, boxSizing: 'border-box', padding: '0 20px', borderRadius: 12, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: 21, fontWeight: 600,
                  background: tvFlow === key ? TV.accMix(32) : 'transparent', color: tvFlow === key ? MUSIC_ACC_TEXT : TV.text }}>
                {mt(TV_FLOW_LABEL[key])}
              </div>
            ))}
          </div>
        </Section>
      ) : null}
      <Section title={mt('npStartTitle')} sub={mt('npStartSub')} phone={phone} tv={tv}>
        <div role="radiogroup" data-testid="music-audio-np-start" style={{ ...cardStyle, padding: 6, display: 'flex', flexDirection: phone ? 'column' : 'row', gap: 4, alignSelf: phone ? 'stretch' : 'flex-start', maxWidth: '100%' }}>
          {NP_START_MODES.filter((m) => !(phone && m === 'split')).map((m) => (
            <div key={m} {...station(() => setNpStartMode(m), undefined, { 'data-testid': `music-audio-np-start-${m}`, role: 'radio', 'aria-checked': npStart === m ? 'true' : 'false' })}
              style={{ minHeight: tvSize(platform, 44, 40, 56), boxSizing: 'border-box', padding: platform === 'desktop' ? '0 18px' : '0 20px', borderRadius: 12, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: tvSize(platform, 15, 14, 21), fontWeight: 600,
                background: npStart === m ? TV.accMix(32) : 'transparent', color: npStart === m ? MUSIC_ACC_TEXT : TV.text }}>
              {mt(NP_START_LABEL[m])}
            </div>
          ))}
        </div>
      </Section>
      <Section title={mt('miniIdleTitle')} sub={mt('miniIdleSub')} phone={phone} tv={tv}>
        <div role="radiogroup" data-testid="music-audio-mini-idle" style={{ ...cardStyle, padding: 6, display: 'flex', flexDirection: phone ? 'column' : 'row', gap: 4, alignSelf: phone ? 'stretch' : 'flex-start', maxWidth: '100%' }}>
          {MINI_IDLE_CHOICES.map((min) => (
            <div key={min} {...station(() => setMiniIdle(min), undefined, { 'data-testid': `music-audio-mini-idle-${min}`, role: 'radio', 'aria-checked': miniIdle === min ? 'true' : 'false' })}
              style={{ minHeight: tvSize(platform, 44, 40, 56), boxSizing: 'border-box', padding: platform === 'desktop' ? '0 18px' : '0 20px', borderRadius: 12, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: tvSize(platform, 15, 14, 21), fontWeight: 600,
                background: miniIdle === min ? TV.accMix(32) : 'transparent', color: miniIdle === min ? MUSIC_ACC_TEXT : TV.text }}>
              {min === 0 ? mt('miniIdleNever') : mt('minutes', { count: min })}
            </div>
          ))}
        </div>
      </Section>
      {phone ? null : (
        <Section title={mt('railLabelsTitle')} sub={mt('railLabelsSub')} phone={phone} tv={tv}>
          <div role="radiogroup" data-testid="music-audio-rail-labels" style={{ ...cardStyle, padding: 6, display: 'flex', gap: 4, alignSelf: 'flex-start', maxWidth: '100%' }}>
            {RAIL_LABEL_MODES.map((mode) => (
              <div key={mode} {...station(() => setRailLabelMode(mode), undefined, { 'data-testid': `music-audio-rail-labels-${mode}`, role: 'radio', 'aria-checked': railLabels === mode ? 'true' : 'false' })}
                style={{ minHeight: tvSize(platform, 44, 40, 56), boxSizing: 'border-box', padding: platform === 'desktop' ? '0 18px' : '0 20px', borderRadius: 12, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: tvSize(platform, 15, 14, 21), fontWeight: 600,
                  background: railLabels === mode ? TV.accMix(32) : 'transparent', color: railLabels === mode ? MUSIC_ACC_TEXT : TV.text }}>
                {mt(mode === 'focus' ? 'railLabelsFocus' : mode === 'always' ? 'railLabelsAlways' : 'railLabelsOff')}
              </div>
            ))}
          </div>
        </Section>
      )}
      {tv ? (
        <Section title={mt('railHiddenTitle')} sub={mt('railHiddenSub')} phone={false} tv>
          <div role="radiogroup" data-testid="music-audio-rail-hidden" style={{ ...cardStyle, padding: 6, display: 'flex', gap: 4, alignSelf: 'flex-start', maxWidth: '100%' }}>
            {([false, true] as const).map((on) => (
              <div key={String(on)} {...station(() => setRailHidden(on), undefined, { 'data-testid': `music-audio-rail-hidden-${on ? 'on' : 'off'}`, role: 'radio', 'aria-checked': railHidden === on ? 'true' : 'false' })}
                style={{ minHeight: 56, boxSizing: 'border-box', padding: '0 20px', borderRadius: 12, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: 21, fontWeight: 600,
                  background: railHidden === on ? TV.accMix(32) : 'transparent', color: railHidden === on ? MUSIC_ACC_TEXT : TV.text }}>
                {mt(on ? 'railHiddenOn' : 'railHiddenOff')}
              </div>
            ))}
          </div>
        </Section>
      ) : null}
      <ScrobbleSettings platform={platform} />
    </SectionPage>
  )
}
