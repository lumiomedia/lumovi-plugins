'use client'

import { isFeatureLocked } from '../supporter'
import { showPlusLocked } from '../tv/plus-lock'
import { setFollowRecord, type SportFollow } from './sport-store'
import type { SportCtx } from './sport-ctx'

/**
 * "Spela in matcher" för en följning (auto-record.ts). Inspelning är Plus:
 * låst visar förklaringen i stället. Sportläget självt är redan upplåst här.
 */
export function toggleFollowRecord(ctx: Pick<SportCtx, 'tt' | 'locale' | 'nav'>, follow: SportFollow, name: string = follow.name): void {
  const on = follow.record !== true
  // Bara PÅslag kräver Plus — av ska alltid gå, även när Plus fallit bort.
  if (on && isFeatureLocked('liveTvRecording')) {
    showPlusLocked(ctx.locale, 'liveTvRecording')
    return
  }
  setFollowRecord(follow, on)
  ctx.nav.toast(ctx.tt(on ? 'sportRecordOn' : 'sportRecordOff', { name }))
}
