import { createElement } from 'react'
import type { BrowsePageProps, LumioPlugin } from '@/lib/plugin-sdk'
import { announcePlugin } from '../../_shared/plugin-presence'
import { MUSIC_FRAME_ID, MUSIC_PAGE_ID, MUSIC_PLUGIN_ID } from './ids'
import { MusicFrame } from './ui/music-frame'
import { GlobalMiniPlayer } from './ui/global-mini'
import { MusicPage } from './ui/music-page'
import { setMusicSupporter } from './plus'
import { registerMusicHomeRow } from './home-row/register'

const NAME = { en: 'Music', sv: 'Musik', de: 'Musik', fr: 'Musique', es: 'Música' }

const MusicPlugin: LumioPlugin = {
  id: MUSIC_PLUGIN_ID,
  name: NAME,
  version: '0.1.2',
  description: {
    en: 'Play your own music from Navidrome/Subsonic, with a queue, now playing and a mini player.',
    sv: 'Spela din egen musik från Navidrome/Subsonic, med kö, Spelas nu och mini-spelare.',
    de: 'Spiele deine eigene Musik von Navidrome/Subsonic, mit Warteschlange, Jetzt läuft und Mini-Player.',
    fr: 'Écoutez votre propre musique depuis Navidrome/Subsonic, avec file d’attente, lecture en cours et mini-lecteur.',
    es: 'Reproduce tu propia música desde Navidrome/Subsonic, con cola, reproduciendo ahora y minirreproductor.',
  },

  register(ctx) {
    // Plus-frågorna (offline, festläge) går genom värdens supportermodul.
    setMusicSupporter((ctx as { supporter?: Parameters<typeof setMusicSupporter>[0] }).supporter)
    ctx.registerBrowsePage({
      id: MUSIC_PAGE_ID,
      label: NAME,
      Page: (props: BrowsePageProps) => createElement(MusicPage, props),
      // Värdens scenlåda: ger telefon-/smalattributen som skalet läser.
      tvSceneBox: true,
      // Ingen filmhjälte ovanför musiken — på telefonen sköt den ner sidan under
      // flikraden (Jerry 2026-12-14). Samma flagga som Live TV.
      ...({ hideHero: true } as Record<string, unknown>),
      // Musikens egen meny runt sidan, också ur appens meny (Jerry 2026-12-14:
      // ersätter Live TV:s räls i Musik). Värden 0.1.658+; äldre värdar visar
      // sidan som förut. Typen saknar fältet i äldre SDK.
      ...({ frame: MUSIC_FRAME_ID } as Record<string, unknown>),
    })
    const registerFrame = (ctx as unknown as { registerLibraryFrame?: (frame: { id: string; Frame: unknown; pluginId?: string }) => void }).registerLibraryFrame
    if (typeof registerFrame === 'function') registerFrame.call(ctx, { id: MUSIC_FRAME_ID, Frame: MusicFrame, pluginId: MUSIC_PLUGIN_ID })
    // En albumrad för appens startsida (Anpassa startsidan → lägg till rad → Musik: album).
    registerMusicHomeRow(ctx)
    ctx.registerMainMenuItem({ id: MUSIC_PAGE_ID, label: NAME, defaultEnabled: true, target: { pageId: MUSIC_PAGE_ID } })
    // Mini-spelaren i resten av appen; avmonteras när pluginet stängs av,
    // och tar då musiken med sig.
    ctx.registerBootstrap({ id: 'music-mini', Mount: GlobalMiniPlayer })
    announcePlugin(MUSIC_PLUGIN_ID)
  },
}

export default MusicPlugin
