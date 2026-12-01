import { S } from './strings'

/// Detaljsidans åtgärd utan komponenten (ren, testbar). `tv: true`: panelen är
/// byggd för fjärren, så värden ritar knappen i TV:ns rad bredvid Spela.
export const DETAILS_ACTION = { id: 'wetrakr-details', label: S.pluginName, tv: true } as const
