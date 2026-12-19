import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTvMode } from '@/lib/plugin-sdk'
import { Icons, TV, station } from '../../../_shared/tv-kit/tv-ui'
import { useMusicText } from '../music-strings'
import { musicPlayer, usePlayerField } from '../player/engine'
import { SkipIcon } from './mini-player'

/** Värdens plats uppe till höger på TV (klockans hörn); klockan viker medan den är upptagen. */
export const CORNER_SLOT_SELECTOR = '[data-tv-corner-slot]'
/**
 * Så länge står knapparna kvar efter senaste trycket, sedan kommer låttexten
 * tillbaka (Jerry 2026-12-16: "ska ta högst 3 s"). Förut räknades tiden först
 * när fokus lämnat knapparna — med mus eller finger lämnar fokus aldrig, så
 * knapparna stod kvar tills man klickade någon annanstans.
 */
export const CORNER_SIGN_REST_MS = 3000
/** Mac-fönstrets titelrad: så här långt ner från fönstrets överkant tar den musen. */
export const TITLE_BAR_PX = 30
/** ▾ leder dit toppmenyns poster leder: herons knappar, annars stationen ▴ kom ifrån. */
const DOWN_SELECTOR = '[data-zone="hero-buttons"] [data-f], [data-qm-return]'
/** ◂ går till toppmenyns post bredvid hörnet (värden märker den; sista posten, eller mitten i rullande stilar). */
const LEFT_SELECTOR = '[data-quick-menu] [data-qm-from-corner]'

/*
  Fokus är en ljus glasplatta utan ram (Jerry: "ta bort border, kanske ha glass
  som bakgrund"). Värdens fokusring är en global regel på `[data-fcur]`, så
  reglerna här måste vara `!important` för att ersätta den. Ingen skugga,
  varken runt plattan eller på knapparna (Jerry 2026-12-17).
*/
/**
 * SAMMA STORLEK SOM KLOCKAN (Jerry 2026-12-14: "ska ju vara exakt samma font
 * storlek"). Skylten ersätter klockan, så den bär klockans två rader: 13 och
 * 11 enheter (värdens tv-clock.tsx). På TV är enheten `--tv-u`; på skrivbordet
 * finns den inte i hörnet, och reserven 1/16 rem ger klockans 0.8125rem och
 * 0.6875rem. Förut stod här TV:ns 23/19 px rakt av — nästan dubbelt så stort
 * som klockan på skrivbordet.
 */
export const CORNER_TITLE_FONT = 'calc(13 * var(--tv-u, 0.0625rem))'
export const CORNER_SUB_FONT = 'calc(11 * var(--tv-u, 0.0625rem))'
/** Knappar och bredd: TV:ns mått, och samma delat med 1,54 på skrivbordet. */
/** Luften mellan knapparna: de står ihop som en grupp mot högerkanten, inte utspridda över textens bredd. */
export const CORNER_CONTROL_GAP = 'calc(10 * var(--tv-u, 0.0625rem))'

export function cornerSignSizes(tv: boolean): { button: number; icon: number; minWidth: number; maxWidth: number } {
  return tv ? { button: 52, icon: 24, minWidth: 230, maxWidth: 340 } : { button: 34, icon: 16, minWidth: 150, maxWidth: 220 }
}

const SIGN_CSS = [
  '[data-music-corner] [data-f]{outline:none;transition:background .15s}',
  '[data-music-corner] [data-f][data-fcur="1"],[data-music-corner] [data-f]:focus-visible,:root:not([data-input="touch"]) [data-music-corner] [data-f]:hover{background:rgba(255,255,255,0.16) !important;box-shadow:none !important;outline:none !important;border:0 !important}',
].join('')

/**
 * Platsen i hörnet, om sidan har en. Appen muterar DOM oavbrutet medan bilder
 * laddas, så läsningen är strypt och tittar bara på barnlistor.
 */
