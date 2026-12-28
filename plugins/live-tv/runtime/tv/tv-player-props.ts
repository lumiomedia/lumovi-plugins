import { channelKey, type M3uChannel } from '../live-tv-data'
import { qualityFromName, type LiveTvModel } from '../live-tv-model'
import type { TvSettings } from './tv-settings-store'
import type { LiveTvPlayerTvProps, PlayerSportProps } from './tv-player-types'
import { CATCHUP_GROUP, FAVS_GROUP, filterByGroup, resolveGuideCategory } from './tv-guide-shared'
import { channelSupportsCatchUp } from '../catch-up'

/**
 * TV-kromets props, byggda ur modellen.
 *
 * Kromet (`tv/tv-player-chrome.tsx`) är spelarens ENDA krom sedan de ersatta
 * skrivbordsvyerna raderades. Propsen byggdes tidigare inline i TV-skalet, och
 * alla andra ytor — startsideöverstyrningen och rutnätet — öppnade spelaren
 * UTAN `tv` och fick därför den gamla skrivbordsgrenen. Den grenen finns inte
 * längre, så varje anropsställe måste bygga samma props: det är det byggaren
 * är till för.
 *
 * Det som skiljer ytorna är bara navigeringen. Skalet byter vy i sig självt
 * (`go('guide')`), medan startsidan och rutnätet navigerar in i bläddringssidan
 * (`onNavigate({ pageId: 'live-tv-browse', params: { view: 'guide' } })`).
 * Därför är kallbackarna parametrar och inte inbyggda.
 */
export function buildTvPlayerProps(args: {
  model: LiveTvModel
  settings: TvSettings
  channel: M3uChannel
  locale: string
  /** PIN-grinden (kanalbyte till en låst kanal) är öppen ovanpå spelaren. */
  gateOpen: boolean
  /** Telefonyta — skalets `usePhoneSurface`-mätning; ytor utanför TV-scenen skickar `false`. */
  phone: boolean
  onOpenGuide: () => void
  onOpenMultiview: () => void
  onOpenChannelDetails: () => void
  onAddToMultiview: (channel: M3uChannel) => void
  onSwitchChannel: (channel: M3uChannel) => void
  sport?: PlayerSportProps
  /**
   * Guidens lagrade kategori när spelaren öppnades ur guiden. Står kanalen i
   * den blir kategorins kanaler spelarens grannar (kanallistan, kanal upp/ner);
   * annars, och utan kategori, hela listan.
   */
  category?: string | null
  /** Spelaren startades med en reprisadress (PlayRequest.url). */
  replay?: boolean
}): LiveTvPlayerTvProps {
  const { model, settings, channel, locale, gateOpen, phone } = args
  return {
    channelNumber: model.channelNumber(channel),
    numberOf: model.channelNumber,
    quality: qualityFromName(channel),
    favourite: model.pinnedSet.has(channelKey(channel)),
    bannerHideMs: settings.bannerHideMs,
    infoNeighbours: settings.infoNeighbours,
    playerMenuHidden: settings.playerMenuHidden,
    neighbours: guideNeighbours(model, channel, args.category ?? null),
    pinnedKeys: [...model.pinnedSet],
    nowFor: model.nowFor,
    nowMs: model.nowMs,
    locale,
    gateOpen,
    phone,
    fullscreenOnRotate: settings.fullscreenOnRotate,
    keepAwake: settings.keepAwake,
    onToggleFavourite: () => model.togglePin(channel),
    onOpenChannelDetails: args.onOpenChannelDetails,
    onOpenMultiview: args.onOpenMultiview,
    onOpenGuide: args.onOpenGuide,
    onAddToMultiview: args.onAddToMultiview,
    onSwitchChannel: args.onSwitchChannel,
    sport: args.sport,
    replay: args.replay ?? false,
  }
}

/**
 * Spelarens grannar: den valda guidekategorins kanaler om den spelande kanalen
 * hör dit, annars hela listan (kanal öppnad ur sök, hubben eller en annan
 * kategori). Gruppen jämförs i stället för kanalnyckeln — en catch-up-ström
 * byter adressen men inte gruppen.
 */
function guideNeighbours(model: LiveTvModel, channel: M3uChannel, stored: string | null): M3uChannel[] {
  const category = resolveGuideCategory(model, stored)
  if (category === null) return model.channels
  const inside = category === FAVS_GROUP ? model.favouriteChannels.some((c) => c.name === channel.name && c.group === channel.group) : category === CATCHUP_GROUP ? channelSupportsCatchUp(channel) : channel.group === category
  return inside ? filterByGroup(model, category) : model.channels
}
