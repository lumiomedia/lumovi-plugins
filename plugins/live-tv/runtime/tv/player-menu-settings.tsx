'use client'

import { useState } from 'react'
import { Row } from './settings-tabs'
import { PickerPanel } from './picker-panel'
import { TV, Toggle, dp, station } from './tv-ui'
import { MobileToggle } from './mobile/mobile-toggle'
import { setTvSettings, useTvSettings } from './tv-settings-store'
import { PLAYER_MENU_KEYS, togglePlayerMenuKey, type PlayerMenuKey } from './player-menu-items'
import type { TvNav } from './tv-shell'
import type { TvStringKey } from './tv-strings'

type TT = (key: TvStringKey, vars?: Record<string, string | number>) => string

const LABELS: Record<PlayerMenuKey, TvStringKey> = {
  guide: 'menuGuide',
  av: 'audioSubs',
  multi: 'menuMultiview',
  pause: 'menuPause',
  fav: 'menuAddFavourite',
  info: 'menuChannelDetails',
  stats: 'menuStatsShow',
  'screen-off': 'menuScreenOff',
  record: 'record',
}

/** Inställningsraden "Spelarens meny" + panelen där varje post slås på/av. */
export function PlayerMenuRow({ nav, tt, phone = false }: { nav: Pick<TvNav, 'pushLayer'>; tt: TT; phone?: boolean }) {
  const { playerMenuHidden } = useTvSettings()
  const [open, setOpen] = useState(false)
  const shown = PLAYER_MENU_KEYS.length - playerMenuHidden.length
  return (
    <>
      <Row phone={phone} testId="setting-playerMenu" label={tt('settingPlayerMenu')} right={`${shown}/${PLAYER_MENU_KEYS.length}`} onOk={() => setOpen(true)} />
      {open ? (
        <PickerPanel
          nav={nav}
          title={tt('settingPlayerMenu')}
          testId="player-menu-picker"
          chips={<div style={{ fontSize: phone ? 14 : dp(17), color: TV.muted, lineHeight: 1.4 }}>{tt('settingPlayerMenuHint')}</div>}
          onClose={() => setOpen(false)}
          rows={
            <div style={{ display: 'flex', flexDirection: 'column', gap: phone ? 0 : dp(6) }}>
              {PLAYER_MENU_KEYS.map((key, i) => {
                const on = !playerMenuHidden.includes(key)
                return (
                  <div key={key} data-testid={`player-menu-${key}`} role="switch" aria-checked={on}
                    {...station(() => setTvSettings({ playerMenuHidden: togglePlayerMenuKey(playerMenuHidden, key) }), undefined, i === 0 ? { 'data-init': '' } : undefined)}
                    style={{ minHeight: phone ? 48 : dp(56), padding: phone ? '0 14px' : `0 ${dp(18)}px`, borderRadius: phone ? 0 : dp(10), display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: phone ? 12 : dp(16), fontSize: phone ? 15 : dp(19), cursor: 'pointer' }}>
                    <span>{tt(LABELS[key])}</span>
                    {phone ? <MobileToggle on={on} /> : <Toggle on={on} />}
                  </div>
                )
              })}
            </div>
          }
        />
      ) : null}
    </>
  )
}
