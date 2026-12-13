import { MobileSheet as KitSheet, type MobileSheetProps as KitProps } from '../../../../_shared/tv-kit/mobile/mobile-sheet'
import { useTvText } from '../tv-strings'

/** Live TV:s ark: kitets ark med Live TV:s egen Avbryt-text. */
export type MobileSheetProps = Omit<KitProps, 'cancelLabel'>

export function MobileSheet(props: MobileSheetProps) {
  const { tt } = useTvText()
  return <KitSheet {...props} cancelLabel={tt('cancel')} />
}
