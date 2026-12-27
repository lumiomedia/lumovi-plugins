# Live-spelarens nya kontroller, del 1: grundmoduler och TV — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bygga den nya live-spelarens grundmoduler och hela TV-kromen enligt handoffen, och koppla in den i TV-läget medan desktop och mobil behåller dagens krom.

**Architecture:** Nya filer under `plugins/live-tv/runtime/tv/player2/`. Rena moduler (tokens, tidslinje, titelstädning, navigering, zapp) testas för sig. TV-kromen äger alla fjärrtangenter via en ren reducerare (`navReduce`) och ritar fokus ur sitt eget tillstånd; DOM-fokus står parkerat på kromens rot. Motorn (`live-tv-player.tsx`) lämnar samma props som i dag plus en källista.

**Tech Stack:** React 18, TypeScript, inline-stilar (ingen Tailwind i pluginet), vitest + happy-dom + @testing-library/react.

**Spec:** `docs/superpowers/specs/2026-12-27-live-player-redesign-design.md` och handoffen i `/Users/jerry/Local Sites/Moviefinder/Lumio-live-tv-handoff/` (`HANDOFF.md`, `tokens.css`, `timeline.ts`, `ikoner/`, `kallfiler/TV.dc.html`, `screenshots/tv-*.jpg`). Läs båda före första uppgiften.

Del 2 (desktop) och del 3 (mobil, borttagning av den gamla kromen) får egna planer efter förhandsvisningen av del 1 på Mi Boxen.

## Global Constraints

- Arbetskatalog: `/Users/jerry/Local Sites/lumio-official-plugins/.worktrees/live-tv-list2`. Tester körs i `plugins/live-tv` med `npx vitest run <fil>`. Två ligasidetester (`runtime/sport/team-page/*.test.tsx`) föll redan före det här arbetet.
- Kodkommentarer på svenska. Texter i gränssnittet på engelska med nycklar i `runtime/tv/tv-strings.ts` för en, sv, de, fr, es. Felmeddelanden på engelska.
- Inga `color-mix()`: genomskinlig accent skrivs `rgb(var(--accent-500) / N%)`. Testet i `_shared/tv-kit/__tests__/tv-kit.test.tsx` vaktar.
- Inga testid som börjar på `tab-` eller `setting-` i spelaren, inga nya `[style*=]`-väljare (`tv-type-scale.ts` skriver över dem; förfaderväljare på stil gör TV segt).
- TV-mått är handoffens px som de står (scenen är 1920 × 1080). `playerScale` används inte i `player2/`.
- Minsta text på TV 23 px utom i logotypplattor. Tryckytor på TV minst 80 px.
- Glas på TV: `TV.glass` (`rgba(58,59,66,0.96)`), kant `rgba(255,255,255,.16)`, skugga `inset 0 1px 0 rgba(255,255,255,.08), 0 24px 64px rgba(0,0,0,.55)`, ingen `backdrop-filter` (se uppgift 12). Rad i fokus: täckande `#F4F6FA` med text `#0A0D14`. Rad som spelas/är på: täckande `#12284F`.
- Den gamla kromen (`tv-player-chrome.tsx`, `player-chrome-parts.tsx`, `mobile/player-chrome-phone.tsx`) och dess tester rörs inte i del 1, utom växeln i uppgift 7.
- Lokala commits per uppgift, ingen push, ingen byggning av app. Inga AI-rader i commit-meddelanden.
- Inget ur dagens spelare försvinner på TV utom det specen räknar upp (föregående/nästa-kort, sportremsa, volymknapp i raden).

## Review Focus

1. **Kanal utan cache** (tidsförskjutning av, eller före första cacherapporten): vänster/höger i `off` får inte kasta eller söka; en kort rad "Rewind is off for this channel" visas. Test i uppgift 4 och 8.
2. **Android inom motorns tolerans** (`slackS` 8, lag 5 s): linjen ska vara röd och knappen visa LIVE, inte Go live. Test i uppgift 2.
3. **Go live läggs in/tas bort medan fokus står på en knapp till höger om den**: fokus ska stå kvar på samma knapp-id. Test i uppgift 4.
4. **Kanallista med 20 000 kanaler**: panelen ritar högst ett fönster av rader och `nowFor` anropas bara för ritade rader. Test i uppgift 9.
5. **Låst kanal under zappning**: när `tv.gateOpen` blir sann försvinner zappkortet och inga tangenter tas av kromen. Test i uppgift 5 och 8.

---

### Task 1: Tokens och ikoner

**Files:**
- Create: `plugins/live-tv/runtime/tv/player2/tokens.ts`
- Create: `plugins/live-tv/runtime/tv/player2/icons.tsx`
- Test: `plugins/live-tv/runtime/tv/player2/tokens.test.ts`, `plugins/live-tv/runtime/tv/player2/icons.test.tsx`

**Interfaces:**
- Produces:
  - `export const P2: { text, textSecondary, textDescription, textMuted, textMutedTv, selected, selectedStrong, selectedText, focus, onFocus, onFocusSecondary, progress, progressOnFocus, progressRail, live, liveText, behind, onBehind, behindText, behindAhead, track, trackUncached, rec, recIcon, recButton, logoBg, logoText, lineEdge, lineRow, lineButton, surfaceChip, surfaceTvButton, surfaceHover, surfaceOverVideo: string }` med värdena ur `tokens.css` ordagrant.
  - `export type P2Surface = 'tv' | 'desktop' | 'phone' | 'phoneLandscape'`
  - `export interface P2Sizes { edgeX: number; edgeBottom: number; title: number; channel: number; meta: number; time: number; button: number; buttonRadius: number; icon: number; trackH: number; trackHScrub: number; knob: number; knobFocus: number; panelW: number; panelRadius: number; rowH: number; rowTitle: number; rowSub: number; guideH: number | string; guideRadius: number; guideRowH: number; guideTitle: number; guideDesc: number }`
  - `export const P2_SIZE: Record<P2Surface, P2Sizes>` (saknade värden i `tokens.css` för en yta: 0; `knobFocus` = `knob` utom TV 40).
  - `export const P2_SCRIM: Record<P2Surface, string>`
  - `export function glassSurface(surface: P2Surface): CSSProperties` (TV: värdena under Global Constraints; övriga: `background: 'rgba(10,13,20,.72)'`, `backdropFilter: 'blur(24px)'`, `WebkitBackdropFilter` samma, kant `P2.lineEdge`).
  - `icons.tsx`: `export type P2IconName =` de 22 filnamnen i `ikoner/` utan `.svg` i camelCase (`audioSubtitles`, `back30`, `bell`, `channels`, `check`, `close`, `exitFullscreen`, `forward30`, `fullscreen`, `goLive`, `guide`, `lock`, `matches`, `multiview`, `pause`, `pictureFormat`, `play`, `record`, `sleep`, `source`, `unlock`, `volume`); `export function P2Icon({ name, size }: { name: P2IconName; size: number }): JSX.Element` med `aria-hidden`, `currentColor`, banorna kopierade ur SVG-filerna.

