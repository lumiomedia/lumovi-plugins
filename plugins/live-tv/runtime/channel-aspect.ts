import { readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'

/**
 * BILDFORMAT PER KANAL (2026-12-13). Spelarens formatknapp (Auto, Fyll,
 * 16:9, 4:3, 2.35:1 — index i spelarens ASPECT_OPTIONS) sparas på kanalens
 * nyckel: en 4:3-kanal behöver bara ställas in en gång. Auto sparas inte.
 */
export const CHANNEL_ASPECT_KEY = 'channel_aspect_v1'
/** Antalet lägen i spelarens ASPECT_OPTIONS. */
export const CHANNEL_ASPECT_COUNT = 5

function read(): Record<string, number> {
  const raw = readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, CHANNEL_ASPECT_KEY, null)
  return raw && typeof raw === 'object' ? (raw as Record<string, number>) : {}
}

export function getChannelAspect(key: string): number {
  const value = read()[key]
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value < CHANNEL_ASPECT_COUNT ? value : 0
}

export function setChannelAspect(key: string, index: number): void {
  const next = { ...read() }
  if (Number.isInteger(index) && index > 0 && index < CHANNEL_ASPECT_COUNT) next[key] = index
  else delete next[key]
  writePluginJson(LIVE_TV_PLUGIN_ID, CHANNEL_ASPECT_KEY, next)
}
