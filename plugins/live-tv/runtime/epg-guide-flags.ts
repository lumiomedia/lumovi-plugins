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
/** Inställningarnas påslagna val; avslagna lämnas åt `setEpgGuideFlags` vid växlingen. */
export function guideFlagsFrom(settings: { skipDescriptions: boolean; idOnlyMatch: boolean }): EpgGuideFlags {
  return { ...(settings.skipDescriptions ? { skipDescriptions: true } : {}), ...(settings.idOnlyMatch ? { idOnlyMatch: true } : {}) }
}
export function __resetEpgGuideFlagsForTests(): void { guideFlags = {} }

