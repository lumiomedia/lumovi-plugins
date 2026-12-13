/**
 * Appens inkognitoläge (lib/incognito.ts i värden). Pluginbunten bär en egen
 * kopia av SDK:t, så läget läses där värden lägger det för plugin: `on` på
 * globalThis. Gästläget tvingar det på från värdens sida.
 */
export function isIncognito(): boolean {
  const s = (globalThis as unknown as { __lumioIncognitoSession?: { on?: boolean } }).__lumioIncognitoSession
  return s?.on === true
}