- [ ] **Step 1: Skriv testerna**

```ts
// tokens.test.ts
import { describe, expect, it } from 'vitest'
import { P2, P2_SIZE, glassSurface } from './tokens'
describe('player2 tokens', () => {
  it('bär handoffens färger', () => {
    expect(P2.selected).toBe('#12284F'); expect(P2.focus).toBe('#F4F6FA'); expect(P2.live).toBe('#EF4444'); expect(P2.behind).toBe('#FACC15')
  })
  it('TV-måtten är handoffens', () => {
    expect(P2_SIZE.tv).toMatchObject({ edgeX: 96, edgeBottom: 56, title: 60, button: 80, icon: 40, panelW: 1044, rowH: 100, rowTitle: 30, guideRowH: 120, knob: 26, knobFocus: 40 })
    expect(P2_SIZE.desktop).toMatchObject({ button: 44, panelW: 480, rowH: 64 })
  })
  it('TV-glaset har ingen oskärpa, övriga har', () => {
    expect(glassSurface('tv').backdropFilter).toBeUndefined()
    expect(glassSurface('tv').background).toBe('rgba(58,59,66,0.96)')
    expect(glassSurface('desktop').backdropFilter).toBe('blur(24px)')
  })
})
```

```tsx
// icons.test.tsx
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { P2Icon, P2_ICON_NAMES } from './icons'
describe('player2 icons', () => {
  it('22 ikoner, alla ritar en svg i begärd storlek som ärver färgen', () => {
    expect(P2_ICON_NAMES).toHaveLength(22)
    for (const name of P2_ICON_NAMES) {
      const { container, unmount } = render(<P2Icon name={name} size={40} />)
      const svg = container.querySelector('svg')!
      expect(svg.getAttribute('width')).toBe('40'); expect(svg.getAttribute('aria-hidden')).toBe('true')
      expect(svg.outerHTML).toContain('currentColor'); unmount()
    }
  })
})
```

- [ ] **Step 2: Kör dem och se dem falla**

Run: `npx vitest run runtime/tv/player2/tokens.test.ts runtime/tv/player2/icons.test.tsx`
Expected: FAIL, modulerna finns inte.

- [ ] **Step 3: Skriv `tokens.ts` och `icons.tsx`** enligt Interfaces. `icons.tsx` exporterar även `P2_ICON_NAMES: readonly P2IconName[]`.

- [ ] **Step 4: Kör testerna** — Expected: PASS.

- [ ] **Step 5: Commit** — `git add plugins/live-tv/runtime/tv/player2 && git commit -m "live-tv: spelarens nya tokens och ikoner"`

---

### Task 2: Tidslinjemodellen

**Files:**
- Create: `plugins/live-tv/runtime/tv/player2/timeline-model.ts`
- Test: `plugins/live-tv/runtime/tv/player2/timeline-model.test.ts`

**Interfaces:**
- Consumes: `LiveTvPlayerControls['timeshift']` (`runtime/tv/tv-player-types.ts`), `LIVE_EDGE_SLACK_S` (`runtime/timeshift.ts`).
- Produces (alla tider i sekunder, epoch):
  - `export interface TimelineInput { now: number; lag: number; bufferStart: number | null; program: { start: number; end: number } | null; scrubbing: boolean; liveToleranceS: number }`
  - `export interface Timeline { scale: 'program' | 'buffer' | 'none'; from: number; to: number; isLive: boolean; seekable: boolean; position: number; uncachedEnd: number; positionPct: number; livePct: number }`
  - `export const SHORT_BUFFER_S = 600, SNAP_TO_LIVE_S = 8, SEEK_STEP_S = 30`
  - `export function getTimeline(i: TimelineInput): Timeline`
  - `export function seekBy(i: Pick<TimelineInput, 'now' | 'lag' | 'bufferStart'>, delta: number): number | null` (null = ingen cache)
  - `export function seekTo(i: Pick<TimelineInput, 'now' | 'bufferStart'>, tl: Pick<Timeline, 'from' | 'to'>, pct: number): number | null`
  - `export function formatLag(lag: number): string`
  - `export interface BufferAnchor { start: number }`
  - `export function nextBufferAnchor(prev: BufferAnchor | null, a: { now: number; length: number }): BufferAnchor`
  - `export function timelineInput(a: { nowMs: number; timeshift: { range: { start: number; end: number }; timePos: number; slackS?: number } | undefined; anchor: BufferAnchor | null; programme: { start: number; stop: number } | null; scrubbing: boolean }): TimelineInput`

Regler utöver handoffens `timeline.ts` (som kopieras som utgångspunkt):
- `bufferStart === null`: `seekable` false, `lag` 0, `isLive` true; `scale` är `'program'` om program finns, annars `'none'` (`from` = `now − 1`, `to` = `now`, `livePct` 100, `positionPct` 100, `uncachedEnd` 0).
- `isLive` = `lag <= liveToleranceS`.
- Snäpp till live (`seekBy`, `seekTo`): under `SNAP_TO_LIVE_S` ger 0.
- `nextBufferAnchor`: beräknad start = `now − length`. Behåll `prev.start` medan beräknad start ligger 0–20 s efter den; annars ta den beräknade.
- `timelineInput`: `lag = range.end − timePos` (minst 0), `liveToleranceS = slackS ?? LIVE_EDGE_SLACK_S`, `bufferStart = anchor?.start ?? null` när `timeshift` saknas är den `null`; programmets ms delas med 1000.

