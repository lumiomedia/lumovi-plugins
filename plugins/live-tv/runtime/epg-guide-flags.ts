/**
 * Guidens hämtval (tv-settings-store `skipDescriptions`, `idOnlyMatch`) som
 * appen läser i EPG-refreshen. Egen modul: index-client läser dem, och
 * inställningarna/modellen sätter dem utan att importera varandra.
 */
/** Guidens hämtval (tv-settings-store) som appen läser i refresh-anropet.
 *  Bara de som någon gång satts skickas — en äldre app ignorerar dem ändå. */
export interface EpgGuideFlags { skipDescriptions?: boolean; idOnlyMatch?: boolean }
let guideFlags: EpgGuideFlags = {}
export function epgGuideFlags(): EpgGuideFlags { return guideFlags }
/** Slås ihop med de tidigare: ett uttryckligt `false` (valet slogs av) skickas sedan med varje gång. */
export function setEpgGuideFlags(flags: EpgGuideFlags): void {
  guideFlags = { ...guideFlags, ...flags }
}
/**
 * Inställningarnas val inför en hämtning: påslagna skickas alltid, avslagna
 * bara om de skickats förut (då som ett uttryckligt `false`, så appen slår av
 * dem — även när valet ändrats någon annanstans än i guidefliken).
 */
export function guideFlagsFrom(settings: { skipDescriptions: boolean; idOnlyMatch: boolean }): EpgGuideFlags {
  const out: EpgGuideFlags = {}
  if (settings.skipDescriptions || guideFlags.skipDescriptions !== undefined) out.skipDescriptions = settings.skipDescriptions
  if (settings.idOnlyMatch || guideFlags.idOnlyMatch !== undefined) out.idOnlyMatch = settings.idOnlyMatch
  return out
}

/**
 * Jobb som appen svarade "upptagen" på (`busy`: ett jobb pågick redan och
 * svaret var DET). Den som behöver sina val i hämtningen väntar ut det och
 * ber om en till.
 */
const busyJobs = new Set<string>()
export function noteBusyEpgJob(job: string): void { busyJobs.add(job) }
export function wasBusyEpgJob(job: string): boolean { return busyJobs.delete(job) }

export function __resetEpgGuideFlagsForTests(): void { guideFlags = {}; busyJobs.clear() }

