import { useEffect, useState } from 'react'
import { Icons, TV, station } from '../../../_shared/tv-kit/tv-ui'
import type { Track } from '../model'
import { PlaylistAddIcon, QueuedIcon, useTrackMenu } from './track-actions'
import { useMusicText } from '../music-strings'
import { musicPlayer, usePlayerField } from '../player/engine'
import { Cover, type Platform, tvSize } from './cover'
import { PHONE_BOTTOM_INSET } from './mini-player'
import { useChoiceMenu } from './v2-parts'
import { setMusicSection } from './music-nav'

/**
 * Kön (skärm 12). Välj en rad → Spela nu / Upp / Ned / Ta bort. Glaspanel till
 * höger på TV/skrivbord, ark underifrån med "Klar" på telefon.
 *
 * Jerry 2026-12-16: det gick inte att starta en låt ur kön. "Spela nu" (och
 * play-knappen på raden, dubbelklick på skrivbordet) lyfter låten ur kön och
 * spelar den; resten står kvar i sin ordning. En vald rad är en grå platta,
 * inte en egen ram: ramen dubblades av appens fokusram vid hover och kapades
 * av listans kant.
 */
export function QueuePanel({ platform, onClose, docked = false, page = false, pushLayer }: { platform: Platform; onClose(): void; pushLayer: (close: () => void) => () => void; /** Kösidan: listan står i sidan (ingen panel), med bara det man själv köat. */ page?: boolean; /** Skrivbord: en kolumn i Spelas nu (flikarna står ovanför), inte en panel över. */ docked?: boolean }) {
  const { mt } = useMusicText()
  // Bara kön: listan ska inte ritas om vid varje tidsuppdatering (Mi Box).
  const queue = usePlayerField((s) => s.queue)
  const [sel, setSel] = useState<number | null>(null)
  // Lägg i spellista från kön (Jerry 2026-12-17: "överallt där en låt finns").
  const trackMenu = useTrackMenu(platform, pushLayer)
  const phone = platform === 'phone'
  const tv = platform === 'tv'
  // Skrivbordets dockade kolumn har flikarna ovanför sig och därför ingen egen rubrik eller Klar-knapp; TV:ns kolumn har dem.
  const deskDock = docked && !tv
  // Valet följer med en flyttad rad och släpps när raden försvinner.
  /*
    TVÅ LISTOR (Jerry 2026-12-19). Kösidan (`page`) visar bara det man själv
    köat. I Spelas nu visar listan det som spelas: låten som går och resten av
    albumet eller spellistan, med det köade först. `at` är platsen i upNext,
    som åtgärderna räknar med.
  */
  const own = queue.upNext.flatMap((t, at) => (!page || t.queued ? [{ t, at }] : []))
  const current = page ? null : queue.current
  useEffect(() => { if (sel !== null && sel >= own.length) setSel(null) }, [sel, own.length])
  // TV i Spelas nu: kön öppnas med första låten markerad (Jerry 2026-12-18).
  useEffect(() => {
    if (!tv || !docked) return
    const id = setTimeout(() => document.querySelector<HTMLElement>('[data-testid="music-queue-row-0"]')?.focus({ preventScroll: true }), 0)
    return () => clearTimeout(id)
  }, [tv, docked])

  const playAt = (i: number) => { const e = own[i]; if (e) musicPlayer.dispatch({ type: 'jumpTo', index: e.at }); setSel(null) }
  const moveAt = (i: number, delta: -1 | 1) => { const e = own[i]; if (e && own[i + delta]) musicPlayer.dispatch({ type: 'move', index: e.at, delta }) }
  const removeAt = (i: number) => { const e = own[i]; if (e) musicPlayer.dispatch({ type: 'remove', index: e.at }) }
  // TV och dator: OK/klick spelar låten direkt; resten ligger i hållmenyn (högerklick på datorn) i stället för fem knappar under raden (Jerry 2026-12-18). Telefonen behåller knapparna.
  const holdMenu = useChoiceMenu(platform, pushLayer)
  const rowMenu = (t: Track, i: number, el: HTMLElement) => holdMenu.open(t.title, el, [
    { key: 'play', label: mt('playNow'), run: () => playAt(i) },
    { key: 'playlist', label: mt('addToPlaylist'), run: () => trackMenu.openPicker([t], t.title, el) },
    { key: 'up', label: mt('moveUp'), run: () => moveAt(i, -1) },
    { key: 'down', label: mt('moveDown'), run: () => moveAt(i, 1) },
    { key: 'remove', label: mt('removeFromQueue'), run: () => removeAt(i) },
  ])
  const row = (t: Track, key: string, testId: string, selected: boolean, onPress?: () => void, playing = false, playIndex = -1, onHold?: (el: HTMLElement) => void) => (
    <div key={key} {...(onPress ? station(onPress, onHold, { 'data-testid': testId }) : { 'data-testid': testId, ...(playing ? { 'data-playing': '1' } : {}) })}
      {...(selected ? { 'data-selected': '' } : {})}
      onDoubleClick={playIndex >= 0 && !tv ? () => playAt(playIndex) : undefined}
      style={{ display: 'flex', alignItems: 'center', gap: tv ? 16 : 12, padding: tv ? 10 : phone ? 8 : '4px 8px', minHeight: tv || phone ? undefined : 52, boxSizing: tv || phone ? undefined : 'border-box', borderRadius: tv || phone ? 12 : 10, background: selected ? TV.s10 : 'transparent', cursor: onPress ? 'pointer' : 'default' }}>
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={tv ? 64 : phone ? 52 : 40} radius={8} />
        {playing ? <PlayingBars size={tv ? 64 : phone ? 52 : 40} /> : null}
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: tvSize(platform, 15, 14, 23), fontWeight: 600, overflowWrap: 'anywhere', color: playing ? TV.acc : undefined }}>{t.title}</div>
        <div style={{ fontSize: tvSize(platform, 13, 12, 19), color: TV.dim, overflowWrap: 'anywhere' }}>{[t.artist, t.album].filter(Boolean).join(' — ')}</div>
      </div>
      {/* Skrivbord och telefon: play på raden. TV har "Spela nu" bland radens val (färre stationer per rad). */}
      {playIndex >= 0 && !tv ? (
        <div data-testid={`music-queue-play-${playIndex}`} role="button" aria-label={`${mt('playNow')}: ${t.title}`} title={mt('playNow')}
          onClick={(e) => { e.stopPropagation(); playAt(playIndex) }}
          style={{ width: phone ? 40 : 32, height: phone ? 40 : 32, borderRadius: 999, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', background: TV.s10, color: TV.text }}>
          <Icons.Play size={phone ? 16 : 13} />
        </div>
      ) : null}
      {!tv ? (
        <div data-testid={`${testId}-playlist`} role="button" aria-label={mt('addToPlaylist')} title={mt('addToPlaylist')}
          onClick={(e) => { e.stopPropagation(); trackMenu.openPicker([t], t.title, e.currentTarget) }}
          style={{ width: phone ? 40 : 32, height: phone ? 40 : 32, borderRadius: 999, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'rgba(255,255,255,0.6)' }}>
          <PlaylistAddIcon size={phone ? 20 : 17} />
        </div>
      ) : null}
    </div>
  )
  const act = (text: string, testId: string, run: () => void, plain = false) => (
    // TV i Spelas nu: ▾ från Rensa/Klar går till spelaren, inte ner i listan (Jerry 2026-12-18: "svårt att nå playern").
    <div {...station(run, undefined, { 'data-testid': testId, ...(tv && docked ? { 'data-f-down': '[data-testid="music-np-toggle"]', 'data-f-left': '[data-testid^="music-queue-row-"]' } : {}) })} style={plain
      ? { minHeight: 36, boxSizing: 'border-box', padding: '6px 12px', borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', color: TV.text }
      : { minHeight: tv ? 56 : phone ? 44 : 36, boxSizing: 'border-box', padding: tv ? '8px 26px' : phone ? '8px 16px' : '6px 14px', borderRadius: 999, background: TV.s12, fontSize: tv ? 21 : phone ? 15 : 13, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}>{text}</div>
  )

  // Samma låt kan ligga två gånger: numrera förekomsterna.
  const seen = new Map<string, number>()
  const rowKeys = own.map(({ t }) => {
    const base = `${t.sourceId}:${t.id}`
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return `${base}#${n}`
  })

  return (
    <div
      data-testid="music-queue"
      // Som kolumn i Spelas nu är kön inget eget fokusområde: annars nåddes inte Cover/Split ovanför (Jerry 2026-12-18).
      data-panel-root={docked || page ? undefined : ''}
      style={page
        ? { position: 'relative', minWidth: 0, display: 'flex', flexDirection: 'column', gap: tv ? 12 : 8 }
        : docked
        // Skrivbordet: en kolumn under flikarna. TV: högerkolumnen i Spelas nu:s delade vy (ingen panel över vyn).
        ? { position: 'relative', flex: 1, minHeight: 0, minWidth: 0, padding: tv ? '0 0 0 8px' : '16px 24px 24px', display: 'flex', flexDirection: 'column' }
        : phone
        // Arket står OVANFÖR flikraden och systemknapparna (PHONE_BOTTOM_INSET): med `bottom: 0` låg dess sista rader och knappar bakom flikraden, som bottenarket för filtren gjorde (Jerrys skärmbild 2026-12-16).
        ? { position: 'fixed', left: 0, right: 0, bottom: PHONE_BOTTOM_INSET, maxHeight: '70%', zIndex: 70, background: 'rgba(38,39,45,0.98)', borderRadius: '26px 26px 0 0', padding: '10px 16px 16px', display: 'flex', flexDirection: 'column', animation: 'lumio-music-sheet 200ms ease-out' }
        : tv
          // TV: ingen oskärpa bakom panelen (Mi Box) — tätare yta i stället.
          ? { position: 'fixed', top: 0, right: 0, bottom: 0, width: 640, zIndex: 70, background: 'rgba(20,21,25,0.97)', borderLeft: `1px solid ${TV.line}`, padding: '32px 28px', display: 'flex', flexDirection: 'column', animation: 'lumio-music-fade 160ms ease-out' }
          : { position: 'fixed', top: 0, right: 0, bottom: 0, width: 560, zIndex: 70, background: 'rgba(20,21,25,0.92)', backdropFilter: 'blur(30px)', borderLeft: `1px solid ${TV.line}`, padding: '28px 24px', display: 'flex', flexDirection: 'column', animation: 'lumio-music-fade 160ms ease-out' }}
    >
      {phone && !page ? <div aria-hidden="true" style={{ width: 40, height: 4, borderRadius: 2, background: TV.s18, alignSelf: 'center', marginBottom: 8 }} /> : null}
      {/* Dockad: Rensa/Klar på flikradens höjd (flikarna står ovanför panelen). */}
      <div data-np-head-room={tv && docked ? '' : undefined} style={deskDock ? { position: 'absolute', top: -38, right: 18, display: 'flex', alignItems: 'center', gap: 8 } : { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, ...(tv && docked ? { paddingRight: 'var(--np-head-w, 0px)', minHeight: 64 } : {}) }}>
        {deskDock || page ? <div style={{ marginRight: 'auto' }} /> : <div style={{ fontSize: tvSize(platform, 19, 20, 28), fontWeight: 600, marginRight: 'auto' }}>{mt(tv && docked ? 'upNext' : 'queue')}</div>}
        {own.some(({ t }) => t.queued) ? act(mt('clearQueue'), 'music-queue-clear', () => { musicPlayer.dispatch({ type: 'clearUpNext' }); setSel(null) }, deskDock) : null}
        {/* Klar behövs inte där kön är en kolumn i Spelas nu (lägesknapparna ovanför byter vy, Jerry 2026-12-18). */}
        {docked || page ? null : act(mt('done'), 'music-queue-done', onClose, false)}
      </div>
      {/* Luften runt raderna ger fokusramen plats: listans kant kapade den förut. */}
      <div style={page ? { padding: '4px 6px', margin: '0 -6px' } : { overflowY: 'auto', minHeight: 0, padding: '4px 6px', margin: '0 -6px' }}>
        {current ? row(current, 'current', 'music-queue-current', false, undefined, true) : null}
        {own.length === 0 && !current ? <QueueEmpty platform={platform} /> : null}
        {own.map(({ t }, i) => (
          // Nyckeln följer LÅTEN, inte platsen: en flyttad rad behåller sina
          // element, så fokus står kvar på Upp/Ned på TV.
          <div key={rowKeys[i]}>
            {!phone
              ? row(t, `n${i}`, `music-queue-row-${i}`, false, () => playAt(i), false, i, (el) => rowMenu(t, i, el))
              : row(t, `n${i}`, `music-queue-row-${i}`, sel === i, () => setSel(sel === i ? null : i), false, i)}
            {phone && sel === i ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '6px 8px 10px' }}>
                {act(mt('playNow'), 'music-queue-play', () => playAt(i))}
                {act(mt('addToPlaylist'), 'music-queue-playlist', () => trackMenu.openPicker([t], t.title, document.activeElement as HTMLElement | null))}
                {act(mt('moveUp'), 'music-queue-up', () => { if (i > 0) { moveAt(i, -1); setSel(i - 1) } })}
                {act(mt('moveDown'), 'music-queue-down', () => { if (i < own.length - 1) { moveAt(i, 1); setSel(i + 1) } })}
                {act(mt('removeFromQueue'), 'music-queue-remove', () => { removeAt(i); setSel(null) })}
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {trackMenu.node}
      {holdMenu.node}
    </div>
  )
}

/** Tre staplar över omslaget på låten som spelas. */
function PlayingBars({ size }: { size: number }) {
  const h = Math.round(size * 0.36)
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: 8, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3 }}>
      {[0.55, 1, 0.75].map((f, i) => <div key={i} style={{ width: 4, height: Math.round(h * f), borderRadius: 2, background: TV.acc }} />)}
    </div>
  )
}

/**
 * TOM KÖ: ett besked mitt i ytan om hur man fyller den, och + Lägg till låtar
 * som går till Låtar (Jerry 2026-12-19). Används i köpanelen och på kösidan
 * som öppnas när inget spelas.
 */
export function QueueEmpty({ platform, init = false }: { platform: Platform; init?: boolean }) {
  const { mt } = useMusicText()
  const tv = platform === 'tv'
  const phone = platform === 'phone'
  return (
    <div data-testid="music-queue-empty" style={{ minHeight: tv ? 360 : phone ? 180 : 260, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: tv ? 10 : 6, padding: tv ? 24 : 16 }}>
      <div aria-hidden="true" style={{ color: TV.dim }}><QueuedIcon size={tv ? 44 : phone ? 32 : 28} /></div>
      <div style={{ fontSize: tvSize(platform, 17, 16, 26), fontWeight: 700 }}>{mt('queueEmpty')}</div>
      <div style={{ fontSize: tvSize(platform, 14, 13, 21), color: TV.muted, maxWidth: tv ? 520 : 340, lineHeight: 1.35 }}>{mt('queueEmptyHint')}</div>
      <div {...station(() => setMusicSection('songs'), undefined, { 'data-testid': 'music-queue-add-songs', ...(init ? { 'data-init': '' } : {}) })}
        style={{ marginTop: tv ? 14 : 10, minHeight: tv ? 56 : phone ? 48 : 40, boxSizing: 'border-box', padding: tv ? '8px 26px' : '0 18px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: tv ? 10 : 8, background: '#fff', color: '#000', fontSize: tvSize(platform, 14, 16, 21), fontWeight: 600, cursor: 'pointer', lineHeight: 1.2 }}>
        <svg width={tv ? 22 : 16} height={tv ? 22 : 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        {mt('addSongs')}
      </div>
    </div>
  )
}
