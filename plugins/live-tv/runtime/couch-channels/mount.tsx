'use client'

/**
 * Registrerar kanalytan hos värdens Soffläge (couch-channels/surface.ts).
 * Ingen Plus-spärr: att ordna sina egna kanaler är grundfunktion.
 */
import { useEffect } from 'react'
import { notifyCouchChannels, registerCouchChannels } from '@/lib/plugin-sdk'
import { getChannelOverrides, onChannelOverridesChanged, setChannelHidden } from '../channel-overrides'
import { listGroups, lookupChannels, queryChannels } from '../index-client'
import { rawGroupOrderFor } from '../group-order'
import { countryOfGroup } from '../group-country'
import {
  getLiveTvLists, getPinnedLiveTvKeys, onLiveTvListsChanged, onPinnedLiveTvKeysChanged, setPinnedLiveTvKeys, updateLiveTvListCuration,
} from '../live-tv-data'
import { getTvSettings, onTvSettingsChanged, setTvSettings } from '../tv/tv-settings-store'
import { answerChannelsQuery, channelsSnapshot, runChannelsCommand, type ChannelsDeps } from './surface'

/** Indexerade, påslagna spellistor (handgjorda listor har inga kanaler i indexet). */
const indexedLists = () => getLiveTvLists().filter((l) => !l.disabled && l.kind !== 'custom' && typeof l.source === 'string' && l.source.length > 0)

export const channelsDeps: ChannelsDeps = {
  lists: indexedLists,
  groups: (source) => listGroups(source),
  rawOrder: (source) => rawGroupOrderFor(source),
  countryOf: countryOfGroup,
  query: (o) => queryChannels(o),
  lookup: lookupChannels,
  pins: getPinnedLiveTvKeys,
  setPins: setPinnedLiveTvKeys,
  hiddenChannels: () => getChannelOverrides().hidden,
  names: () => getChannelOverrides().names,
  setChannelHidden,
  settings: () => {
    const s = getTvSettings()
    return { favouritesOnly: s.favouritesOnly, groupOrder: s.groupOrder, groupCustomOrder: s.groupCustomOrder }
  },
  setSettings: (p) => { setTvSettings(p) },
  setCuration: updateLiveTvListCuration,
}

export function CouchChannelsMount() {
  useEffect(() => {
    const off = registerCouchChannels({
      snapshot: () => channelsSnapshot(channelsDeps),
      run: (cmd) => runChannelsCommand(cmd, channelsDeps),
      query: (q) => answerChannelsQuery(q, channelsDeps),
    })
    const offs = [onLiveTvListsChanged, onTvSettingsChanged, onPinnedLiveTvKeysChanged, onChannelOverridesChanged].map((on) => on(notifyCouchChannels))
    return () => { off(); for (const o of offs) o() }
  }, [])
  return null
}
