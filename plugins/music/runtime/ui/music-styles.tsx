/** Musikens egna keyframes (pluginets buntar får inga klasser ur appens Tailwind). */
export function MusicStyles() {
  return (
    <style data-music-styles="">{`
@keyframes lumio-music-eq { 0%, 100% { transform: scaleY(0.3) } 50% { transform: scaleY(1) } }
@keyframes lumio-music-sheet { from { transform: translateY(100%) } to { transform: none } }
@keyframes lumio-music-fade { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
[data-music-eq] span { display: inline-block; width: 3px; margin: 0 1px; height: 14px; border-radius: 2px; background: rgb(var(--accent-500)); transform-origin: bottom; animation: lumio-music-eq 0.9s ease-in-out infinite; }
[data-music-eq] span:nth-child(2) { animation-delay: 0.2s }
[data-music-eq] span:nth-child(3) { animation-delay: 0.4s }
[data-music-eq][data-paused] span { animation-play-state: paused }
[data-music-show-all] { transition: color 150ms ease; }
@media (hover: hover) { [data-music-show-all]:hover { color: #fff !important; } }
/* Radkortet har ingen hover-platta bakom texten: bilden lyfter och blänker i stället. */
[data-live-tv-tv-root] [data-music-card][data-f]:hover { background-image: none !important; }
/* Mixkorten är platta färgytor: hover ljusar dem inte med en platta. */
[data-live-tv-tv-root] [data-music-mix-flat][data-f]:hover { background-image: linear-gradient(rgba(255,255,255,0.05), rgba(255,255,255,0.05)) !important; }
/* Runda kort (radiostationer, Jerry 2026-12-18): fokusringen går runt den runda bilden, inte runt kortets fyrkant. */
:root:not([data-focus-source="pointer"]) [data-live-tv-tv-root]:not([data-lt-phone="1"]) [data-music-round][data-f]:is(:focus, [data-fcur="1"]),
[data-tv="1"] [data-music-round][data-f]:is(:focus, [data-fcur="1"]) { outline: none !important; box-shadow: none !important; }
:root:not([data-focus-source="pointer"]) [data-live-tv-tv-root]:not([data-lt-phone="1"]) [data-music-round][data-f]:is(:focus, [data-fcur="1"]) [data-music-round-art],
[data-tv="1"] [data-music-round][data-f]:is(:focus, [data-fcur="1"]) [data-music-round-art] { box-shadow: 0 0 0 3px rgb(var(--accent-500)), 0 0 24px color-mix(in srgb, rgb(var(--accent-500)) 45%, transparent) !important; }
/* Musikens KORT får ingen fokusram på TV (Jerry 2026-12-18: "vill inte ha ram", "gör ej större", "ta bort skuggan med").
   Bara korten — låtraderna behåller den blå ringen ("bättre"). Prefixet slår Live TV-ramens egen ring. VHS-korten: ingenting. */
:root:not([data-focus-source="pointer"]) [data-live-tv-tv-root]:not([data-lt-phone="1"]) [data-f][data-music-card]:is(:focus, [data-fcur="1"]),
[data-music-root] [data-f][data-music-card]:is(:focus, [data-fcur="1"]) { outline: none !important; box-shadow: none !important; transition: box-shadow 160ms ease !important; }
:root[data-vhs]:not([data-vhs="off"]) [data-live-tv-tv-root] [data-music-card][data-f]:has(.vhs-box):is(:focus, [data-fcur="1"]),
:root[data-vhs]:not([data-vhs="off"]) [data-music-root] [data-f]:has(.vhs-box):is(:focus, [data-fcur="1"]) { box-shadow: none !important; }
/* Mixkortens fokus INUTI kortet: biljetthacken är en mask, och masken klipper bort allt utanför kortet — också fokusramen och skenet,
   så kortet fick ingen markering på TV (Jerry 2026-12-17). Samma ram, dragen innanför kanten. */
:root:not([data-focus-source="pointer"]) [data-live-tv-tv-root]:not([data-lt-phone="1"]) [data-music-mix-flat][data-f]:focus,
:root:not([data-focus-source="pointer"]) [data-live-tv-tv-root]:not([data-lt-phone="1"]) [data-music-mix-flat][data-f][data-fcur="1"],
[data-tv="1"] [data-music-mix-flat][data-f]:focus,
[data-tv="1"] [data-music-mix-flat][data-f][data-fcur="1"] { outline: 3px solid rgb(var(--accent-500)) !important; outline-offset: -3px !important; box-shadow: inset 0 0 22px color-mix(in srgb, rgb(var(--accent-500)) 40%, transparent) !important; }
/*
  SYNLÄGET (appens stora text på telefon, <html data-large-text>). Appen zoomar
  redan hela sidan ett stycke; resten av textskalan ligger i --lt-text.
  Musikens telefonmått står i äkta px och följer inte den av sig själva, så
  telefonens sida zoomas med just den resten: texten OCH knapparna växer, och
  layouten flödar om (zoom, inte transform). TV och skrivbord berörs inte.
*/
:root[data-large-text]:not([data-tv=1]) [data-music-root][data-lt-phone="1"],
:root[data-large-text]:not([data-tv=1]) [data-music-vision] { zoom: var(--lt-text, 1); }
/*
  KORTENS ANIMERING (Jerry 2026-12-15: "VHS-val, fast mer vinylaktigt"). Valet
  bärs av varje kort (data-fx, se card-fx.ts): "vinyl" låter en skiva glida ut ur
  omslaget och snurra vid hover/fokus; "off" stänger också appens blänk.
  Skivan flyttas med transform (kompositorn) och finns inte alls i de andra lägena.
*/
[data-music-vinyl] { display: none; }
[data-music-card][data-fx="vinyl"] [data-music-vinyl] {
  display: block; position: absolute; top: 3%; bottom: 3%; left: 3%; aspect-ratio: 1; border-radius: 50%; pointer-events: none; z-index: 0;
  background:
    conic-gradient(from 20deg, transparent 0 38deg, rgba(255,255,255,0.13) 55deg, transparent 72deg 198deg, rgba(255,255,255,0.09) 215deg, transparent 232deg),
    radial-gradient(circle, #0b0b0d 0 2.2%, rgb(var(--accent-500)) 2.8% 17%, #0b0b0d 17.6% 19%, transparent 19.6%),
    repeating-radial-gradient(circle, #1a1a1e 0 1.2px, #0a0a0c 1.2px 2.6px);
  box-shadow: 0 6px 18px rgba(0,0,0,0.55);
  transition: transform 520ms cubic-bezier(0.2, 0.7, 0.2, 1);
}
[data-music-card][data-fx="vinyl"] { position: relative; }
[data-music-card][data-fx="vinyl"] [data-music-card-art] { z-index: 1; }
@media (hover: hover) {
  :root:not([data-tv="1"]):not([data-input="touch"]) [data-music-card][data-fx="vinyl"]:hover { z-index: 2; }
  :root:not([data-tv="1"]):not([data-input="touch"]) [data-music-card][data-fx="vinyl"]:hover [data-music-vinyl] { transform: translateX(40%) rotate(140deg); }
}
/* Långtryck på pekskärm (data-fx-on, se card-fx.ts) gör detsamma som hover. */
[data-music-card][data-fx="vinyl"][data-fx-on="1"] { z-index: 2; }
[data-music-card][data-fx="vinyl"][data-fx-on="1"] [data-music-vinyl] { transform: translateX(40%) rotate(140deg); }
[data-music-card][data-fx="expand"][data-fx-on="1"] [data-music-expand] { max-width: var(--music-expand-w); opacity: 1; }
[data-music-card][data-fx="expand"][data-fx-on="1"] [data-music-expand-shell] { background-color: rgba(28,30,33,0.72); -webkit-backdrop-filter: blur(26px) saturate(150%); backdrop-filter: blur(26px) saturate(150%); box-shadow: 0 0 0 1px rgba(255,255,255,0.14), 0 18px 44px rgba(0,0,0,0.5); }
[data-tv="1"] [data-music-card][data-fx="vinyl"]:is([data-f]:focus, [data-f][data-fcur="1"]) { z-index: 2; }
[data-tv="1"] [data-music-card][data-fx="vinyl"]:is([data-f]:focus, [data-f][data-fcur="1"]) [data-music-vinyl] { transform: translateX(40%) rotate(140deg); transition-delay: 120ms; }
:root[data-reduce-motion='1'] [data-music-vinyl], :root[data-perf='1'] [data-music-vinyl] { display: none !important; }
/* COVERFLOW PÅ TV: ingen blå ram runt hela raden (Jerry 2026-12-17: "vill ej ha blå markering på coverflow, hellre nån form av glow på mittenalbumet").
   Appens generella ring på [data-f] tas bort här; albumet i mitten får en ljus kant och ett sken. Skenet är litet: raden klipper (overflow) åtta pixlar ovanför och under. */
[data-tv="1"] [data-testid="music-flow"][data-f]:focus,
[data-tv="1"] [data-testid="music-flow"][data-f][data-fcur="1"],
:root:not([data-focus-source="pointer"]) [data-live-tv-tv-root]:not([data-lt-phone="1"]) [data-testid="music-flow"][data-f]:focus,
:root:not([data-focus-source="pointer"]) [data-live-tv-tv-root]:not([data-lt-phone="1"]) [data-testid="music-flow"][data-f][data-fcur="1"] { box-shadow: none !important; outline: none !important; }
[data-tv="1"] [data-testid="music-flow"]:is(:focus, [data-fcur="1"]) [data-testid="music-flow-centre"] { box-shadow: 0 0 0 3px rgba(255,255,255,0.9), 0 0 14px 2px rgba(255,255,255,0.45); transition: box-shadow 180ms ease; }
[data-music-card]:is([data-fx="off"], [data-fx="expand"]) .poster-card-radius::before { content: none !important; animation: none !important; }
/*
  EXPANDERA: kortet fälls ut åt höger. Omslaget behåller sin storlek; en
  glasyta med albumets uppgifter och en Spela-knapp växer fram bredvid.
  Bredden animeras (kortet ska knuffa grannarna åt sidan, som appens
  expanderade kort), med en kort fördröjning så raden inte fladdrar när
  pekaren bara passerar. TV: vid fokus, utan oskärpa (Mi Box).
*/
/* Panelen är så bred som sin text, högst --music-expand-w (Jerry 2026-12-16: "behöver inte expandera mer än vad infon är"). max-width animeras, eftersom bredden själv är innehållets. */
[data-music-expand] { max-width: 0; opacity: 0; overflow: hidden; flex-shrink: 0; transition: max-width 340ms cubic-bezier(0.2, 0.7, 0.2, 1), opacity 180ms ease; }
[data-music-expand-shell] { transition: background-color 240ms ease, box-shadow 240ms ease; }
@media (hover: hover) {
  :root:not([data-tv="1"]):not([data-input="touch"]) [data-music-card][data-fx="expand"]:hover [data-music-expand] { max-width: var(--music-expand-w); opacity: 1; transition-delay: 320ms, 420ms; }
  :root:not([data-tv="1"]):not([data-input="touch"]) [data-music-card][data-fx="expand"]:hover [data-music-expand-shell] { background-color: rgba(28,30,33,0.55); -webkit-backdrop-filter: blur(26px) saturate(150%); backdrop-filter: blur(26px) saturate(150%); box-shadow: 0 0 0 1px rgba(255,255,255,0.14), 0 24px 60px rgba(0,0,0,0.5); transition-delay: 320ms; }
  :root:not([data-tv="1"]):not([data-input="touch"]) [data-music-card][data-fx="expand"]:hover { transform: none; }
}
[data-tv="1"] [data-music-card][data-fx="expand"]:is([data-f]:focus, [data-f][data-fcur="1"]) [data-music-expand] { max-width: var(--music-expand-w); opacity: 1; transition-delay: 200ms, 300ms; }
[data-tv="1"] [data-music-card][data-fx="expand"]:is([data-f]:focus, [data-f][data-fcur="1"]) [data-music-expand-shell] { background-color: rgba(30,31,36,0.96); box-shadow: 0 0 0 1px rgba(255,255,255,0.14); }
:root[data-reduce-motion='1'] [data-music-expand], :root[data-perf='1'] [data-music-expand] { transition: none; }
/* Radkortet lyfter och bilden zoomar vid hover, som appens radkort (hover:-translate-y-1, group-hover:scale-[1.04]). */
[data-music-card] { transition: transform 300ms ease; }
[data-music-card] [data-music-card-art] img { transition: transform 500ms ease; }
@media (hover: hover) {
  :root:not([data-tv="1"]):not([data-input="touch"]) [data-music-card]:hover { transform: translateY(-4px); }
  :root:not([data-tv="1"]):not([data-input="touch"]) [data-music-card]:hover [data-music-card-art] img { transform: scale(1.04); }
}
:root[data-reduce-motion='1'] [data-music-card], :root[data-reduce-motion='1'] [data-music-card] img { transition: none; transform: none !important; }
@media (hover: hover) { [data-music-menu-item][aria-selected="false"]:hover { background: #fcfcff14; color: #fff !important; } }
[data-music-menu-item]:focus-visible { outline: 2px solid rgb(var(--accent-500)); outline-offset: -2px; }
/* Volymreglaget: tunn skena, vit knopp, fylld del i vitt (som tidslinjen). */
[data-music-range] { -webkit-appearance: none; appearance: none; height: 16px; margin: 0; padding: 0; background: transparent; cursor: pointer; outline-offset: 4px; }
[data-music-range]::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(to right, #fff 0 var(--v, 100%), rgba(255,255,255,0.22) var(--v, 100%) 100%); }
[data-music-range]::-webkit-slider-thumb { -webkit-appearance: none; width: 12px; height: 12px; margin-top: -4px; border-radius: 50%; background: #fff; border: 0; box-shadow: 0 1px 4px rgba(0,0,0,0.5); }
[data-music-range]::-moz-range-track { height: 4px; border-radius: 2px; background: rgba(255,255,255,0.22); }
[data-music-range]::-moz-range-progress { height: 4px; border-radius: 2px; background: #fff; }
[data-music-range]::-moz-range-thumb { width: 12px; height: 12px; border-radius: 50%; background: #fff; border: 0; }
@media (prefers-reduced-motion: reduce) { [data-music-eq] span { animation: none; transform: scaleY(0.7) } }
`}</style>
  )
}

export function Equalizer({ playing }: { playing: boolean }) {
  return (
    <span data-music-eq="" data-paused={playing ? undefined : ''} aria-hidden="true">
      <span /><span /><span />
    </span>
  )
}
