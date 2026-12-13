'use client'

import { setChannelHidden, setChannelName, setChannelNumber, useChannelOverrides } from '../channel-overrides'
import { formatEpgShift, setChannelEpgShift, useChannelEpgShifts } from '../epg-shift'
import { setEpgLink, useEpgLinks } from '../epg-link'
import { Heading, Row } from './settings-tabs'
import { TV, dp } from './tv-ui'
import { MT } from './mobile/mobile-tokens'
import type { TvStringKey } from './tv-strings'

type TT = (key: TvStringKey, vars?: Record<string, string | number>) => string

/** Källans namn ur nyckeln (`namn::url`) — en dold kanal finns inte i modellen att slå upp. */
const nameOfKey = (key: string): string => key.slice(0, Math.max(0, key.lastIndexOf('::'))) || key

/**
 * DOLDA OCH OMDÖPTA KANALER (Jerry 2026-10-31) under Innehåll. En dold kanal
 * visas igen med OK; en omdöpt får tillbaka sitt namn från källan. Själva
 * dölj/byt namn finns i kanalens hållmeny.
 */
export function ChannelOverridesSection({ tt, phone = false }: { tt: TT; phone?: boolean }) {
  const { hidden, names, numbers } = useChannelOverrides()
  const renamed = Object.entries(names)
  const numbered = Object.entries(numbers).filter(([key]) => !hidden.includes(key)).sort((a, b) => a[1] - b[1])
  const shifts = useChannelEpgShifts()
  const shifted = Object.entries(shifts).filter(([key]) => !hidden.includes(key))
  const epgLinks = useEpgLinks()
  const guided: [string, string | null][] = [
    ...Object.entries(epgLinks.links).filter(([key]) => !hidden.includes(key)),
    ...epgLinks.none.filter((key) => !hidden.includes(key)).map((key) => [key, null] as [string, null]),
  ]
  const empty = hidden.length === 0 && renamed.length === 0 && numbered.length === 0 && shifted.length === 0 && guided.length === 0
  return (
    <section data-testid="channel-overrides" style={{ display: 'flex', flexDirection: 'column', gap: phone ? 0 : dp(10) }}>
      <Heading phone={phone} hint={tt('hiddenChannelsHint')}>{tt('hiddenChannelsHeading')}</Heading>
      {empty ? <div style={phone ? { fontSize: 15, color: MT.dim, padding: '4px 14px 14px' } : { fontSize: dp(18), color: TV.dim }}>{tt('hiddenChannelsNone')}</div> : null}
      {hidden.map((key) => (
        <Row phone={phone} key={`h:${key}`} testId={`hidden-channel-${key}`} label={names[key] ?? nameOfKey(key)} right={tt('channelShow')} onOk={() => setChannelHidden(key, false)} />
      ))}
      {renamed.filter(([key]) => !hidden.includes(key)).map(([key, name]) => (
        <Row
          phone={phone}
          key={`n:${key}`}
          testId={`renamed-channel-${key}`}
          label={<span>{name}<span style={{ color: phone ? MT.dim : TV.dim, marginLeft: phone ? 8 : dp(12), fontSize: phone ? 13 : dp(17) }}>{tt('channelRenamedFrom', { name: nameOfKey(key) })}</span></span>}
          right={tt('channelResetName')}
          onOk={() => setChannelName(key, null)}
        />
      ))}
      {/* Egna kanalnummer (2026-12-13), lägst först. Själva numret sätts i hållmenyn. */}
      {numbered.map(([key, number]) => (
        <Row
          phone={phone}
          key={`no:${key}`}
          testId={`numbered-channel-${key}`}
          label={<span><span style={{ color: phone ? MT.dim : TV.dim, marginRight: phone ? 8 : dp(12), fontVariantNumeric: 'tabular-nums' }}>{number}</span>{names[key] ?? nameOfKey(key)}</span>}
          right={tt('channelNumberReset')}
          onOk={() => setChannelNumber(key, null)}
        />
      ))}
      {/* Guidens tid per kanal (epg-shift.ts). Sätts i hållmenyn. */}
      {shifted.map(([key, min]) => (
        <Row
          phone={phone}
          key={`s:${key}`}
          testId={`shifted-channel-${key}`}
          label={<span>{names[key] ?? nameOfKey(key)}<span style={{ color: phone ? MT.dim : TV.dim, marginLeft: phone ? 8 : dp(12), fontSize: phone ? 13 : dp(17) }}>{`${tt('menuChannelEpgShift')} ${formatEpgShift(min)}`}</span></span>}
          right={tt('channelEpgShiftReset')}
          onOk={() => setChannelEpgShift(key, 0)}
        />
      ))}
      {/* Guide för kanalen (epg-link.ts). Väljs i hållmenyn. */}
      {guided.map(([key, source]) => (
        <Row
          phone={phone}
          key={`g:${key}`}
          testId={`guided-channel-${key}`}
          label={<span>{names[key] ?? nameOfKey(key)}<span style={{ color: phone ? MT.dim : TV.dim, marginLeft: phone ? 8 : dp(12), fontSize: phone ? 13 : dp(17) }}>{source === null ? tt('channelGuideNone') : tt('channelGuideFrom', { name: names[source] ?? nameOfKey(source) })}</span></span>}
          right={tt('channelGuideReset')}
          onOk={() => setEpgLink(key, { kind: 'auto' })}
        />
      ))}
    </section>
  )
}
