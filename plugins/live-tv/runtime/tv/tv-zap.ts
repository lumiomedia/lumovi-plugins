import type { M3uChannel } from '../live-tv-data'

type NumberOf = (channel: M3uChannel) => number | null

/**
 * Nummertangent → kanal: ett eget kanalnummer först, sedan favoriter 1–N,
 * därefter listnumret. Med `numberOf` slås numret upp — listan kan visas
 * sorterad (channel-sort.ts) och då är platsen inte numret.
 */
export function resolveZap(
  digits: string,
  favourites: M3uChannel[],
  channels: M3uChannel[],
  opts?: { numberOf?: NumberOf; ownNumberOf?: NumberOf },
): M3uChannel | null {
  const n = Number.parseInt(digits, 10)
  if (!Number.isFinite(n) || n <= 0) return null
  const ownNumberOf = opts?.ownNumberOf
  if (ownNumberOf) {
    const own = channels.find((channel) => ownNumberOf(channel) === n)
    if (own) return own
  }
  if (n <= favourites.length) return favourites[n - 1] ?? null
  const numberOf = opts?.numberOf
  if (numberOf) return channels.find((channel) => numberOf(channel) === n) ?? null
  return channels[n - 1] ?? null
}

export const ZAP_MAX_DIGITS = 4

export function createZapBuffer(opts: { timeoutMs: number; onCommit: (digits: string) => void; onChange: (digits: string) => void }) {
  let digits = ''
  let timer: number | null = null
  const clearTimer = () => {
    if (timer !== null) window.clearTimeout(timer)
    timer = null
  }
  const commit = () => {
    clearTimer()
    if (!digits) return
    const value = digits
    digits = ''
    opts.onChange('')
    opts.onCommit(value)
  }
  return {
    push(digit: string) {
      if (!/^[0-9]$/.test(digit)) return
      if (digits.length >= ZAP_MAX_DIGITS) return
      digits += digit
      opts.onChange(digits)
      clearTimer()
      timer = window.setTimeout(commit, opts.timeoutMs)
    },
    commit,
    clear() {
      clearTimer()
      digits = ''
      opts.onChange('')
    },
    dispose() {
      clearTimer()
    },
  }
}
