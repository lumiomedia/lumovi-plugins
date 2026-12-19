import type { ReactNode } from 'react'

/**
 * LÅTRADEN PÅ TELEFONEN ÄR EN GLASPLATTA (Jerry 2026-12-19, förhandsvisat i
 * sökresultatet på telefonen): varje låt sitt eget block med lite mellanrum.
 * Hela raden bär glaset. Ikonknapparna i raden gör det inte: med varsin platta
 * och luft knuffade de texten. Ingen oskärpa — en lista har hundratals rader.
 * Ett mått för sök, Songs och albumsidan.
 */
export const PHONE_ROW_GLASS = { background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.10)', borderRadius: 14 } as const
export const PHONE_ROW_GAP = 8

/**
 * OMSLAGET I LINJE MED TITELN, LÄNGDEN UNDER OMSLAGET (Jerry 2026-12-19,
 * förhandsvisat på telefonen). Med längden i en egen kolumn mellan texten och
 * ikonerna blev titeln trång och radbröts; under omslaget tar den ingen bredd
 * från texten. Kolumnen börjar vid radens överkant, så omslaget står i höjd
 * med titeln också när texten blir flera rader.
 */
export function PhoneCoverColumn({ cover, length, testId, mark }: { cover: ReactNode; length: string; testId: string; /** Kömärket, framför längden. */ mark?: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, flexShrink: 0, alignSelf: 'flex-start', marginTop: 2 }}>
      {cover}
      <div data-testid={testId} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'rgba(255,255,255,0.62)', fontVariantNumeric: 'tabular-nums' }}>{mark}{length}</div>
    </div>
  )
}

/**
 * TITELN ÖVER HELA BREDDEN, IKONERNA PÅ RADEN UNDER (Jerry 2026-12-19,
 * förhandsvisat på telefonen: "låt titeln gå hela vägen ut till höger, dvs
 * ovanför ikonerna"). Bredvid ikonerna fick titeln en dryg tredjedel av raden
 * och radbröts mitt i ord. Nu: omslaget med längden till vänster; till höger
 * titeln i höjd med omslagets överkant, och under den albumraden och ikonerna.
 */
export function PhoneSongRow({ cover, length, lengthTestId, mark, title, sub, tools, titleColor }: {
  cover: ReactNode; length: string; lengthTestId: string; mark?: ReactNode
  title: string; sub: string; tools: ReactNode; titleColor?: string
}) {
  return (
    <>
      <PhoneCoverColumn cover={cover} length={length} testId={lengthTestId} mark={mark} />
      <div style={{ flex: 1, minWidth: 0, alignSelf: 'flex-start' }}>
        <div style={{ fontSize: 15, fontWeight: 600, overflowWrap: 'anywhere', lineHeight: 1.25, marginTop: 2, ...(titleColor ? { color: titleColor } : null) }}>{title}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <div style={{ flex: '1 1 0', minWidth: 0, fontSize: 13, color: 'rgba(255,255,255,0.62)', overflowWrap: 'anywhere' }}>{sub}</div>
          {tools}
        </div>
      </div>
    </>
  )
}