- [ ] **Step 1: Skriv testerna** (namn och påståenden):
  - `'live mitt i ett program: programskala, röd, position = live'` — now 1000, lag 0, bufferStart 400, program 0–2000, tol 2 → scale `'program'`, isLive true, positionPct 50, livePct 50, uncachedEnd 20.
  - `'15 s efter med kort cache zoomar till cachen'` — now 1000, lag 15, bufferStart 900, program 0–7200, tol 2 → scale `'buffer'`, from 900, to 1000, positionPct 85, isLive false.
  - `'lång cache efter live stannar i programskalan'` — bufferStart now−900, lag 60 → `'program'`.
  - `'spolning zoomar alltid'` — scrubbing true → `'buffer'`.
  - `'utan tablå: cacheskala'` — program null → `'buffer'`.
  - `'Android inom toleransen är live'` — lag 5, tol 8 → isLive true; lag 9 → false.
  - `'ingen cache: ej sökbar, live, programskala'` — bufferStart null, program 0–2000, now 500 → seekable false, isLive true, scale `'program'`, livePct 25; program null → scale `'none'`, livePct 100.
  - `'seekBy: bakåt 30, framåt snäpper till live, ingen cache ger null'` — `seekBy({now:1000,lag:0,bufferStart:400},-30)` 30; `seekBy({…lag:35…},30)` 0; `seekBy({…lag:700…},-30)` 600 (tak = cachens längd); `bufferStart:null` → null.
  - `'seekTo klämmer till cachen och snäpper'` — tl from 0 to 2000, bufferStart 400, now 1000: pct 10 → 600; pct 49.8 → 0.
  - `'formatLag'` — 15 → `'−0:15'`, 1092 → `'−18:12'`, 4365 → `'−1:12:45'`.
  - `'ankaret hoppar inte på 15 s-rapporter men följer ett fullt tak'` — prev {start:100}; now 1000 length 890 (beräknad 110) → 100; length 870 (130) → 130; length 950 (50) → 50; prev null → beräknad.
  - `'timelineInput räknar lag och tolerans ur motorn'` — range 0–600, timePos 570, slackS 8, anchor {start: 400}, nowMs 1_000_000, programme {start: 0, stop: 2_000_000} → lag 30, liveToleranceS 8, bufferStart 400, program {0, 2000}, now 1000; timeshift undefined → bufferStart null, lag 0.

- [ ] **Step 2: Kör och se dem falla** — `npx vitest run runtime/tv/player2/timeline-model.test.ts` → FAIL (modul saknas).
- [ ] **Step 3: Skriv `timeline-model.ts`.**
- [ ] **Step 4: Kör testerna** → PASS.
- [ ] **Step 5: Commit** — `"live-tv: tidslinjens modell (en linje för program och cache)"`

---

### Task 3: Titelstädning

**Files:**
- Create: `plugins/live-tv/runtime/tv/player2/title-clean.ts`
- Test: `plugins/live-tv/runtime/tv/player2/title-clean.test.ts`

**Interfaces:**
- Consumes: `qualityFromName` (`runtime/live-tv-model.ts`), `displayTitle` (`runtime/display-title.ts`).
- Produces:
  - `export function cleanProgrammeTitle(title: string): { title: string; kind: string | null }`
  - `export function cleanEventChannel(name: string): { title: string; time: string | null } | null` (null = inte en händelsekanal)
  - `export function cleanChannelName(name: string): { name: string; quality: string | null }`
  - `export function splitEpisode(description: string): { episode: string | null; description: string }`

Regler: lag skiljs med tankstreck `–` med mellanslag. `Liga : A - B` → titel `A – B`, kind `Liga`. `Något: A - B` där delen före kolon inte är en liga men resten är `A - B` → titel `A – B`, kind null. Händelsekanal = minst tre delar skilda med ` | ` där första är `NEXT`, `LIVE` eller `NOW`; lagnamn i versaler görs om till inledande versal per ord utom förkortningar på högst tre bokstäver (`BK`, `IF`, `FC`); `VS` → `–`; tiden är första `HH:MM` i tredje delen. Kanalnamn: ta bort kvalitetsord (`4K`, `UHD`, `FHD`, `HD`, `SD`) och ett avslutande landsmärke på två versaler; kvaliteten ur `qualityFromName`. Avsnitt: inledande `S<siffror> E<siffror>` lyfts ut; ett avslutande datum inom parentes `(27/12-26).` tas bort. Går inget att tolka: originalet tillbaka (kind/time/quality/episode null).

- [ ] **Step 1: Skriv testerna** — ett `it` per rad i handoffens tabell "Data som behöver städas", med exakt de strängarna:
  - `cleanProgrammeTitle('Premier League : Coventry - Chelsea')` → `{ title: 'Coventry – Chelsea', kind: 'Premier League' }`
  - `cleanProgrammeTitle('Pl-studion: Coventry - Chelsea')` → `{ title: 'Coventry – Chelsea', kind: null }`
  - `cleanProgrammeTitle('Rapport')` → `{ title: 'Rapport', kind: null }`; `cleanProgrammeTitle('Agenda: special')` → oförändrad titel, kind null.
  - `cleanEventChannel('NEXT | AVESTA BK VS BJÖRBO IF | Sun 27 Dec 14:25 CET (SE) | 8K EXCL')` → `{ title: 'Avesta BK – Björbo IF', time: '14:25' }`; `cleanEventChannel('SVT 1 Skåne')` → null.
  - `cleanChannelName('V Sport Premium FHD SE')` → `{ name: 'V Sport Premium', quality: 'FHD' }`; `cleanChannelName('SVT 1 Skåne')` → `{ name: 'SVT 1 Skåne', quality: null }`; `cleanChannelName('ABN Andhra Jyoti (1080p)')` → namnet oförändrat.
  - `splitEpisode('S2026 E166 Omgång 17. Från Stockholm (27/12-26).')` → `{ episode: 'S2026 E166', description: 'Omgång 17. Från Stockholm' }`; `splitEpisode('En film om Lill Lindfors.')` → episode null, oförändrad text.
- [ ] **Step 2: Kör och se dem falla.**
- [ ] **Step 3: Skriv `title-clean.ts`.**
- [ ] **Step 4: Kör testerna** → PASS.
- [ ] **Step 5: Commit** — `"live-tv: städning av titlar och kanalnamn för spelaren"`

---

### Task 4: Navigeringen på TV (ren reducerare)

**Files:**
- Create: `plugins/live-tv/runtime/tv/player2/player-nav.ts`
- Test: `plugins/live-tv/runtime/tv/player2/player-nav.test.ts`

**Interfaces:**
- Produces:
  - `export type NavMode = 'off' | 'zap' | 'controls' | 'timeline' | 'panel' | 'guide' | 'av'`
  - `export type PanelTab = 'channels' | 'matches' | 'sources'`
  - `export type ControlId = 'pause' | 'live' | 'channels' | 'matches' | 'guide' | 'av' | 'source' | 'record' | 'picture' | 'sleep'`
  - `export interface NavState { mode: NavMode; focus: ControlId; tab: PanelTab; row: number; col: 0 | 1; guideChannel: number }` (`row` −1 = flikraden respektive tablåns kanalrad)
  - `export type NavKey = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'chUp' | 'chDown'`
  - `export interface NavCtx { controls: readonly ControlId[]; tabs: readonly PanelTab[]; rowCount: number; playingRow: number; multiRows: number; behind: boolean; seekable: boolean; guideChannels: number; avSyncRow: number | null }`
  - `export type NavEffect = { t: 'zap'; dir: 1 | -1 } | { t: 'zapCommit' } | { t: 'zapCancel' } | { t: 'seek'; delta: number } | { t: 'noSeek' } | { t: 'act'; id: ControlId } | { t: 'pickRow'; tab: PanelTab; row: number } | { t: 'markRow'; row: number } | { t: 'guideOk'; row: number } | { t: 'avPick'; row: number } | { t: 'avSync'; delta: number } | { t: 'avSyncReset' } | { t: 'playHere' } | { t: 'close' }`
  - `export const NAV_INITIAL: NavState` (`mode 'off'`, `focus 'pause'`, `tab 'channels'`, `row 0`, `col 0`, `guideChannel 0`)
  - `export function navReduce(s: NavState, key: NavKey, ctx: NavCtx): { state: NavState; effects: NavEffect[] }`
  - `export function navReconcile(s: NavState, ctx: NavCtx): NavState` (när raden ändras: fokus-id som försvunnit → `'pause'`; `row` kläms till `rowCount − 1`; flik som försvunnit → första fliken)

