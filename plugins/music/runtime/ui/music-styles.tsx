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
/* Radkortet lyfter och bilden zoomar vid hover, som appens radkort (hover:-translate-y-1, group-hover:scale-[1.04]). */
[data-music-card] { transition: transform 300ms ease; }
[data-music-card] [data-music-card-art] img { transition: transform 500ms ease; }
@media (hover: hover) {
  :root:not([data-tv="1"]):not([data-input="touch"]) [data-music-card]:hover { transform: translateY(-4px); }
  :root:not([data-tv="1"]):not([data-input="touch"]) [data-music-card]:hover [data-music-card-art] img { transform: scale(1.04); }
}
:root[data-reduce-motion='1'] [data-music-card], :root[data-reduce-motion='1'] [data-music-card] img { transition: none; transform: none !important; }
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
