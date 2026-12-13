'use client'

/**
 * GRUPPER I INSTÄLLNINGARNA (2026-12-13): Visa bara favoriter och Ordna
 * grupper. Dölja, visa alla och invertera grupper bor per spellista i
 * kategoriväljaren (tv-curation-picker.tsx); här ordnas de som visas.
 *
 * Ordna grupper utgår från den ordning som visas just nu (vilket gruppläge
 * som helst). Första flytten sparar hela ordningen och slår om
 * gruppordningen till Egen ordning; Återställ går tillbaka till spellistans.
 */
import { useState } from 'react'
import type { LiveTvModel } from '../live-tv-model'
import { moveGroup } from '../group-order'
import { Heading, Row } from './settings-tabs'
import { PickerPanel } from './picker-panel'
import { TV, Toggle, dp, station } from './tv-ui'
import { setTvSettings, useTvSettings } from './tv-settings-store'
import type { TvNav } from './tv-shell'
import type { TvStringKey } from './tv-strings'

type TT = (key: TvStringKey, vars?: Record<string, string | number>) => string

export function GroupsSection({ model, nav, tt, phone = false }: { model: Pick<LiveTvModel, 'groups'>; nav: Pick<TvNav, 'pushLayer'>; tt: TT; phone?: boolean }) {
  const settings = useTvSettings()
  const [arranging, setArranging] = useState(false)
  const move = (name: string, delta: -1 | 1) => {
    setTvSettings({ groupCustomOrder: moveGroup(model.groups, name, delta), groupOrder: 'custom' })
  }
  const btn = { width: phone ? 40 : dp(48), height: phone ? 40 : dp(48), minHeight: phone ? 40 : dp(48), borderRadius: 999, background: TV.s10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: phone ? 16 : dp(20), cursor: 'pointer', flexShrink: 0 } as const
  return (
    <section data-testid="settings-groups" style={{ display: 'flex', flexDirection: 'column', gap: phone ? 0 : dp(10), marginTop: phone ? 0 : dp(18) }}>
      <Heading phone={phone}>{tt('categories')}</Heading>
      <Row phone={phone} testId="setting-favouritesOnly" label={tt('settingFavouritesOnly')} right={<Toggle on={settings.favouritesOnly} />} onOk={() => setTvSettings({ favouritesOnly: !settings.favouritesOnly })} />
      <Row phone={phone} testId="setting-arrangeGroups" label={tt('arrangeGroups')} right={settings.groupOrder === 'custom' ? tt('groupOrderCustom') : '›'} onOk={() => setArranging(true)} />
      {arranging ? (
        <PickerPanel
          nav={nav}
          title={tt('arrangeGroups')}
          testId="group-arrange"
          chips={<div style={{ fontSize: phone ? 14 : dp(17), color: TV.muted, lineHeight: 1.4 }}>{tt('arrangeGroupsHint')}</div>}
          onClose={() => setArranging(false)}
          rows={
            <div style={{ display: 'flex', flexDirection: 'column', gap: phone ? 0 : dp(6) }}>
              <div data-testid="group-arrange-reset" {...station(() => setTvSettings({ groupCustomOrder: [], groupOrder: 'playlist' }), undefined, { 'data-init': '' })}
                style={{ minHeight: phone ? 48 : dp(56), padding: phone ? '0 14px' : `0 ${dp(18)}px`, borderRadius: phone ? 0 : dp(10), display: 'flex', alignItems: 'center', fontSize: phone ? 15 : dp(19), color: TV.accText, cursor: 'pointer' }}>
                {tt('resetGroupOrder')}
              </div>
              {model.groups.map((group, index) => (
                <div key={group} data-testid={`group-arrange-row-${group}`} style={{ minHeight: phone ? 48 : dp(56), padding: phone ? '0 14px' : `0 ${dp(18)}px`, display: 'flex', alignItems: 'center', gap: phone ? 8 : dp(10), fontSize: phone ? 15 : dp(19) }}>
                  <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{group}</span>
                  <div data-testid={`group-up-${group}`} aria-label={tt('moveUp')} title={tt('moveUp')} {...station(() => move(group, -1))} style={{ ...btn, opacity: index === 0 ? 0.35 : 1 }}>▲</div>
                  <div data-testid={`group-down-${group}`} aria-label={tt('moveDown')} title={tt('moveDown')} {...station(() => move(group, 1))} style={{ ...btn, opacity: index === model.groups.length - 1 ? 0.35 : 1 }}>▼</div>
                </div>
              ))}
            </div>
          }
        />
      ) : null}
    </section>
  )
}
