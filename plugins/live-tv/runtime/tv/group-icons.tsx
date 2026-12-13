'use client'

import type { JSX, ReactNode } from 'react'

/**
 * Ikoner på grupperna: gissade ur gruppnamnet (flera språk). Ritade som SVG —
 * aldrig emoji, som blir tomma rutor på TV-boxar utan färgtypsnitt (Mi Box).
 */
export type GroupIconKind = 'sport' | 'news' | 'kids' | 'movies' | 'music' | 'docs' | 'favs' | 'catchup'

const RULES: Array<[GroupIconKind, RegExp]> = [
  ['kids', /kids|barn|kinder|enfant|infantil|children|cartoon|junior|disney|nick/],
  ['sport', /sport|football|fotboll|soccer|f[uú]tbol|calcio|deporte|golf|tennis|rugby|cricket|racing|motor|formula|boxing|ufc|wwe|dazn|espn|(^|[^a-z])(nfl|nba|nhl|mlb|f1|ppv)([^a-z]|$)/],
  ['news', /news|nyhet|nachricht|actualit|noticia|notizie|(^|[^a-z])info([^a-z]|$)/],
  ['docs', /docu|dokument|nature|natur|discovery|history|natgeo|geographic|science|wissen/],
  ['music', /music|musik|musique|m[uú]sica|radio|(^|[^a-z])mtv([^a-z]|$)/],
  ['movies', /movie|film|cinema|kino|cine|pel[ií]cula|vod/],
]

export function groupIconKind(name: string | null | undefined): GroupIconKind | null {
  if (!name) return null
  const lower = name.toLowerCase()
  for (const [kind, re] of RULES) if (re.test(lower)) return kind
  return null
}

const PATHS: Record<GroupIconKind, ReactNode> = {
  sport: <><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8" /></>,
  news: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 9h6M7 13h10M7 16h10" /></>,
  kids: <path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z" strokeLinejoin="round" />,
  movies: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>,
  music: <><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></>,
  docs: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  favs: <path d="M12 21s-7-4.6-9.3-9A5.2 5.2 0 0 1 12 6.4 5.2 5.2 0 0 1 21.3 12C19 16.4 12 21 12 21z" />,
  catchup: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
}

export function GroupIcon({ kind, size }: { kind: GroupIconKind; size: number }): JSX.Element {
  return (
    <svg data-testid={`group-icon-${kind}`} aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" style={{ flexShrink: 0, opacity: 0.8 }}>
      {PATHS[kind]}
    </svg>
  )
}
