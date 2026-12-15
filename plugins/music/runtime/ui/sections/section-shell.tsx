import type { ReactNode } from 'react'
import type { Album, Playlist } from '../../model'
import { pagePad, type Platform } from '../cover'
import { usePageFill } from '../page-fill'
import { HomeTop } from '../music-home'
import { useMusicFrameActive } from '../music-nav'

/** Det varje sida i musikens meny får av sidan. */
export interface SectionProps {
  platform: Platform
  openAlbum(a: Album): void
  openPlaylist(p: Playlist): void
  openSources(): void
  pushLayer: (close: () => void) => () => void
}

/** Sidans ram: samma luft och rubrik som musikhemmet. */
/** `underBack`: sidan är ett lager med den svävande Tillbaka-knappen (mus och
 *  pekskärm), så rubriken börjar under den. TV har fjärrens Bakåt. */
export function SectionPage({ id, title, sub, platform, actions, underBack, children }: { id: string; title: string; sub?: string; platform: Platform; actions?: ReactNode; underBack?: boolean; children: ReactNode }) {
  const fill = usePageFill()
  const phone = platform === 'phone'
  // Skrivbordet med musikens egen meny har ingen svävande Tillbaka-knapp att gå under.
  const framed = useMusicFrameActive()
  const backPad = underBack && platform !== 'tv' && !(platform === 'desktop' && framed)
  return (
    <div data-testid={`music-section-${id}`} style={{ padding: phone ? '0 16px 24px' : pagePad(platform, fill), display: 'flex', flexDirection: 'column', gap: phone ? 18 : platform === 'tv' ? 28 : 20, flex: '1 0 auto', boxSizing: 'border-box', ...(backPad ? { paddingTop: phone ? 64 : 80 } : {}) }}>
      <HomeTop title={title} sub={sub} phone={phone}>{actions}</HomeTop>
      {children}
    </div>
  )
}

/** En dämpad rad när sidan inte har något att visa. */
export function EmptyNote({ testId, text, platform }: { testId: string; text: string; platform: Platform }) {
  return <div data-testid={testId} style={{ color: 'rgba(243,244,248,0.55)', fontSize: platform === 'tv' ? 21 : platform === 'phone' ? 15 : 14, lineHeight: 1.4, maxWidth: 640 }}>{text}</div>
}