export function useCornerSlot(enabled: boolean): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') { setSlot(null); return }
    // Senast lästa listan med platser: en ändring på sidan som inte rör den behöver ingen synlighetskoll.
    // getComputedStyle uppåt genom förfäderna tvingade fram en stilberäkning för hela sidan mitt i
    // varje scrollning så fort musik spelade (Mi Box, Jerry 2026-12-18: "inte alls lika smooth").
    let seen: HTMLElement[] = []
    const read = (full: boolean) => {
      // Den sista SYNLIGA platsen: en klocka som ligger kvar monterad under
      // ett dolt lager får inte svälja skylten.
      const all = Array.from(document.querySelectorAll<HTMLElement>(CORNER_SLOT_SELECTOR))
      if (!full && all.length === seen.length && all.every((el, i) => el === seen[i])) return
      seen = all
      let found: HTMLElement | null = null
      for (let i = all.length - 1; i >= 0 && !found; i--) if (slotUsable(all[i]!)) found = all[i]!
      setSlot(found)
    }
    read(true)
    if (typeof MutationObserver === 'undefined') return
    // Första ändringen läses direkt (platsen kommer tillbaka när en panel
    // stängs, och klockan ska inte hinna blinka till); sedan högst en läsning
    // per 200 ms medan appen fortsätter mutera.
    let wait = 0
    let again = false
    const observer = new MutationObserver(() => {
      if (wait) { again = true; return }
      read(false)
      wait = window.setTimeout(() => { wait = 0; if (again) { again = false; read(false) } }, 200)
    })
    observer.observe(document.body, { childList: true, subtree: true })
    // En sida som döljs eller visas igen med en stil (filmspelaren över appen) ändrar inga barnlistor: läs om varje sekund också —
    // när appen är i vila, så kollen aldrig hamnar mitt i en rörelse.
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void })
    let idleId = 0
    const tick = window.setInterval(() => {
      if (idleId) return
      if (idle.requestIdleCallback) idleId = idle.requestIdleCallback(() => { idleId = 0; read(true) }, { timeout: 1000 })
      else read(true)
    }, 1000)
    return () => { if (wait) window.clearTimeout(wait); window.clearInterval(tick); if (idleId) idle.cancelIdleCallback?.(idleId); observer.disconnect() }
  }, [enabled])
  return slot
}

/** Platsen och alla dess föräldrar synliga: en sida som döljs bakom en film (display: none högre upp) duger inte. */
function slotUsable(el: HTMLElement): boolean {
  if (!el.isConnected || el.closest('[aria-hidden="true"], [hidden], [inert]')) return false
  if (typeof getComputedStyle !== 'function') return true
  if (getComputedStyle(el).visibility === 'hidden') return false
  for (let node: HTMLElement | null = el; node && node !== document.body; node = node.parentElement) {
    if (getComputedStyle(node).display === 'none') return false
  }
  return true
}

/**
 * SKYLTEN PÅ KLOCKANS PLATS (TV, Jerry på Mi Box 2026-12-14).
 *
 * Låt och artist i klockans stil — högerställd vit text utan bakgrund och utan
 * omslag — med en tunn tidslinje under. Skylten är ETT fjärrstopp: ▴ till
 * toppmenyn, ▸ förbi sista posten. OK byter texten på plats mot föregående /
 * paus / nästa med fokus på paus. Föregående och nästa byter direkt tillbaka
 * till texten så att den nya låten syns; efter paus står knapparna kvar tills
 * fokus lämnat dem i några sekunder.
 *
 * Skylten står kvar medan musiken är pausad (annars gick den inte att starta
 * igen härifrån) och försvinner när kön stängs.
 */
