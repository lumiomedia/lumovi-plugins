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

/** Ikonknapparna i telefonens låtrad: tätt ihop, 32 px var, utan mellanrum. */
export const PHONE_ROW_ICON = 32

/**
 * STANDARDRADEN FÖR EN LÅT PÅ TELEFONEN (Jerry 2026-12-19, förhandsvisad steg
 * för steg på telefonen: "perfekt … ska vara standard på alla ställen där man
 * ser enkla låtar så här").
 *
 *   omslag | Titel (en rad, klipps med …)   ♥ ＋ ⋯
 *          | Album  2:48
 *
 * Omslaget (eller låtnumret) står i höjd med titeln. Titeln är en rad och
 * klipps, så raden aldrig växer av en lång titel. Ikonerna står tätt ihop
 * bredvid titeln. Albumraden ligger tätt under, med längden till höger om
 * albumnamnet; ett långt albumnamn klipps så längden alltid får plats.
 */
export function PhoneSongRow({ lead, title, sub, length, lengthTestId, mark, tools, titleColor }: {
  /** Omslaget, eller låtnumret på en albumsida. */ lead: ReactNode
  title: string; sub: string; length: string; lengthTestId: string
  /** Kömärket, framför längden. */ mark?: ReactNode
  tools: ReactNode; titleColor?: string
}) {
  return (
    <>
      <div style={{ flexShrink: 0, alignSelf: 'flex-start', marginTop: 2 }}>{lead}</div>
      <div style={{ flex: 1, minWidth: 0, alignSelf: 'flex-start' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <div style={{ flex: '1 1 0', minWidth: 0, fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...(titleColor ? { color: titleColor } : null) }}>{title}</div>
          {/* Negativ marginal: knapparnas träffyta får inte göra raden högre eller skjuta ut den till höger. */}
          <div style={{ flexShrink: 0, margin: '-6px -6px -6px 0' }}>{tools}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, marginTop: 1 }}>
          {sub ? <div style={{ flex: '0 1 auto', minWidth: 0, fontSize: 13, color: 'rgba(255,255,255,0.62)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</div> : null}
          <div data-testid={lengthTestId} style={{ flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'rgba(255,255,255,0.45)', fontVariantNumeric: 'tabular-nums' }}>{mark}{length}</div>
        </div>
      </div>
    </>
  )
}