Reglerna är handoffens tabell "Fjärrkontrollen" och prototypens `key()` i `kallfiler/TV.dc.html:265-316`, med de här preciseringarna:
- `chUp`/`chDown` i alla lägen: läge `'zap'`, effekt `zap` (−1 för upp).
- `off`: upp/ned → `'zap'` + `zap`; vänster/höger → `seek ∓30` och läge `'timeline'` om `ctx.seekable`, annars `noSeek` och läget kvar; ok → `'controls'`, fokus `'pause'`; back → `close`.
- `zap`: upp/ned → `zap`; ok → `zapCommit`, läge `'off'`; back → `zapCancel`, läge `'off'`; vänster/höger som i `off`.
- `controls`: vänster/höger flyttar i `ctx.controls` utan att gå runt; upp → `'timeline'`; ned → `'panel'`, flik `'channels'`, `row` = `ctx.playingRow`; back → `'off'`; ok → `act` med fokus-id. Reduceraren byter själv läge för `channels` (panel/channels, rad `playingRow`), `matches` (panel/matches, rad 0), `source` (panel/sources, rad 0), `guide` (`'guide'`, rad 0, `guideChannel` 0), `av` (`'av'`, rad 0); för övriga id bara effekten.
- `timeline`: vänster/höger → `seek ∓30`; ned → `'controls'`, fokus `'live'` om `ctx.behind` och `'live'` finns i raden, annars `'pause'`; ok → `playHere`, läge `'off'`; back → `'off'`; upp gör inget.
- `panel`: upp/ned flyttar `row` mellan −1 och `rowCount − 1` och nollar `col`; i flikraden byter vänster/höger flik inom `ctx.tabs` (rad kvar −1); på en rad i `matches` med `row < multiRows` sätter höger `col 1`, vänster `col 0`; ok i flikraden → `row 0`; ok på rad → `markRow` om `col 1`, annars `pickRow` och läge `'off'`; back → `'controls'`.
- `guide`: upp/ned flyttar `row` mellan −1 och `rowCount − 1`; vänster/höger byter `guideChannel` inom `0 … guideChannels − 1` (rad kvar); ok på −1 → rad 0; ok på rad → `guideOk`; back → `'controls'`.
- `av`: upp/ned flyttar `row` 0 … `rowCount − 1`; på `avSyncRow` ger vänster/höger `avSync ∓50` och ok `avSyncReset`; annars ok → `avPick`; back → `'controls'`.

- [ ] **Step 1: Skriv testerna** — ett `it` per punkt ovan (namn = punkten), plus:
  - `'Go live läggs in: fokus står kvar på samma knapp'` — s.focus `'guide'`, `navReconcile` med controls `['pause','live','channels','matches','guide']` → focus `'guide'`.
  - `'Go live försvinner medan den har fokus: fokus går till Paus'` — s.focus `'live'`, controls utan `'live'` → `'pause'`.
  - `'utan cache: pilhopp i off ger noSeek och byter inte läge'` — seekable false, key `'left'` → effects `[{ t: 'noSeek' }]`, mode `'off'`.
  - `'kanalbyte med CH stänger en öppen panel'` — mode `'panel'`, key `'chDown'` → mode `'zap'`, effects `[{ t: 'zap', dir: 1 }]`.
  - `'raden kläms när listan krymper'` — row 9, rowCount 3 → 2.
- [ ] **Step 2: Kör och se dem falla.**
- [ ] **Step 3: Skriv `player-nav.ts`.**
- [ ] **Step 4: Kör testerna** → PASS.
- [ ] **Step 5: Commit** — `"live-tv: spelarens fjärrnavigering som ren reducerare"`

---

### Task 5: Zappningen

**Files:**
- Create: `plugins/live-tv/runtime/tv/player2/use-zap.ts`
- Create: `plugins/live-tv/runtime/tv/player2/zap-card.tsx`
- Test: `plugins/live-tv/runtime/tv/player2/use-zap.test.tsx`, `plugins/live-tv/runtime/tv/player2/zap-card.test.tsx`

**Interfaces:**
- Consumes: `M3uChannel`, `channelKey` (`runtime/live-tv-data.ts`); `P2`, `P2_SIZE`, `glassSurface` (Task 1); `cleanChannelName` (Task 3); `NowNextLater`.
- Produces:
  - `export const ZAP_COMMIT_MS = 800, ZAP_DISMISS_MS = 3500`
  - `export function useZap(a: { channel: M3uChannel; list: M3uChannel[]; blocked: boolean; onSwitch(channel: M3uChannel): void }): { open: boolean; index: number; candidate: M3uChannel | null; step(dir: 1 | -1): void; commit(): void; cancel(): void }` — `step` flyttar kandidaten runt listan från den spelande kanalen (går runt), startar om 800 ms-klockan; när den löper ut anropas `onSwitch(candidate)` en gång; kortet stängs 3500 ms efter senaste tryck; `commit` byter direkt och stänger; `cancel` stänger utan byte; `blocked` true stänger och nollar klockorna; kandidat lika med spelande kanal byter inte.
  - `export function ZapCard({ list, index, playingKey, nowFor, nowMs }: { list: M3uChannel[]; index: number; playingKey: string; nowFor(c: M3uChannel): NowNextLater; nowMs: number }): JSX.Element` — tre rader (föregående, kandidat, nästa), 860 bred, radie 28, rader 92, kandidatens titel 42 px, glasyta; kandidatraden täckande vit; `data-testid="zap-card"`, raderna `zap-row` med `aria-current` på kandidaten.

