import { createElement } from 'react'
import type { BrowsePageProps, LumioPlugin } from '@/lib/plugin-sdk'
import { announcePlugin } from '../../_shared/plugin-presence'
import { TUBE_PAGE_ID, TUBE_PLUGIN_ID } from './ids'
import { TubePage } from './ui/tube-page'

const NAME = { en: 'YouTube', sv: 'YouTube', de: 'YouTube', fr: 'YouTube', es: 'YouTube' }

const TubePlugin: LumioPlugin = {
  id: TUBE_PLUGIN_ID,
  name: NAME,
  version: '0.1.0',
  description: {
    en: 'Play YouTube videos in Lumovi’s own frame, with remote controls, chapters and SponsorBlock.',
    sv: 'Spela YouTube-videor i Lumovis egen ram, med fjärrkontroll, kapitel och SponsorBlock.',
    de: 'YouTube-Videos in Lumovis eigenem Rahmen, mit Fernbedienung, Kapiteln und SponsorBlock.',
    fr: 'Lisez des vidéos YouTube dans le cadre de Lumovi, avec télécommande, chapitres et SponsorBlock.',
    es: 'Reproduce vídeos de YouTube en el marco de Lumovi, con mando, capítulos y SponsorBlock.',
  },

  register(ctx) {
    ctx.registerBrowsePage({
      id: TUBE_PAGE_ID,
      label: NAME,
      Page: (props: BrowsePageProps) => createElement(TubePage, props),
      tvSceneBox: true,
    })
    ctx.registerMainMenuItem({ id: TUBE_PAGE_ID, label: NAME, defaultEnabled: true, target: { pageId: TUBE_PAGE_ID } })
    announcePlugin(TUBE_PLUGIN_ID)
  },
}

export default TubePlugin
