import type { BrowsePageProps } from '@/lib/plugin-sdk'
import { useMusicText } from '../music-strings'

export function MusicPage(_props: BrowsePageProps) {
  const { mt } = useMusicText()
  return <div data-testid="music-page">{mt('music')}</div>
}
