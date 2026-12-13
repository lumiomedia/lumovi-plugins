'use client'

import { useEffect, useState } from 'react'
import { onPluginStorageChanged, readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'

/**
 * SENASTE SÖKNINGAR (2026-12-13). En sökning sparas när man öppnar en träff
 * ur den — inte för varje tangent. Ett tomt sökfält visar dem som knappar.
 */
export const RECENT_SEARCHES_KEY = 'recent_searches_v1'
export const RECENT_SEARCHES_MAX = 8

export function getRecentSearches(): string[] {
  const raw = readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, RECENT_SEARCHES_KEY, [])
  return Array.isArray(raw) ? raw.filter((q): q is string => typeof q === 'string' && q.length > 0).slice(0, RECENT_SEARCHES_MAX) : []
}

export function addRecentSearch(query: string): void {
  const q = query.trim().replace(/\s+/g, ' ')
  if (q.length < 2) return
  const rest = getRecentSearches().filter((item) => item.toLowerCase() !== q.toLowerCase())
  writePluginJson(LIVE_TV_PLUGIN_ID, RECENT_SEARCHES_KEY, [q, ...rest].slice(0, RECENT_SEARCHES_MAX))
}

export function clearRecentSearches(): void {
  writePluginJson(LIVE_TV_PLUGIN_ID, RECENT_SEARCHES_KEY, [])
}

export function useRecentSearches(): string[] {
  const [value, setValue] = useState(getRecentSearches)
  useEffect(() => onPluginStorageChanged(LIVE_TV_PLUGIN_ID, RECENT_SEARCHES_KEY, () => setValue(getRecentSearches())), [])
  return value
}