export function CornerSign({ slot }: { slot: HTMLElement }) {
  const { mt } = useMusicText()
  const sz = cornerSignSizes(useTvMode())
  const t = usePlayerField((p) => p.queue.current)
  const playing = usePlayerField((p) => p.playing)
  const [controls, setControls] = useState(false)
  /*
    FJÄRRSTOPP BARA MEDAN FOKUS STÅR HÄR. Motorns pilar är geometriska: en
    station i hörnet hade annars varit närmaste mål uppåt/åt höger från
    innehåll längst till höger på sidan. Vägen in är menyns ▸ (värden letar
    upp `data-corner-entry`); väl inne bär stoppen `data-f` så att pilarna
    fungerar, och när fokus lämnat tas märket bort igen.
  */
  const [inside, setInside] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  // Försvinner skylten medan den har fokus (kön tog slut, en video öppnades)
  // lämnas fokus över till menyposten bredvid i stället för att falla till body.
  useLayoutEffect(() => () => {
    const root = rootRef.current
    if (!root || typeof document === 'undefined' || !root.contains(document.activeElement)) return
    document.querySelector<HTMLElement>(LEFT_SELECTOR)?.focus({ preventScroll: true })
  }, [])
  /*
    UNDER FÖNSTRETS TITELRAD (Mac-appen). Fönstrets översta ~28 px är titelradens
    dragyta och tar alla musrörelser och klick, också över webbsidan. Klockans
    hörn ligger delvis där, så knapparna svarade bara "precis under" sig själva
    (Jerry 2026-12-16, två gånger). Skylten skjuts därför ner så att hela den
    ligger under titelraden. Bara i skrivbordsappen (`__LUMIO_DESKTOP_HOST__`),
    aldrig på TV eller telefon.
  */
  /*
    Mäts på PLATSEN, inte på skylten: skyltens egen ruta innehåller knuffen,
    och medan sidan var dold (en film spelade över den) mättes den till noll,
    så knuffen växte för varje mätning tills skylten låg utanför bild (Jerry
    2026-12-17: "startade en film, avbröt, nu är det ingenting där"). En dold
    plats (noll i storlek) mäts inte alls.
  */
  const [push, setPush] = useState(0)
  useLayoutEffect(() => {
    if (typeof window === 'undefined' || !(window as { __LUMIO_DESKTOP_HOST__?: boolean }).__LUMIO_DESKTOP_HOST__) return
    const read = () => {
      const r = slot.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) return
      /*
        Aldrig mer än titelradens höjd, och mätt på nytt när sidan rullar. På
        skrivbordet följer platsen med sidan: mättes den medan sidan var
        nedrullad låg den flera hundra px ovanför fönstret, knuffen blev lika
        stor och låg kvar, så skylten (och toppmenyn som linjerar mot den) stod
        mitt i bilden när man rullade upp (Jerry 2026-12-19).
      */
      const next = Math.min(TITLE_BAR_PX, Math.max(0, Math.ceil(TITLE_BAR_PX - r.top)))
      setPush((now) => (now === next ? now : next))
    }
    read()
    let frame = 0
    const later = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; read() }) }
    window.addEventListener('resize', read)
    document.addEventListener('scroll', later, { capture: true, passive: true })
    return () => { window.removeEventListener('resize', read); document.removeEventListener('scroll', later, { capture: true }); if (frame) cancelAnimationFrame(frame) }
  }, [slot])
  const textRef = useRef<HTMLDivElement | null>(null)
  const toggleRef = useRef<HTMLDivElement | null>(null)
  const restTimer = useRef(0)
  /*
    MUSEN (Jerry 2026-12-16 och 12-17: "man måste vara precis under knapparna").
    Stoppen bar `data-f` bara medan TANGENTBORDSFOKUS stod i skylten, så musen
    över knapparna träffade inga stopp: ingen hovring, och appens pekarmotor
    tog klicken som om de landat bredvid. Nu blir de stopp så fort musen kommer
    in, knapparna står kvar medan musen vilar på dem, och ett klick var som
    helst på skylten öppnar knapparna — inte bara på låtnamnet.
  */
  const hovering = useRef(false)
  /** Fokus flyttas bara när bytet kom från ett tryck här, aldrig när vilotiden gick ut. */
  const focusNext = useRef<'toggle' | 'text' | null>(null)

  const clearRest = () => { if (restTimer.current) { window.clearTimeout(restTimer.current); restTimer.current = 0 } }
  /** Tillbaka till texten om inget mer trycks. Står fokus kvar här följer det med till texten. */
  const armRest = () => {
    clearRest()
    restTimer.current = window.setTimeout(() => {
      restTimer.current = 0
      // Musen vilar på knapparna: de står kvar, och tiden räknas från när den lämnar.
      if (hovering.current) return
      const root = rootRef.current
      if (root && typeof document !== 'undefined' && root.contains(document.activeElement)) focusNext.current = 'text'
      setControls(false)
    }, CORNER_SIGN_REST_MS)
  }
  useEffect(() => clearRest, [])
  useEffect(() => {
    const want = focusNext.current
    focusNext.current = null
    if (want === 'toggle') toggleRef.current?.focus({ preventScroll: true })
    else if (want === 'text') textRef.current?.focus({ preventScroll: true })
  }, [controls])

  if (!t) return null
  const openControls = () => { focusNext.current = 'toggle'; setControls(true); armRest() }
  const step = (dir: 'prev' | 'next') => {
    clearRest()
    if (dir === 'next') musicPlayer.next(); else musicPlayer.prev()
    focusNext.current = 'text'
    setControls(false)
  }
  const onBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const to = e.relatedTarget as Node | null
    if (to && e.currentTarget.contains(to)) return
    setInside(false)
    if (!controls) return
    armRest()
  }
  // ▴ gör ingenting här, som i menyraden bredvid: skylten står överst, så
  // motorns uppkant hade öppnat sidomenyn av ett tryck för mycket.
  // ▸ gör heller ingenting på skyltens högerkant (texten och Nästa): den står
  // längst till höger, och motorn hittade annars närmaste stopp långt ner på sidan.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const edge = e.key === 'ArrowRight' && !!(e.target as HTMLElement).closest?.('[data-testid="music-corner-text"], [data-testid="music-corner-next"]')
    if (e.key !== 'ArrowUp' && !edge) return
    e.preventDefault()
    e.stopPropagation()
  }
  // Ett hållet OK upprepas av fjärren. Bytet text → knappar flyttar fokus i
  // samma tryck, så upprepningen hade träffat paus (och nästa: hopp, sedan
  // knappar, sedan paus). Bara det första trycket gäller.
  const onKeyDownCapture = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return
    e.preventDefault()
    e.stopPropagation()
  }
  // Paus ritas här: kitets ikon har 2 px mellan staplarna och läses som en
  // fyrkant (stopp) i den här storleken (granskning i TV-storlek 2026-12-14).
  // Märket sätts på elementen DIREKT, inte först i nästa rendering: appens
  // fokusmotor lyssnar på samma fokushändelse strax efter oss och ritar bara
  // ringen på ett element som redan bär `data-f`.
  const markStops = () => rootRef.current?.querySelectorAll('[data-corner-stop]').forEach((el) => el.setAttribute('data-f', ''))
  const onFocus = () => {
    markStops()
    setInside(true)
  }
  const onPointerEnter = () => {
    hovering.current = true
    markStops()
    setInside(true)
  }
  const onPointerLeave = () => {
    hovering.current = false
    const root = rootRef.current
    const focused = !!root && typeof document !== 'undefined' && root.contains(document.activeElement)
    if (!focused) {
      root?.querySelectorAll('[data-corner-stop]').forEach((el) => el.removeAttribute('data-f'))
      setInside(false)
    }
    if (controls) armRest()
  }
  // Ett klick på skyltens luft (marginaler, tidslinjen) öppnar knapparna som ett klick på texten.
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (controls || (e.target as Element).closest?.('[data-corner-stop]')) return
    openControls()
  }
  /** Stoppets egenskaper, med `data-f` bara medan fokus står i skylten. */
  const stop = <T extends Record<string, unknown>>(props: T): T => {
    if (inside) return { ...props, 'data-corner-stop': '' }
    const { ['data-f']: _mark, ...rest } = props
    return { ...rest, 'data-corner-stop': '' } as unknown as T
  }
  const button = { width: sz.button, height: sz.button, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 } as const

  return createPortal(
    <div ref={rootRef} data-testid="music-corner-sign" data-music-corner="" onBlur={onBlur} onFocus={onFocus} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave} onClick={onClick} onKeyDown={onKeyDown} onKeyDownCapture={onKeyDownCapture}
      data-no-window-drag=""
      // Vit text utan skugga och sidans eget typsnitt, precis som klockan den byter plats med.
      // Över fönstrets dragremsa och utanför dragytan: annars tog remsan trycken på knapparnas övre del.
      style={{ display: 'grid', justifyItems: 'end', color: '#fff', pointerEvents: 'auto', cursor: 'pointer', position: 'relative', zIndex: 40, ['WebkitAppRegion' as never]: 'no-drag', ...(push > 0 ? { top: push } : null) }}>
      <style>{SIGN_CSS}</style>
      {/* Texten ligger kvar som breddmall i knappläget, men är då inget fjärrstopp. */}
      <div aria-hidden={controls ? 'true' : undefined} style={{ gridArea: '1 / 1', visibility: controls ? 'hidden' : undefined, minWidth: 0 }}>
        <div ref={textRef} {...stop(station(openControls, undefined, { 'data-testid': 'music-corner-text', 'data-corner-entry': '', 'data-f-down': DOWN_SELECTOR, 'data-f-left': LEFT_SELECTOR, 'data-tv-no-mirror': '' }))}
          style={{ textAlign: 'right', borderRadius: 14, padding: '8px 14px', marginRight: -14, marginTop: -8, minWidth: sz.minWidth, maxWidth: sz.maxWidth, boxSizing: 'border-box', cursor: 'pointer' }}>
          <div style={{ fontSize: CORNER_TITLE_FONT, fontWeight: 600, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</div>
          <div style={{ fontSize: CORNER_SUB_FONT, lineHeight: 1.2, marginTop: 3, letterSpacing: '0.08em', color: 'rgba(255,255,255,0.62)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.artist}</div>
        </div>
        {controls ? null : <ProgressLine />}
      </div>
      {controls ? (
        <div style={{ gridArea: '1 / 1', alignSelf: 'center', justifySelf: 'stretch', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: CORNER_CONTROL_GAP, marginRight: -14 }}>
          <div {...stop(station(() => step('prev'), undefined, { 'data-testid': 'music-corner-prev', 'aria-label': mt('previous'), 'data-f-down': DOWN_SELECTOR, 'data-f-left': LEFT_SELECTOR, 'data-tv-no-mirror': '' }))} style={button}><SkipIcon dir="prev" size={sz.icon} /></div>
          <div ref={toggleRef} {...stop(station(() => { musicPlayer.toggle(); armRest() }, undefined, { 'data-testid': 'music-corner-toggle', 'aria-label': playing ? mt('pause') : mt('play'), 'data-f-down': DOWN_SELECTOR, 'data-tv-no-mirror': '' }))} style={button}>
            {playing ? <svg width={sz.icon} height={sz.icon} viewBox="0 0 24 24" fill="currentColor"><rect x="5.5" y="5" width="4.5" height="14" rx="1" /><rect x="14" y="5" width="4.5" height="14" rx="1" /></svg> : <Icons.Play size={sz.icon} />}
          </div>
          <div {...stop(station(() => step('next'), undefined, { 'data-testid': 'music-corner-next', 'aria-label': mt('next'), 'data-f-down': DOWN_SELECTOR, 'data-tv-no-mirror': '' }))} style={button}><SkipIcon dir="next" size={sz.icon} /></div>
        </div>
      ) : null}
    </div>,
    slot,
  )
}

/** Egen komponent: tiden tickar flera gånger i sekunden och ska inte rita om texten. */
function ProgressLine() {
  const positionSec = usePlayerField((p) => p.positionSec)
  const durationSec = usePlayerField((p) => p.durationSec || p.queue.current?.durationSec || 0)
  const progress = durationSec > 0 ? Math.min(1, positionSec / durationSec) : 0
  return (
    <div data-testid="music-corner-progress" style={{ margin: '4px 0 0 14px', height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.22)', overflow: 'hidden' }}>
      {/* transform, inte width: en bredd per tick lade om layouten bakom hörnet (Mi Box S 2026-12-18). */}
      <div style={{ height: '100%', width: '100%', transform: `scaleX(${Math.max(0, Math.min(1, progress))})`, transformOrigin: 'left center', background: '#fff' }} />
    </div>
  )
}
