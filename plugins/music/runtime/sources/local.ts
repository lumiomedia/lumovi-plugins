import type { MusicSource } from '../model'
import type { MusicClient } from './subsonic'
import { createFolderClient, type FolderEndpoints, type WebdavDeps } from './webdav'

/**
 * EN MAPP PÅ ENHETEN — datorns eller telefonens egen musik. Samma index och
 * taggläsare som WebDAV-mappen; värden (local_music.rs) går mappen och läser
 * taggarna (gratis lokalt: alltid på), local_files.rs strömmar filen.
 * Källans `url` är mappens sökväg.
 */

const trimFolder = (folder: string): string => folder.replace(/[\\/]+$/, '') || folder

export function localEndpoints(folder: string): FolderEndpoints {
  const root = trimFolder(folder)
  const q = new URLSearchParams({ folder: root }).toString()
  return {
    files: `/api/local-music/files?${q}`,
    tags: `/api/local-music/tags?${q}`,
    stream: (path) => `/api/local-files/stream?${new URLSearchParams({ path: `${root}${path}`, folder: root }).toString()}`,
    art: (path) => `/api/local-music/art?${new URLSearchParams({ path: `${root}${path}`, folder: root }).toString()}`,
    tagsAlways: true,
  }
}

export function createLocalClient(src: MusicSource, deps: WebdavDeps = {}): MusicClient {
  return createFolderClient(src, localEndpoints(src.url), deps)
}
