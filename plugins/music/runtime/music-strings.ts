import { useCallback, useMemo } from 'react'
import { useLang } from '@/lib/plugin-sdk'

const EN = {
  music: 'Music',
  search: 'Search artists, albums, songs',
  sources: 'Sources',
  all: 'All',
  addSource: '+ Add source',
  continueListening: 'Continue listening',
  recentlyAdded: 'Recently added',
  fromSources: 'From {sources}',
  yourPlaylists: 'Your playlists',
  emptyTitle: 'Add your music',
  emptyBody: 'Connect a Navidrome or Subsonic server to play your own music.',
  errorAuth: 'Login required',
  errorUnreachable: 'Can’t reach the server',
  errorServer: 'The server answered with an error',
  retry: 'Try again',
  album: 'Album',
  playlist: 'Playlist',
  play: 'Play',
  shuffle: 'Shuffle',
  songs: '{count} songs',
  songsOne: '1 song',
  minutes: '{count} min',
  playNext: 'Play next',
  addToQueue: 'Add to queue',
  more: 'More',
  cancel: 'Cancel',
  back: 'Back',
  close: 'Close',
  albums: 'Albums',
  tracks: 'Songs',
  noResults: 'Nothing found',
  loading: 'Loading…',
}

type Table = Record<keyof typeof EN, string>

const SV: Table = {
  music: 'Musik',
  search: 'Sök artister, album, låtar',
  sources: 'Källor',
  all: 'Alla',
  addSource: '+ Lägg till källa',
  continueListening: 'Fortsätt lyssna',
  recentlyAdded: 'Senast tillagda',
  fromSources: 'Från {sources}',
  yourPlaylists: 'Dina spellistor',
  emptyTitle: 'Lägg till din musik',
  emptyBody: 'Anslut en Navidrome- eller Subsonic-server för att spela din egen musik.',
  errorAuth: 'Inloggning krävs',
  errorUnreachable: 'Kan inte nå servern',
  errorServer: 'Servern svarade med ett fel',
  retry: 'Försök igen',
  album: 'Album',
  playlist: 'Spellista',
  play: 'Spela',
  shuffle: 'Blanda',
  songs: '{count} låtar',
  songsOne: '1 låt',
  minutes: '{count} min',
  playNext: 'Spela härnäst',
  addToQueue: 'Lägg i kö',
  more: 'Mer',
  cancel: 'Avbryt',
  back: 'Tillbaka',
  close: 'Stäng',
  albums: 'Album',
  tracks: 'Låtar',
  noResults: 'Inget hittades',
  loading: 'Laddar…',
}

const DE: Table = {
  music: 'Musik',
  search: 'Künstler, Alben, Titel suchen',
  sources: 'Quellen',
  all: 'Alle',
  addSource: '+ Quelle hinzufügen',
  continueListening: 'Weiterhören',
  recentlyAdded: 'Zuletzt hinzugefügt',
  fromSources: 'Aus {sources}',
  yourPlaylists: 'Deine Playlists',
  emptyTitle: 'Füge deine Musik hinzu',
  emptyBody: 'Verbinde einen Navidrome- oder Subsonic-Server, um deine eigene Musik zu hören.',
  errorAuth: 'Anmeldung erforderlich',
  errorUnreachable: 'Server nicht erreichbar',
  errorServer: 'Der Server hat mit einem Fehler geantwortet',
  retry: 'Erneut versuchen',
  album: 'Album',
  playlist: 'Playlist',
  play: 'Abspielen',
  shuffle: 'Zufall',
  songs: '{count} Titel',
  songsOne: '1 Titel',
  minutes: '{count} Min.',
  playNext: 'Als Nächstes abspielen',
  addToQueue: 'Zur Warteschlange',
  more: 'Mehr',
  cancel: 'Abbrechen',
  back: 'Zurück',
  close: 'Schließen',
  albums: 'Alben',
  tracks: 'Titel',
  noResults: 'Nichts gefunden',
  loading: 'Wird geladen…',
}

