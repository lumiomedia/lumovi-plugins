import type { ReactNode } from 'react'
import { TV, cardStyle, station } from '../../../_shared/tv-kit/tv-ui'
import { useMusicText } from '../music-strings'
import { MUSIC_ACC_TEXT } from './accent'
import { tvSize, type Platform } from './cover'
import { CARD_ROWS, HOME_ROW_LABEL, moveHomeRow, resetHomeLayout, setHomeRowFx, toggleHomeRow, useHomeLayout, type HomeRowId } from './home-rows'
import { PillButton, Section } from './music-home'
import { ROW_FX, type CardFx } from './card-fx'
import { checked, useChoiceMenu } from './v2-parts'
import { useRef } from 'react'
import { SectionPage } from './sections/section-shell'
import { setRailHidden, useRailHidden } from './rail-labels'

/**
 * Startsidans rader: slå av och på, flytta upp och ner, och välj kortens
 * animering rad för rad (rader med omslagskort). Blänket är grunden och
 * inget val: raden väljer Vinyl, Expandera eller Av i stället. Ändringen gäller direkt och
 * sparas per profil.
 */
const NO_LAYER = () => () => {}

export function HomeRowsSettings({ platform, pushLayer = NO_LAYER }: { platform: Platform; pushLayer?: (close: () => void) => () => void }) {
  const { mt } = useMusicText()
  const menu = useChoiceMenu(platform, pushLayer)
  const fxLabel = (key: CardFx) => mt(key === 'glare' ? 'cardFxGlare' : key === 'vinyl' ? 'cardFxVinyl' : key === 'expand' ? 'cardFxExpand' : 'off')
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
    <SectionPage id="home-rows" title={mt('homeRowsTitle')} sub={mt('homeRowsHint')} platform={platform}>
      {/*
        VARJE RAD ÄR ETT EGET BLOCK (Jerry 2026-12-16, först telefonen: "titeln
        på en homerow får inte riktigt plats", sedan skrivbordet: "ha varje home
        row som eget block"). Telefon: titeln överst och knapparna under.
        Skrivbord och TV: titeln till vänster och knapparna till höger i blocket.
      */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: tvSize(platform, 10, 8, 12) }}>
        {layout.order.map((id, i) => {
          const on = !layout.hidden.includes(id)
          const title = <div style={{ flex: phone ? undefined : 1, minWidth: 0, fontSize: tvSize(platform, 16, 14, 23), fontWeight: 600, color: on ? TV.text : TV.dim, overflowWrap: 'anywhere' }}>{mt(HOME_ROW_LABEL[id])}</div>
          const controls = (
            <>
              {CARD_ROWS.includes(id) ? <RowFxTab platform={platform} id={id} value={layout.fx[id] ?? null} label={layout.fx[id] && layout.fx[id] !== 'glare' ? fxLabel(layout.fx[id]!) : mt('cardFxDefault')}
                onPress={(el) => menu.open(mt('cardFxRow'), el, [
                  { key: 'default', label: checked(mt('cardFxDefault'), !layout.fx[id] || layout.fx[id] === 'glare'), run: () => setHomeRowFx(id, null) },
                  ...ROW_FX.map((key) => ({ key, label: checked(fxLabel(key), layout.fx[id] === key), run: () => setHomeRowFx(id, key) })),
                ])} /> : null}
              {phone ? <div style={{ flex: 1 }} /> : null}
              {arrow(id, -1, i === 0)}
              {arrow(id, 1, i === layout.order.length - 1)}
              <div {...station(() => toggleHomeRow(id), undefined, { 'data-testid': `music-homerow-toggle-${id}`, role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': mt(HOME_ROW_LABEL[id]), ...(i === 0 ? { 'data-init': '' } : {}) })}
                style={{ minWidth: tvSize(platform, 56, 52, 84), height: size, boxSizing: 'border-box', padding: '0 12px', borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0,
                  fontSize: tvSize(platform, 13, 12, 19), fontWeight: 600, background: on ? TV.accMix(32) : TV.s08, color: on ? MUSIC_ACC_TEXT : TV.dim }}>
                {mt(on ? 'on' : 'off')}
              </div>
            </>
          )
          return phone ? (
            <div key={id} data-testid={`music-homerow-${id}`} data-homerow-block="" style={{ ...cardStyle, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {title}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{controls}</div>
            </div>
          ) : (
            <div key={id} data-testid={`music-homerow-${id}`} data-homerow-block="" style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: tvSize(platform, 8, 8, 14), minHeight: tvSize(platform, 52, 52, 76), boxSizing: 'border-box', padding: tv ? '8px 18px 8px 22px' : '6px 12px 6px 16px' }}>
              {title}
              {controls}
            </div>
          )
        })}
      </div>
      <div><PillButton platform={platform} testId="music-homerows-reset" onPress={resetHomeLayout}>{mt('filterReset')}</PillButton></div>
      {/* Blänket är grunden för alla kort; en rad väljer själv något annat (Vinyl, Expandera, Av). Det gemensamma valet finns inte längre. */}
      {phone ? <div aria-hidden="true" style={{ height: 8 }} /> : null}
      {menu.node}
      {/* Sidomenyn: alltid framme eller dold tills ◂ vid kanten (TV). Flyttad hit från Ljud (Jerry 2026-12-19). */}
      {tv ? <RailHiddenChoice /> : null}
    </SectionPage>
  )
}

/** Radens animeringsval: en liten flik som öppnar menyn. */
function RowFxTab({ platform, id, value, label, onPress }: { platform: Platform; id: HomeRowId; value: CardFx | null; label: string; onPress(el: HTMLElement | null): void }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const tv = platform === 'tv'
  return (
    <div ref={ref} {...station(() => onPress(ref.current), undefined, { 'data-testid': `music-homerow-fx-${id}` })}
      style={{ minHeight: tvSize(platform, 40, 32, 52), boxSizing: 'border-box', padding: tv ? '0 18px' : '0 12px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap',
        fontSize: tvSize(platform, 13, 12, 19), fontWeight: 600, background: TV.s08, color: value ? MUSIC_ACC_TEXT : TV.dim }}>
      {label}
      <svg width={tv ? 14 : 10} height={tv ? 14 : 10} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </div>
  )
}

function RailHiddenChoice() {
  const { mt } = useMusicText()
  const railHidden = useRailHidden()
  return (
    <Section title={mt('railHiddenTitle')} sub={mt('railHiddenSub')} phone={false} tv>
      <div role="radiogroup" data-testid="music-rail-hidden" style={{ ...cardStyle, padding: 6, display: 'flex', gap: 4, alignSelf: 'flex-start', maxWidth: '100%' }}>
        {([false, true] as const).map((on) => (
          <div key={String(on)} {...station(() => setRailHidden(on), undefined, { 'data-testid': `music-rail-hidden-${on ? 'on' : 'off'}`, role: 'radio', 'aria-checked': railHidden === on ? 'true' : 'false' })}
            style={{ minHeight: 56, boxSizing: 'border-box', padding: '0 20px', borderRadius: 12, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: 21, fontWeight: 600,
              background: railHidden === on ? TV.accMix(32) : 'transparent', color: railHidden === on ? MUSIC_ACC_TEXT : TV.text }}>
            {mt(on ? 'railHiddenOn' : 'railHiddenOff')}
          </div>
        ))}
      </div>
    </Section>
  )
}
