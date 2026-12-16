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
  bor på sidans rot (data-music-card-fx): "vinyl" låter en skiva glida ut ur
  omslaget och snurra vid hover/fokus; "off" stänger också appens blänk.
  Skivan flyttas med transform (kompositorn) och finns inte alls i de andra lägena.
*/
[data-music-vinyl] { display: none; }
[data-music-card-fx="vinyl"] [data-music-vinyl] {
  display: block; position: absolute; top: 3%; bottom: 3%; left: 3%; aspect-ratio: 1; border-radius: 50%; pointer-events: none; z-index: 0;
  background:
    conic-gradient(from 20deg, transparent 0 38deg, rgba(255,255,255,0.13) 55deg, transparent 72deg 198deg, rgba(255,255,255,0.09) 215deg, transparent 232deg),
    radial-gradient(circle, #0b0b0d 0 2.2%, rgb(var(--accent-500)) 2.8% 17%, #0b0b0d 17.6% 19%, transparent 19.6%),
    repeating-radial-gradient(circle, #1a1a1e 0 1.2px, #0a0a0c 1.2px 2.6px);
  box-shadow: 0 6px 18px rgba(0,0,0,0.55);
  transition: transform 520ms cubic-bezier(0.2, 0.7, 0.2, 1);
}
[data-music-card-fx="vinyl"] [data-music-card] { position: relative; }
[data-music-card-fx="vinyl"] [data-music-card-art] { z-index: 1; }
@media (hover: hover) {
  :root:not([data-tv="1"]):not([data-input="touch"]) [data-music-card-fx="vinyl"] [data-music-card]:hover { z-index: 2; }
  :root:not([data-tv="1"]):not([data-input="touch"]) [data-music-card-fx="vinyl"] [data-music-card]:hover [data-music-vinyl] { transform: translateX(40%) rotate(140deg); }
}
[data-tv="1"] [data-music-card-fx="vinyl"] [data-music-card]:is([data-f]:focus, [data-f][data-fcur="1"]) { z-index: 2; }
[data-tv="1"] [data-music-card-fx="vinyl"] [data-music-card]:is([data-f]:focus, [data-f][data-fcur="1"]) [data-music-vinyl] { transform: translateX(40%) rotate(140deg); transition-delay: 120ms; }
:root[data-reduce-motion='1'] [data-music-vinyl], :root[data-perf='1'] [data-music-vinyl] { display: none !important; }
[data-music-card-fx="off"] [data-music-card] .poster-card-radius::before { content: none !important; animation: none !important; }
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
