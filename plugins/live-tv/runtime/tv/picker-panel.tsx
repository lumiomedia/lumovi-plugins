import type { ComponentProps } from 'react'
import { PickerPanel as KitPicker } from '../../../_shared/tv-kit/picker-panel'
import { useTvText } from './tv-strings'

export { Check } from '../../../_shared/tv-kit/picker-panel'

/** Live TV:s väljarpanel: kitets panel med Live TV:s Klar-text. */
export function PickerPanel(props: Omit<ComponentProps<typeof KitPicker>, 'doneLabel'>) {
  const { tt } = useTvText()
  return <KitPicker {...props} doneLabel={tt('done')} />
}
