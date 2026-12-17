import type { Track } from '../model'
import type { MusicStringKey } from '../music-strings'
import { addToLocalPlaylist, createLocalPlaylist, listLocalPlaylists } from '../playlists/local-playlists'
import { showMusicToast } from './toast'

type Mt = (key: MusicStringKey, vars?: Record<string, string | number>) => string
export interface PlaylistAction { key: string; label: string; run: () => void }

/**
 * VALEN I "LÄGG I SPELLISTA" (Jerry 2026-12-17: "borde gå på fler ställen").
 * Samma lista överallt: först "Ny spellista" (får låtens eller albumets namn),
 * sedan de egna listorna. `skipId` = listan man står i (en lista läggs inte i
 * sig själv).
 */
export function playlistPickerActions(songs: Track[], name: string, mt: Mt, skipId?: string, askName?: (songs: Track[], name: string) => void): PlaylistAction[] {
  return [
    // Med en namnruta (useNewPlaylistDialog) väljer man namnet; utan den får listan låtens eller albumets namn.
    { key: 'pl-new', label: `${mt('newPlaylistFrom')}…`, run: () => { if (askName) { askName(songs, name); return } if (createLocalPlaylist(name, songs)) showMusicToast(mt('addedToPlaylist', { name })) } },
    ...listLocalPlaylists().filter((p) => p.id !== skipId).map((p) => ({
      key: `pl-${p.id}`,
      label: p.title,
      run: () => showMusicToast(mt(addToLocalPlaylist(p.id, songs) > 0 ? 'addedToPlaylist' : 'alreadyInPlaylist', { name: p.title })),
    })),
  ]
}

/** Öppna listan som en andra meny när den första stängt (menyerna stänger sig själva efter valet, i samma tryck). */
export function openPlaylistPicker(open: () => void): void {
  setTimeout(open, 0)
}