- [ ] **Step 1: Skriv testerna** (fake timers):
  - `'ett tryck byter kanal efter 0,8 s, inte före'` — step(1); 799 ms → ingen `onSwitch`; 1 ms till → anropad med nästa kanal.
  - `'flera tryck: bara den sista kandidaten byts till'` — step(1) ×3 med 300 ms emellan → en `onSwitch` med kanalen tre steg bort.
  - `'kortet stängs 3,5 s efter sista trycket'` — open true vid 3499, false vid 3500.
  - `'commit byter direkt, cancel byter inte'`.
  - `'går runt listans ändar'` — sista kanalen + step(1) → första.
  - `'PIN-rutan öppen: kortet stängs och inget byts'` — step(1), rerender med blocked true, 2 s → ingen `onSwitch`, open false.
  - `'tillbaka på samma kanal byter inte'` — step(1), step(-1), 800 ms → ingen `onSwitch`.
  - ZapCard: `'visar föregående, kandidat och nästa med kanalnamn som rubrik när tablå saknas'` — tre `zap-row`, mittersta `aria-current="true"`, ingen text "No programme information".
- [ ] **Step 2: Kör och se dem falla.**
- [ ] **Step 3: Skriv `use-zap.ts` och `zap-card.tsx`.**
- [ ] **Step 4: Kör testerna** → PASS.
- [ ] **Step 5: Commit** — `"live-tv: zappkort med fördröjt kanalbyte"`

---

### Task 6: Tidslinjen som komponent

**Files:**
- Create: `plugins/live-tv/runtime/tv/player2/timeline.tsx`
- Test: `plugins/live-tv/runtime/tv/player2/timeline.test.tsx`

**Interfaces:**
- Consumes: `Timeline`, `formatLag` (Task 2); `P2`, `P2_SIZE`, `P2Surface` (Task 1).
- Produces: `export function PlayerTimeline({ tl, surface, focused, pending, lag, locale, onSeekPct }: { tl: Timeline; surface: P2Surface; focused: boolean; pending: boolean; lag: number; locale: string; onSeekPct?(pct: number): void }): JSX.Element`
  - Lager nerifrån och upp enligt kommentaren sist i handoffens `timeline.ts`; testid `tl-track`, `tl-uncached`, `tl-seen`, `tl-ahead`, `tl-live-tick`, `tl-knob`.
  - Ändtexter: programskala = start- och sluttid (`HH:MM` i `locale`); cacheskala = cachens starttid och `Live`; `'none'` = tom vänster, `Live` höger. Testid `tl-from`, `tl-to`.
  - `focused`: spåret `trackHScrub`, pricken `knobFocus`, bubbla `tl-bubble` över pricken med klockslag och `formatLag(lag)` (bara klockslag när live).
  - `pending`: pricken pulserar och `aria-busy="true"` (första spolningen på Android).
  - `!tl.seekable`: ingen prick, `tl-seen` röd från `uncachedEnd` till `livePct` ritas inte; bara spår och live-streck.
  - `onSeekPct` anropas vid klick/drag (desktop, mobil); på TV skickas den inte.
  - Roten: `role="slider"`, `aria-valuenow` = `positionPct` avrundad, `aria-label` ur nyckeln `playerTimeline`.

- [ ] **Step 1: Skriv testerna:**
  - `'live: sedd del röd, ingen gul del'` — `tl-seen` bakgrund `P2.live`, `tl-ahead` bredd 0.
  - `'efter live: sedd del gul, blek del fram till live-strecket'` — `tl-seen` `P2.behind`; `tl-ahead` från positionPct till livePct.
  - `'cacheskala skriver Live till höger'`; `'programskala skriver start och slut'`.
  - `'fokus förstorar pricken och visar bubblan med eftersläpningen'` — knob 40 px på TV, bubblan innehåller `'−0:45'`.
  - `'utan cache: ingen prick, live-strecket står kvar'`.
  - `'väntläge märks'` — `aria-busy`.
  - `'klick på linjen ger procent'` (desktop) — klick vid 25 % av bredden → `onSeekPct(25)` (mocka `getBoundingClientRect`).
- [ ] **Step 2: Kör och se dem falla.**
- [ ] **Step 3: Skriv `timeline.tsx`.** Lägg nyckeln `playerTimeline` (`'Timeline'`) i `tv-strings.ts` på fem språk.
- [ ] **Step 4: Kör testerna** → PASS.
- [ ] **Step 5: Commit** — `"live-tv: tidslinjen som komponent"`

---

### Task 7: TV-kromens grundvy och växeln

**Files:**
- Create: `plugins/live-tv/runtime/tv/player2/title-block.tsx`, `control-row.tsx`, `next-block.tsx`, `chrome-tv.tsx`
- Modify: `plugins/live-tv/runtime/tv/tv-player-chrome.tsx` (bara `TvPlayerChrome`, raderna runt 40–46)
- Test: `plugins/live-tv/runtime/tv/player2/chrome-tv.test.tsx`

**Interfaces:**
- Consumes: `TvPlayerChromeProps` (`tv-player-chrome.tsx`); allt ur Task 1–6; `useChannelRecording`; `useTvText`; `timeshiftModel`.
- Produces:
  - `export function TvPlayerChromeTv(props: TvPlayerChromeProps): JSX.Element` (`chrome-tv.tsx`) — i den här uppgiften bara ritning ur givet läge; tangenterna kommer i Task 8. Tar för testbarhet en valfri prop `initialNav?: NavState`.
  - `export function TitleBlock({ channel, number, quality, programmeTitle, kind, minutesLeft, recording, surface }: …)` — logotypplatta 88 × 54, kanalrad 28 px (`6 · V Sport Premium`), `REC m:ss`-piller när `recording` (sekunder sedan start), titel 60 px på en rad med ellips, kvalitetsmärke + `kind · N min left` 27 px. Utan program: titeln är kanalnamnet och kanalraden utelämnas. Testid `p2-title`, `p2-channel`, `p2-rec`.
  - `export function ControlRow({ ids, focus, paused, behindLag, state, surface }: { ids: readonly ControlId[]; focus: ControlId | null; paused: boolean; behindLag: number; state: { recording: boolean; recordLocked: boolean; sleepLabel: string | null; pictureLabel: string; sourceLabel: string | null; matchCount: number | null }; surface: P2Surface })` — knappar 80 höga, radie 18, ikon 40, mellanrum 14; knappen i fokus är täckande vit och fäller ut sitt namn (padding 30); sömntimern visar tiden när den är på; `live`-knappen heter `Go live −0:15`; till höger `● LIVE` (röd) eller inget när man ligger efter. Varje knapp `data-p2-control="<id>"`, `aria-label`, `aria-pressed` för av/på. Roten `data-testid="p2-controls"`.
  - `export function NextBlock({ next, locale, hidden }: …)` — `Next 17:00` + titel, nere till höger ovanför linjen, `opacity 0` när `hidden` (spolning).
  - `export function controlIds(a: { behind: boolean; hasMatches: boolean; hasSources: boolean; hasAv: boolean; canRecord: boolean }): ControlId[]` (`control-row.tsx`) — ordning `pause, live?, channels, matches?, guide, av?, source?, record?, picture, sleep`.
