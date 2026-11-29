'use client'

import { useEffect, useState } from 'react'
import { LtBtn, LtNote, LtRows, LtTextRow, UI, useLtScale } from './settings-ui'
import { useHubText } from './hub-strings'
import { EPG_WATCH_MIN_QUERY, addEpgWatch, epgWatchAction, getEpgWatches, onEpgWatchesChanged, removeEpgWatch, setEpgWatchAction, type EpgWatch, type EpgWatchAction } from './epg-watches'
import { openSupporterSettings, useFeatureLocked } from './supporter'

/** Sökorden, levande: ändras de på en annan yta (TV-menyn, en annan enhet) ritas listan om. */
export function useEpgWatches(): EpgWatch[] {
  const [list, setList] = useState<EpgWatch[]>(() => getEpgWatches())
  useEffect(() => {
    const sync = () => setList(getEpgWatches())
    sync()
    return onEpgWatchesChanged(sync)
  }, [])
  return list
}

/** Bevaka i tablån — skrivbordet och telefonen (Lt-primitiverna). TV:n har egna rader i tv-settings-views.tsx. */
/** Valets etiketter, delade med TV-ytorna. */
export function epgWatchActionLabel(h: ReturnType<typeof useHubText>['h'], action: EpgWatchAction): string {
  return action === 'record' ? h('epgWatchActionRecord') : action === 'both' ? h('epgWatchActionBoth') : h('epgWatchActionRemind')
}

const ACTION_ORDER: EpgWatchAction[] = ['remind', 'record', 'both']

export function EpgWatchesCard() {
  const { px } = useLtScale()
  const { h } = useHubText()
  const watches = useEpgWatches()
  // Inspelning är Plus; låst öppnar valet supporterinställningarna i stället.
  const recordLocked = useFeatureLocked('liveTvRecording')
  const choose = (watch: EpgWatch, action: EpgWatchAction) => {
    if (action !== 'remind' && recordLocked) {
      openSupporterSettings()
      return
    }
    setEpgWatchAction(watch.id, action)
  }
  const [draft, setDraft] = useState('')
  const add = () => {
    if (draft.trim().length < EPG_WATCH_MIN_QUERY) return
    addEpgWatch(draft)
    setDraft('')
  }
  return (
    <div data-testid="lt-epg-watches">
      <LtNote>{h('epgWatchesHint')}</LtNote>
      <LtRows>
        <LtTextRow
          first
          label={h('epgWatchAddLabel')}
          value={draft}
          onChange={setDraft}
          placeholder={h('epgWatchPlaceholder')}
          fieldWidth={220}
          button={h('epgWatchAdd')}
          onButton={add}
          buttonDisabled={draft.trim().length < EPG_WATCH_MIN_QUERY}
          testId="lt-epg-watch-add"
        />
        {watches.map((watch) => (
          <div
            key={watch.id}
            data-testid={`lt-epg-watch-${watch.id}`}
            style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px', borderTop: `1px solid ${UI.lineSoft}`, padding: '12px 0' }}
          >
            <p style={{ margin: 0, flex: '1 1 10rem', minWidth: 0, fontSize: px(13.5), color: UI.text, overflowWrap: 'anywhere' }}>{watch.query}</p>
            <div role="group" aria-label={h('epgWatchActionFor', { query: watch.query })} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {ACTION_ORDER.map((action) => (
                <LtBtn
                  key={action}
                  testId={`lt-epg-watch-action-${watch.id}-${action}`}
                  active={epgWatchAction(watch) === action}
                  onClick={() => choose(watch, action)}
                >
                  {epgWatchActionLabel(h, action)}
                </LtBtn>
              ))}
            </div>
            <LtBtn onClick={() => removeEpgWatch(watch.id)} testId={`lt-epg-watch-remove-${watch.id}`}>{h('epgWatchRemove')}</LtBtn>
          </div>
        ))}
      </LtRows>
    </div>
  )
}
