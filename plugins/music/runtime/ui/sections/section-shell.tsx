import type { ReactNode } from 'react'
import type { Album, Playlist } from '../../model'
import { pagePad, type Platform } from '../cover'
import { usePageFill } from '../page-fill'
import { HomeTop } from '../music-home'

/** Det varje sida i musikens meny får av sidan. */
export interface SectionProps {
  platform: Platform
  openAlbum(a: Album): void
  openPlaylist(p: Playlist): void
  openSources(): void
  pushLayer: (close: () => void) => () => void
}

/** Sidans ram: samma luft och rubrik som musikhemmet. */
export function SectionPage({ id, title, sub, platform, actions, children }: { id: string; title: string; sub?: string; platform: Platform; actions?: ReactNode; children: ReactNode }) {
  const fill = usePageFill()
  const phone = platform === 'phone'
  return (
    <div data-testid={`music-section-${id}`} style={{ padding: phone ? '0 16px 24px' : pagePad(platform, fill), display: 'flex', flexDirection: 'column', gap: phone ? 18 : 28, flex: '1 0 auto', boxSizing: 'border-box' }}>
      <HomeTop title={title} sub={sub} phone={phone}>{actions}</HomeTop>
      {children}
    </div>
  )
}

/** En dämpad rad när sidan inte har något att visa. */
export function EmptyNote({ testId, text, platform }: { testId: string; text: string; platform: Platform }) {
  return <div data-testid={testId} style={{ color: 'rgba(243,244,248,0.55)', fontSize: platform === 'tv' ? 21 : platform === 'phone' ? 15 : 18, lineHeight: 1.4, maxWidth: 640 }}>{text}</div>
}