- Växeln: `TvPlayerChrome` blir: telefon → `TvPlayerChromePhone` som i dag; annars en ny liten komponent `TvOrDesktopChrome` som läser `useTvMode()` och ritar `TvPlayerChromeTv` på TV, `TvPlayerChromeDesktop` annars.

Layout: roten `position: absolute; inset: 0`, `data-live-tv-tv-root=""`, `data-p2="tv"`, toning `P2_SCRIM.tv` över nedre delen, innehållet 96 px från sidorna och 56 px från nederkanten, radavstånd 30. Synligt när läget inte är `off`/`zap`; i `zap` visas bara zappkortet (mitt i bilden, vänsterställt på 96 px enligt `screenshots/tv-03-zappning.jpg`). Dagens överlägg som ritas ovanpå (reprismärke, måloverlay, statistik, skärm av, inspelningsfel) monteras som i `TvPlayerChromeDesktop`.

- [ ] **Step 1: Skriv testerna** (stubben för SDK:n ger `useTvMode` → true via befintlig testhjälp; se hur `tv-player-chrome.test.tsx` sätter TV-läget):
  - `'i TV-läget ritas den nya kromen, annars den gamla'` — `TvPlayerChrome` med TV-läge → `[data-p2="tv"]` finns; utan → finns inte.
  - `'titelblocket: kanalnummer och namn, städad titel, typ och tid kvar'`.
  - `'utan tablå är kanalnamnet rubriken'` — `p2-title` = kanalnamnet, ingen "No programme information".
  - `'knappraden har rätt ordning och bara knappen i fokus visar text'` — ids ur `controlIds`, fokus `'pause'` → texten `Pause` syns, övriga knappar har ingen synlig text.
  - `'efter live: Go live med eftersläpningen direkt efter Paus, LIVE-märket borta'`.
  - `'inspelning: REC-piller med tid och röd knapp'`.
  - `'Next göms medan tidslinjen har fokus'`.
  - `'minsta text är 23 px'` — alla textnoder under `[data-p2="tv"]` utom `[data-p2-logo]` har `font-size` ≥ 23.
  - `'controlIds utelämnar det som saknas'`.
- [ ] **Step 2: Kör och se dem falla.**
- [ ] **Step 3: Skriv delarna och växeln.** Nya textnycklar (fem språk): `playerMinLeft` (`'{n} min left'`), `playerNext` (`'Next'`), `playerGoLive` (`'Go live {lag}'`), `playerChannels`, `playerMatches`, `playerSource`, `playerPicture`, `playerNoSeek` (`'Rewind is off for this channel'`). Återanvänd befintliga för Pause/Play, Guide, Record, Sleep, Audio & subtitles.
- [ ] **Step 4: Kör de nya testerna och hela den gamla kromens tester** — `npx vitest run runtime/tv/player2 runtime/tv/tv-player-chrome.test.tsx runtime/tv/tv-player-chrome-controls.test.tsx runtime/tv/player-timeshift.test.tsx` → nya PASS. De gamla testerna som kör i TV-läge faller nu eftersom växeln byter krom: flytta dem inte, sätt dem att rendera `TvPlayerChromeDesktop` direkt (exportera den) med en rad kommentar om varför. Förväntat efter det: PASS.
- [ ] **Step 5: Commit** — `"live-tv: nya spelarens grundvy på TV bakom växeln"`

---

### Task 8: Tangenterna på TV

**Files:**
- Create: `plugins/live-tv/runtime/tv/player2/use-player-keys.ts`
- Modify: `plugins/live-tv/runtime/tv/player2/chrome-tv.tsx`
- Test: `plugins/live-tv/runtime/tv/player2/chrome-tv-keys.test.tsx`

**Interfaces:**
- Consumes: `navReduce`, `navReconcile`, `NavState`, `NavCtx`, `NavEffect` (Task 4); `useZap` (Task 5); `seekBy` (Task 2); `REMOTE_ACTION_EVENT`, `RemoteAction` (`runtime/tv/use-remote-keys.ts`, `remote-keys.ts`); `TV_HOLD_MS`, `getTvGlassMenu` (SDK).
- Produces: `export function usePlayerKeys(a: { enabled: boolean; ctx: NavCtx; onEffect(effect: NavEffect): void; onHoldOk(): void; hideMs: number }): { nav: NavState; setNav(next: NavState): void }`
  - Lyssnar på `keydown`/`keyup` i fångstfasen på `window`, som dagens krom (`tv-player-chrome.tsx:219-269`); `preventDefault` + `stopImmediatePropagation` för tangenter den tar. Tangentkarta: pilar, Enter/mellanslag = ok, Escape/Backspace/`GoBack`/`BrowserBack` = back, PageUp/`ChannelUp` = chUp, PageDown/`ChannelDown` = chDown.
  - `enabled` false (PIN-rutan öppen, glasmenyn öppen, textfält i fokus): tar inga tangenter.
  - OK: `keydown` startar en klocka på `TV_HOLD_MS`; går den ut i läge `controls` med fokus `'pause'` anropas `onHoldOk` och släppet ger inget tryck. I övriga lägen är OK ett vanligt tryck på `keydown`.
  - Hållen vänster/höger: högst ett `seek` per 250 ms. Hållen upp/ned: varje upprepning är ett `zap`-steg.
  - Fjärrens egna kommandon (`REMOTE_ACTION_EVENT`) behandlas som i dagens krom (`tv-player-chrome.tsx:273-296`): samma handlingar, men kanal upp/ned går genom `chUp`/`chDown`.
  - Gömning: i `controls` och `timeline` går läget till `off` efter `hideMs` utan tangent (0 = aldrig); i `panel`, `guide`, `av` göms inget.
  - `navReconcile` körs när `ctx` ändras.
- `chrome-tv.tsx` kopplar effekterna: `zap`/`zapCommit`/`zapCancel` → `useZap`; `seek` → `seekBy` + `controls.timeshift.onSeek(range.end − lag)`; `noSeek` → raden `playerNoSeek` i 2 s (`data-testid="p2-noseek"`); `playHere` → starta om pausad; `close` → `onClose`; `act`: `pause` → `onTogglePause`, `live` → `onGoLive` och starta om pausad, `record` → `rec.toggle`, `picture` → `onCycleAspect`, `sleep` → `sleep.onCycle`. `onHoldOk` öppnar dagens glasmeny med samma poster som `tv-player-chrome.tsx:298-314` plus Mute/Unmute; `playerMenuHidden` gäller. DOM-fokus sätts på kromens rot (`tabIndex -1`) när spelaren öppnas och efter att glasmenyn stängs.

