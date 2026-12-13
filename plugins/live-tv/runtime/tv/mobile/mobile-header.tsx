import type { ComponentProps } from 'react'
import { MobileCloseButton as KitClose, MobileHeader as KitHeader } from '../../../../_shared/tv-kit/mobile/mobile-header'
import { useTvText } from '../tv-strings'

/** Live TV:s sidhuvud: kitets sidhuvud med Live TV:s egna etiketter. */
export function MobileCloseButton(props: Omit<ComponentProps<typeof KitClose>, 'closeLabel'>) {
  const { tt } = useTvText()
  return <KitClose {...props} closeLabel={tt('closeLiveTv')} />
}

export function MobileHeader(props: Omit<ComponentProps<typeof KitHeader>, 'closeLabel' | 'backLabel'>) {
  const { tt } = useTvText()
  return <KitHeader {...props} closeLabel={tt('closeLiveTv')} backLabel={tt('back')} />
}
