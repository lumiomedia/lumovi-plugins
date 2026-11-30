/// Alla pluginets texter, på appens fem språk. Ingen text får antyda samarbete
/// med eller godkännande av WeTrakr (deras villkor, "Do not misrepresent us").
export type Text = { en: string; sv: string; de: string; fr: string; es: string }

export const S = {
  pluginName: { en: 'WeTrakr', sv: 'WeTrakr', de: 'WeTrakr', fr: 'WeTrakr', es: 'WeTrakr' },
  description: {
    en: 'Scrobble playback and sync watched titles, your watchlist and Continue watching with WeTrakr.',
    sv: 'Scrobbla uppspelning och synka sedda titlar, bevakningslistan och Fortsätt titta med WeTrakr.',
    de: 'Scrobble die Wiedergabe und synchronisiere gesehene Titel, deine Merkliste und Weiterschauen mit WeTrakr.',
    fr: 'Scrobblez la lecture et synchronisez les titres vus, votre liste et Reprendre avec WeTrakr.',
    es: 'Registra la reproducción y sincroniza los títulos vistos, tu lista y Seguir viendo con WeTrakr.',
  },
  connect: { en: 'Connect WeTrakr', sv: 'Anslut WeTrakr', de: 'WeTrakr verbinden', fr: 'Connecter WeTrakr', es: 'Conectar WeTrakr' },
  cancel: { en: 'Cancel', sv: 'Avbryt', de: 'Abbrechen', fr: 'Annuler', es: 'Cancelar' },
  disconnect: { en: 'Disconnect', sv: 'Koppla från', de: 'Trennen', fr: 'Déconnecter', es: 'Desconectar' },
  enterCodeAt: {
    en: 'Go to {url} and enter the code {code}',
    sv: 'Gå till {url} och skriv koden {code}',
    de: 'Öffne {url} und gib den Code {code} ein',
    fr: 'Allez sur {url} et saisissez le code {code}',
    es: 'Ve a {url} e introduce el código {code}',
  },
  codeExpiresIn: {
    en: 'The code expires in {time}',
    sv: 'Koden gäller i {time}',
    de: 'Der Code läuft in {time} ab',
    fr: 'Le code expire dans {time}',
    es: 'El código caduca en {time}',
  },
  connectedAs: { en: 'Connected as {name}', sv: 'Ansluten som {name}', de: 'Verbunden als {name}', fr: 'Connecté en tant que {name}', es: 'Conectado como {name}' },
  reconnectNeeded: {
    en: 'WeTrakr needs to be connected again',
    sv: 'WeTrakr behöver anslutas igen',
    de: 'WeTrakr muss erneut verbunden werden',
    fr: 'WeTrakr doit être reconnecté',
    es: 'Hay que volver a conectar WeTrakr',
  },
  syncNow: { en: 'Sync now', sv: 'Synka nu', de: 'Jetzt synchronisieren', fr: 'Synchroniser', es: 'Sincronizar ahora' },
  syncing: { en: 'Syncing…', sv: 'Synkar…', de: 'Synchronisiere…', fr: 'Synchronisation…', es: 'Sincronizando…' },
  lastSync: { en: 'Last synced {time}', sv: 'Senast synkat {time}', de: 'Zuletzt synchronisiert {time}', fr: 'Dernière synchro {time}', es: 'Última sincronización {time}' },
  never: { en: 'Never synced', sv: 'Aldrig synkat', de: 'Noch nie synchronisiert', fr: 'Jamais synchronisé', es: 'Nunca sincronizado' },
  prefScrobble: {
    en: 'Scrobble what you watch',
    sv: 'Scrobbla det du tittar på',
    de: 'Scrobble, was du schaust',
    fr: 'Scrobbler ce que vous regardez',
    es: 'Registrar lo que ves',
  },
  prefWatched: {
    en: 'Sync watched titles and Continue watching',
    sv: 'Synka sedda titlar och Fortsätt titta',
    de: 'Gesehene Titel und Weiterschauen synchronisieren',
    fr: 'Synchroniser les titres vus et Reprendre',
    es: 'Sincronizar títulos vistos y Seguir viendo',
  },
  prefWatchlist: {
    en: 'Sync your watchlist',
    sv: 'Synka bevakningslistan',
    de: 'Merkliste synchronisieren',
    fr: 'Synchroniser votre liste',
    es: 'Sincronizar tu lista',
  },
  importTitle: {
    en: 'Bring your Trakt history to WeTrakr',
    sv: 'Ta med din Trakt-historik till WeTrakr',
    de: 'Bring deinen Trakt-Verlauf zu WeTrakr',
    fr: 'Importez votre historique Trakt dans WeTrakr',
    es: 'Lleva tu historial de Trakt a WeTrakr',
  },
  importBody: {
    en: 'Import your full Trakt history, rewatches and ratings included, on wetrakr.com. Lumovi then fills in anything missing.',
    sv: 'Importera hela din Trakt-historik, med omtittningar och betyg, på wetrakr.com. Lumovi fyller sedan i det som saknas.',
    de: 'Importiere deinen gesamten Trakt-Verlauf mit Wiederholungen und Bewertungen auf wetrakr.com. Lumovi ergänzt danach, was fehlt.',
    fr: 'Importez tout votre historique Trakt, revisionnages et notes compris, sur wetrakr.com. Lumovi complète ensuite ce qui manque.',
    es: 'Importa todo tu historial de Trakt, con revisionados y valoraciones, en wetrakr.com. Después Lumovi completa lo que falte.',
  },
  importOpen: { en: 'Open wetrakr.com', sv: 'Öppna wetrakr.com', de: 'wetrakr.com öffnen', fr: 'Ouvrir wetrakr.com', es: 'Abrir wetrakr.com' },
  importDismiss: { en: 'Not now', sv: 'Inte nu', de: 'Nicht jetzt', fr: 'Pas maintenant', es: 'Ahora no' },
  dataFromWetrakr: { en: 'Data from WeTrakr', sv: 'Data från WeTrakr', de: 'Daten von WeTrakr', fr: 'Données de WeTrakr', es: 'Datos de WeTrakr' },
  errorOffline: {
    en: 'Could not reach WeTrakr',
    sv: 'Kunde inte nå WeTrakr',
    de: 'WeTrakr nicht erreichbar',
    fr: 'Impossible de joindre WeTrakr',
    es: 'No se pudo conectar con WeTrakr',
  },
  errorPaused: {
    en: 'WeTrakr asked us to slow down. Trying again at {time}.',
    sv: 'WeTrakr bad oss vänta. Försöker igen {time}.',
    de: 'WeTrakr bittet um eine Pause. Neuer Versuch um {time}.',
    fr: 'WeTrakr demande de ralentir. Nouvel essai à {time}.',
    es: 'WeTrakr pidió esperar. Se volverá a intentar a las {time}.',
  },
  errorDenied: {
    en: 'Access was denied on wetrakr.com',
    sv: 'Åtkomsten nekades på wetrakr.com',
    de: 'Der Zugriff wurde auf wetrakr.com abgelehnt',
    fr: 'L’accès a été refusé sur wetrakr.com',
    es: 'Se denegó el acceso en wetrakr.com',
  },
  errorExpired: {
    en: 'The code expired. Start again.',
    sv: 'Koden gick ut. Börja om.',
    de: 'Der Code ist abgelaufen. Bitte neu starten.',
    fr: 'Le code a expiré. Recommencez.',
    es: 'El código caducó. Empieza de nuevo.',
  },
  errorTooManyCodes: {
    en: 'Too many codes in a short time. Try again in 15 minutes.',
    sv: 'För många koder på kort tid. Försök igen om 15 minuter.',
    de: 'Zu viele Codes in kurzer Zeit. Versuche es in 15 Minuten erneut.',
    fr: 'Trop de codes en peu de temps. Réessayez dans 15 minutes.',
    es: 'Demasiados códigos en poco tiempo. Inténtalo de nuevo en 15 minutos.',
  },
} satisfies Record<string, Text>

export type StringKey = keyof typeof S

export function pick(text: Text, lang?: string): string {
  const key = (lang ?? 'en').slice(0, 2) as keyof Text
  return text[key] ?? text.en
}

export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name]) : all))
}