- [ ] **Step 1: Skriv testerna** (riktiga `keydown` på `window`, fake timers):
  - `'OK visar kontrollerna med Paus i fokus; Back gömmer dem; Back igen stänger spelaren'`.
  - `'upp och ned zappar med kort och byter efter 0,8 s'` — `zap-card` syns, `onSwitchChannel` efter 800 ms.
  - `'vänster hoppar 30 s bakåt och öppnar tidslinjen'` — `onSeek` anropad med `range.end − 30`, linjen har fokus.
  - `'utan cache säger vänster varför och söker inte'` — `p2-noseek` syns, `onSeek` ej anropad.
  - `'höger i knappraden flyttar fokus, OK kör knappen'` — till `record`, OK → `rec.toggle`.
  - `'Go live söker till live och startar en pausad spelare'`.
  - `'hållen OK på Paus öppnar glasmenyn och pausar inte'`.
  - `'kontrollerna göms efter inställd tid, inte medan en panel är öppen'`.
  - `'PIN-rutan öppen: kromen tar inga tangenter och zappkortet är borta'`.
  - `'tangenter som kromen tar når inte andra lyssnare'` — en `keydown`-lyssnare på `window` i bubbelfasen anropas inte för pil upp.
  - `'CH ned zappar även med kontrollerna uppe'`.
- [ ] **Step 2: Kör och se dem falla.**
- [ ] **Step 3: Skriv `use-player-keys.ts` och koppla in i `chrome-tv.tsx`.**
- [ ] **Step 4: Kör `npx vitest run runtime/tv/player2`** → PASS.
- [ ] **Step 5: Commit** — `"live-tv: nya spelarens fjärrstyrning på TV"`

---

### Task 9: Panelen med Channels, Matches och Sources

**Files:**
- Create: `plugins/live-tv/runtime/tv/player2/side-panel.tsx`
- Modify: `plugins/live-tv/runtime/use-stream-fallback.ts`, `plugins/live-tv/runtime/tv/tv-player-types.ts`, `plugins/live-tv/runtime/live-tv-player.tsx` (lämna ut källorna), `plugins/live-tv/runtime/tv/player2/chrome-tv.tsx`
- Test: `plugins/live-tv/runtime/tv/player2/side-panel.test.tsx`, tillägg i `plugins/live-tv/runtime/use-stream-fallback.test.tsx`

**Interfaces:**
- Consumes: `favouriteRowChannels` (`player-chrome-parts.tsx`, exporteras redan); `matchesForPlayer`, `currentMatchSources` och övriga rena hjälpare i `runtime/sport/tv/player-sport.tsx`; `cleanChannelName`, `cleanProgrammeTitle` (Task 3); `progressOf`.
- Produces:
  - I `LiveTvPlayerControls`: `sources?: { items: { key: string; label: string; quality: string | null; current: boolean }[]; autoSwitched: boolean; onPick(key: string): void }` — byggd i `live-tv-player.tsx` ur matchens källor (när kanalen spelar en match) och annars reservkandidaterna; `useStreamFallback` får lämna ut `candidates` och `viaFallback`. Färre än två poster: fältet utelämnas.
  - `export function sourceButtonLabel(s: NonNullable<LiveTvPlayerControls['sources']>, quality: string | null): string` → `'FHD 1/4'`.
  - `export const PANEL_WINDOW = 9` (rader som ritas runt fokus)
  - `export function panelRows(a: { tab: PanelTab; channel: M3uChannel; tv: LiveTvPlayerTvProps; controls?: LiveTvPlayerControls; nowMs: number }): { count: number; playingRow: number; multiRows: number }` — det `NavCtx` behöver.
  - `export function SidePanel({ tab, tabs, row, col, channel, tv, controls, picked, nowMs }: …): JSX.Element` — vänster sida, 1044 bred, radie `0 36 36 0`, glasyta, flikrad överst (flikarna `data-p2-tab="<namn>"`), rader 100 höga med titel 30 och underrad 25. Fokusrad täckande vit, spelande rad täckande mörkblå, båda kan synas samtidigt. Channels: logotypplatta, städat namn, programtitel, minuter kvar och förloppslinje; utan tablå bara namnet. Matches: klockslag eller LIVE, städad titel, liga, multiview-knapp i kolumn 1 (markerad = `P2.selectedStrong`), sista raden `Watch N together` när minst två är markerade; inga matcher: en rad `No live matches right now`. Sources: namn och kvalitet, bock på den aktiva; ingen serveradress.
- `chrome-tv.tsx`: `pickRow` → Channels: `tv.onSwitchChannel`; Matches: `sport.onSwitchMatch`, eller sista raden: `sport.onOpenMultiview(keys)`; Sources: `controls.sources.onPick`. `markRow` växlar markering (högst fyra, bara `sport.isKnownChannel`). Knappen `matches` visar antalet livematcher (null utan sportdata), `source` visar `sourceButtonLabel`.

- [ ] **Step 1: Skriv testerna:**
  - `'Channels: favoriter först, spelande rad mörkblå, fokusrad vit'`.
  - `'20 000 kanaler: högst PANEL_WINDOW rader ritas och nowFor anropas bara för dem'` — `nowFor` som räknar anrop.
  - `'kanal utan tablå visar bara namnet'`.
  - `'Matches: höger markerar för multiview, Watch 2 together visas vid två'`.
  - `'inga livematcher: en tom rad, inget antal på knappen'`.
  - `'Sources: bock på den aktiva, ingen adress i texten'` — panelens text innehåller inte `http`.
  - `'sourceButtonLabel'` — tredje av fyra, FHD → `'FHD 3/4'`; kvalitet null → `'3/4'`.
  - `'en enda källa: controls.sources saknas'` (i `use-stream-fallback.test.tsx`/spelarens byggare).
  - `'appen bytte själv källa: autoSwitched sann och den nya markerad'`.
- [ ] **Step 2: Kör och se dem falla.**
- [ ] **Step 3: Skriv panelen och utlämningen av källorna.** Nycklar: `playerNoLiveMatches`, `playerWatchTogether` (`'Watch {n} together'`), flikarnas namn.
- [ ] **Step 4: Kör `npx vitest run runtime/tv/player2 runtime/use-stream-fallback.test.tsx runtime/sport/tv/player-sport.test.tsx`** → PASS.
- [ ] **Step 5: Commit** — `"live-tv: spelarens panel med kanaler, matcher och källor"`

---

### Task 10: Tablån

**Files:**
- Create: `plugins/live-tv/runtime/tv/player2/guide-sheet.tsx`
- Modify: `plugins/live-tv/runtime/tv/player2/chrome-tv.tsx`
- Test: `plugins/live-tv/runtime/tv/player2/guide-sheet.test.tsx`