const FR: Table = {
  music: 'Musique',
  search: 'Rechercher artistes, albums, titres',
  sources: 'Sources',
  all: 'Tout',
  addSource: '+ Ajouter une source',
  continueListening: 'Reprendre l’écoute',
  recentlyAdded: 'Ajouts récents',
  fromSources: 'Depuis {sources}',
  yourPlaylists: 'Vos playlists',
  emptyTitle: 'Ajoutez votre musique',
  emptyBody: 'Connectez un serveur Navidrome ou Subsonic pour écouter votre propre musique.',
  errorAuth: 'Connexion requise',
  errorUnreachable: 'Serveur injoignable',
  errorServer: 'Le serveur a renvoyé une erreur',
  retry: 'Réessayer',
  album: 'Album',
  playlist: 'Playlist',
  play: 'Lire',
  shuffle: 'Aléatoire',
  songs: '{count} titres',
  songsOne: '1 titre',
  minutes: '{count} min',
  playNext: 'Lire ensuite',
  addToQueue: 'Ajouter à la file',
  more: 'Plus',
  cancel: 'Annuler',
  back: 'Retour',
  close: 'Fermer',
  albums: 'Albums',
  tracks: 'Titres',
  noResults: 'Aucun résultat',
  loading: 'Chargement…',
}

const ES: Table = {
  music: 'Música',
  search: 'Buscar artistas, álbumes, canciones',
  sources: 'Fuentes',
  all: 'Todo',
  addSource: '+ Añadir fuente',
  continueListening: 'Seguir escuchando',
  recentlyAdded: 'Añadido recientemente',
  fromSources: 'De {sources}',
  yourPlaylists: 'Tus listas',
  emptyTitle: 'Añade tu música',
  emptyBody: 'Conecta un servidor Navidrome o Subsonic para escuchar tu propia música.',
  errorAuth: 'Inicio de sesión necesario',
  errorUnreachable: 'No se puede acceder al servidor',
  errorServer: 'El servidor respondió con un error',
  retry: 'Reintentar',
  album: 'Álbum',
  playlist: 'Lista',
  play: 'Reproducir',
  shuffle: 'Aleatorio',
  songs: '{count} canciones',
  songsOne: '1 canción',
  minutes: '{count} min',
  playNext: 'Reproducir a continuación',
  addToQueue: 'Añadir a la cola',
  more: 'Más',
  cancel: 'Cancelar',
  back: 'Atrás',
  close: 'Cerrar',
  albums: 'Álbumes',
  tracks: 'Canciones',
  noResults: 'No se encontró nada',
  loading: 'Cargando…',
}

const TABLES = { en: EN, sv: SV, de: DE, fr: FR, es: ES } as const
export type MusicStringKey = keyof typeof EN

function tableLang(lang: string | undefined): keyof typeof TABLES {
  const base = (lang ?? 'en').toLowerCase().slice(0, 2)
  return base in TABLES ? (base as keyof typeof TABLES) : 'en'
}

export function musicText(lang: string | undefined, key: MusicStringKey, vars?: Record<string, string | number>): string {
  const table = TABLES[tableLang(lang)]
  const oneKey = `${key}One` as MusicStringKey
  const useOne = vars !== undefined && String(vars.count ?? '') === '1' && oneKey in EN
  let out: string = useOne ? table[oneKey] : (table[key] ?? EN[key])
  if (vars) for (const [name, value] of Object.entries(vars)) out = out.split(`{${name}}`).join(String(value))
  return out
}

/** `mt` är memoiserad per språk (samma skäl som Live TV:s `useTvText`). */
export function useMusicText() {
  const lang: string = useLang().lang
  const mt = useCallback((key: MusicStringKey, vars?: Record<string, string | number>) => musicText(lang, key, vars), [lang])
  return useMemo(() => ({ lang, mt }), [lang, mt])
}
