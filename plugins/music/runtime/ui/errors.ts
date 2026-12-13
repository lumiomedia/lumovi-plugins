import { SourceError } from '../model'
import type { MusicStringKey } from '../music-strings'

/** Felets etikett — aldrig felmeddelandet självt (det kan vara på engelska eller bära detaljer). */
export function errorKey(err: unknown): MusicStringKey {
  if (err instanceof SourceError) {
    if (err.kind === 'auth') return 'errorAuth'
    if (err.kind === 'unreachable') return 'errorUnreachable'
  }
  return 'errorServer'
}