**Interfaces:**
- Consumes: `useSchedules`, `sliceSchedule` (som `PlayerScheduleOverlay` i `player-chrome-parts.tsx:533`); `toggleReminder`, `isReminded`, `onRemindersChanged` (`runtime/reminders.ts`); `favouriteRowChannels`; `cleanProgrammeTitle`, `splitEpisode` (Task 3).
- Produces:
  - `export function guideChannels(channel: M3uChannel, tv: LiveTvPlayerTvProps): M3uChannel[]` — spelande kanal först, sedan `favouriteRowChannels` utan den, högst 8.
  - `export function GuideSheet({ channels, guideChannel, row, playingKey, tv, surface, onRows }: { …; onRows(count: number): void }): JSX.Element` — ark underifrån i full bredd, höjd 750, radie 36 upptill, glasyta; överst `Today` och kanalerna som chips (vald = vit när raden −1 har fokus, annars `P2.selected`); fem synliga rader à 120, listan rullar när fokus går förbi rad fyra (steg 124); rad: start–slut, titel 33, typ och avsnitt, beskrivning 26 klippt till en rad, längd, klocka när påminnelse är satt. Pågående program: mörkblått, tid kvar, förloppslinje längst ner. Annan kanal än den spelande: pågående rad visar `Watch channel`. Ingen tablå: `No programme information for this channel`.
- `chrome-tv.tsx`: `guideOk` → pågående program: `tv.onSwitchChannel(kanalen)` om den inte redan spelas, läge `off`; kommande: `toggleReminder`.

- [ ] **Step 1: Skriv testerna:**
  - `'pågående program är mörkblått med tid kvar och förlopp'`.
  - `'kommande program: OK sätter påminnelse och raden visar Reminder set'`.
  - `'att välja en annan kanal i tablån byter inte det som spelas'` — `guideChannel` 2 → `onSwitchChannel` ej anropad; raderna är den kanalens.
  - `'Watch channel på en annan kanals pågående program byter kanal'`.
  - `'fem rader syns; listan rullar när fokus passerar rad fyra'` — transform/scroll-förskjutning 124 vid rad 4.
  - `'kanal utan tablå säger det'`.
  - `'beskrivningen klipps till en rad på TV'`.
- [ ] **Step 2: Kör och se dem falla.**
- [ ] **Step 3: Skriv `guide-sheet.tsx` och koppla in.** Nycklar: `playerWatchChannel`, `playerNoGuideForChannel`, `playerToday`; `remindMe`/`reminderSet` finns.
- [ ] **Step 4: Kör `npx vitest run runtime/tv/player2`** → PASS.
- [ ] **Step 5: Commit** — `"live-tv: tablån i nya spelaren"`

---

### Task 11: Ljud och undertexter på TV

**Files:**
- Create: `plugins/live-tv/runtime/tv/player2/av-panel-tv.tsx`
- Modify: `plugins/live-tv/runtime/tv/player2/chrome-tv.tsx`
- Test: `plugins/live-tv/runtime/tv/player2/av-panel-tv.test.tsx`

**Interfaces:**
- Consumes: `LiveAv` (`runtime/use-live-av.ts`), `AUDIO_DELAY_STEP_MS` (`runtime/av-prefs.ts`); raderna och texterna som `PlayerAvPanel` (`runtime/tv/player-av-panel.tsx`) använder i dag (`avLoading`, `avOneAudio`, `avNoSubs`, `avSavedHere`, "apply to all").
- Produces:
  - `export function avRows(av: LiveAv): { kind: 'audio' | 'sub' | 'sync' | 'applyAll'; id: string; label: string; on: boolean }[]`
  - `export function AvPanelTv({ av, row, surface }: { av: LiveAv; row: number; surface: P2Surface }): JSX.Element` — mindre panel till höger (inte full höjd), glasyta, grupperna Audio, Subtitles, Audio sync; vald rad mörkblå, fokusrad vit; synkraden visar `◂ +50 ms ▸`; underst `Saved for this channel`; laddar: `Looking for tracks…`; inga spår: skriv det i stället för tom grupp.
- `chrome-tv.tsx`: `avPick` väljer spår eller "apply to all"; `avSync` → `av.setDelay(av.delayMs + delta)` inom gränserna; `avSyncReset` → 0. `NavCtx.avSyncRow` = synkradens index.

- [ ] **Step 1: Skriv testerna:** `'rader i ordning: ljudspår, undertexter, synk, använd för alla'`; `'vänster/höger på synkraden ändrar 50 ms, OK nollställer'` (via kromen); `'valt spår är mörkblått, fokus vitt'`; `'laddar och inga spår skrivs ut'`; `'säger att valet sparas för kanalen'`.
- [ ] **Step 2: Kör och se dem falla.**
- [ ] **Step 3: Skriv `av-panel-tv.tsx` och koppla in.**
- [ ] **Step 4: Kör `npx vitest run runtime/tv/player2 runtime/tv/player-av-panel.test.tsx`** → PASS.
- [ ] **Step 5: Commit** — `"live-tv: ljud och undertexter i nya spelaren på TV"`

---

### Task 12: Hela sviten, mätning på Mi Boxen och förhandsvisning

**Files:**
- Modify vid behov: `plugins/live-tv/runtime/tv/player2/tokens.ts` (oskärpa på TV), `docs/superpowers/specs/2026-12-27-live-player-redesign-design.md` (utfallet av mätningen)

- [ ] **Step 1: Kör hela sviten** — `npx vitest run` i `plugins/live-tv`. Expected: bara de två kända ligasidefelen. Kör `npx tsc --noEmit -p .` → inga fel i `runtime/tv/player2` eller ändrade filer.
- [ ] **Step 2: Lägg ut runtime som förhandsvisning på Mi Boxen** enligt minnet `lumio-plugin-preview-on-phone` (runtime-store via CDP, version = senast publicerade). Ingen APK, ingen publicering. Kräver att Jerry sagt till att TV:n får användas.
- [ ] **Step 3: Mät via CDP** att en knapp i raden är 80 × ≥80 px i scenen och att minsta text är ≥ 23 px (`getComputedStyle`). Expected: 80, ≥ 23. Avviker det: rätta måtten, inte testet.
- [ ] **Step 4: Mät panelen med och utan `backdrop-filter: blur(24px)`** (live-CSS): öppna/stäng fem gånger var, läs tiden mellan tangent och färdig bild med `performance.now()` i en `requestAnimationFrame`-kedja. Skillnad under 50 ms i median: slå på oskärpa i `glassSurface('tv')` och uppdatera testet i Task 1; annars lämna och skriv utfallet i specen.
- [ ] **Step 5: Gå igenom handoffens "Klart när" och specens tillägg på TV:n** med fjärren, punkt för punkt, och skriv upp det som inte håller. Kontrollera synläget (stor text, fet stil).
- [ ] **Step 6: Commit** av eventuella rättningar — `"live-tv: nya TV-spelaren mätt på Mi Box"`. Lämna över till Jerry för granskning innan del 2 planeras.
