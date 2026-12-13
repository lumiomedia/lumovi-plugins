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
