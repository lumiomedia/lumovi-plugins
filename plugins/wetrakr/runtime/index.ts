import { useEffect } from 'react'
import {
  notifyAuthCapabilitiesChanged, onProfileChanged, openExternalUrl,
  type AuthCapabilityProvider, type AuthCapabilityStatus, type LumioPlugin,
} from '@/lib/plugin-sdk'
import {
  device, disconnect, dismissImport, hasAuth, offerImport, onAuthChanged, onImportChanged, onTick, prefs, prefsSnapshot,
  calendarSource, listSource, scrobbler, session, startBackground, status, syncNow,
} from './host'
import { IMPORT_URL } from './import-card'
import { buildTvRows } from './rows'
import { WetrakrOnboardingCard } from './onboarding-card'
import { DETAILS_ACTION } from './details-action'
import { WetrakrDetailsButton } from './details-panel'
import { WetrakrSettingsSection, WetrakrSyncSection } from './settings-section'
import { WetrakrProfilePreview, WetrakrProfileView } from './profile-module'
import { S } from './strings'

function getStatus(): AuthCapabilityStatus {
  const state = status.get()
  const base = { canConnect: true, requiresUserGesture: true, supportsSilentReconnect: false }
  if (!hasAuth()) return session.expired() ? { ...base, state: 'error', canDisconnect: false, detail: S.badKey } : { ...base, state: 'disconnected', canDisconnect: false }
  if (state.connection === 'bad-key') return { ...base, state: 'error', canDisconnect: device.hasToken(), detail: S.badKey }
  return { ...base, state: 'connected', canDisconnect: device.hasToken(), accountLabel: state.username ?? 'WeTrakr' }
}

const authProvider: AuthCapabilityProvider = {
  id: 'wetrakr-auth',
  pluginId: 'com.lumio.wetrakr',
  label: S.pluginName,
  getStatus,
  async disconnect() {
    await disconnect()
  },
  async trySilentReconnect() {
    return hasAuth() ? 'success' : 'needs_user_action'
  },
}

function WetrakrBootstrap() {
  useEffect(() => {
    const stop = startBackground()
    const offStatus = status.subscribe(() => notifyAuthCapabilitiesChanged())
    return () => { stop(); offStatus() }
  }, [])
  return null
}

export const WetrakrPlugin: LumioPlugin = {
  id: 'com.lumio.wetrakr',
  name: S.pluginName,
  version: '0.3.0',
  description: S.description,
  preinstalled: true,
  // Kortet i onboardingens Integrationer-steg — läses ur bunten före installationen.
  onboarding: { Card: WetrakrOnboardingCard },

  register(ctx) {
    ctx.registerAuthCapabilityProvider(authProvider)
    ctx.registerBootstrap({ id: 'wetrakr-background', Mount: WetrakrBootstrap })
    // Valfria: en äldre värd utan krokarna ska ändå kunna ladda pluginet.
    ctx.registerTracker?.({ id: 'wetrakr', label: S.pluginName, scrobble: scrobbler })
    // Steg 2: hemrader (listkällan) och filmer i kalendern. Valfria krokar.
    ctx.registerListSource?.({ id: 'wetrakr', label: S.listSourceLabel, ...listSource })
    ctx.registerCalendarSource?.({ id: 'wetrakr', label: S.pluginName, loadMovies: (from, to) => calendarSource.loadMovies(from, to) })
    // Profilsidan: WeTrakr-modulen (kort först i "Mer om dig" + en egen flik).
    // Bara när kontot är anslutet. Valfri krok — äldre värdar hoppar över den.
    ctx.registerProfileModule?.({
      id: 'wetrakr',
      name: S.pluginName,
      line: S.profLine,
      title: S.profTitle,
      desc: S.profDesc,
      note: S.profNote,
      noteUrl: 'https://wetrakr.com',
      tab: S.pluginName,
      first: true,
      isVisible: () => hasAuth(),
      subscribe: (listener) => {
        const offs = [onAuthChanged(listener), onProfileChanged(listener), status.subscribe(listener)]
        return () => { for (const off of offs) off() }
      },
      Preview: WetrakrProfilePreview,
      View: WetrakrProfileView,
    })
    // Steg 3: betyg, favorit, listor, anteckning, samling och kommentarer på detaljsidan.
    ctx.registerMediaDetailsAction({ ...DETAILS_ACTION, Button: WetrakrDetailsButton })
    ctx.registerSettingsSection({
      id: 'wetrakr',
      label: S.pluginName,
      Section: WetrakrSettingsSection,
      // Rubriken ritas i kortet, statusen i hörnet (värden skickar `heading`).
      headingInside: true,
      rows: () => buildTvRows(
        {
          status: status.get(),
          prefs: prefsSnapshot(),
          hasAuth: hasAuth(),
          device: device.state(),
          offerImport: offerImport(),
          now: Date.now(),
        },
        {
          setPref: (kind, on) => prefs.setOn(kind, on),
          syncNow: () => { void syncNow({ pushWatched: true, reason: 'Synka nu (TV)', full: true }) },
          connect: () => { void device.start() },
          cancelConnect: () => device.cancel(),
          disconnect: () => { void disconnect() },
          openImport: () => { void openExternalUrl(IMPORT_URL) },
          dismissImport: () => dismissImport(),
          openWetrakr: () => { void openExternalUrl('https://wetrakr.com') },
        },
      ),
      subscribe: (listener) => {
        const offs = [status.subscribe(listener), device.subscribe(listener), onTick(listener), onAuthChanged(listener), onProfileChanged(listener), onImportChanged(listener)]
        return () => { for (const off of offs) off() }
      },
    })
    // Efter 'wetrakr': Plugins-genvägen går till pluginets första sektion (anslutningen).
    // Synkvalen på fliken Vad som synkas (claimad av värden som 'wetrakr-sync').
    ctx.registerSettingsSection({
      id: 'wetrakr-sync',
      label: S.pluginName,
      Section: WetrakrSyncSection,
    })
  },
}

