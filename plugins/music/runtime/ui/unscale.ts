/**
 * SKRIVBORDET RITAS I RIKTIGA PIXLAR (Jerry 2026-12-14: "fontstorlekar mkt
 * mindre än allt annat, playern är i mitten").
 *
 * Värden lägger sidan i en scenlåda (tvSceneBox) och ramen i en ramlåda. Båda
 * skalar sitt innehåll från TV:ns 1920 breda designrymd ned till fönstret —
 * rätt för Live TV, som är TV-gränssnittet i ett fönster. Musikens
 * skrivbordsmått (15 px text, 248 px meny) är däremot riktiga pixlar, som
 * resten av skrivbordsappen. I lådan blev de 0,63–0,73 gånger så stora, sidans
 * `position: fixed` räknades från lådan i stället för fönstret (indraget
 * dubbelt, minispelaren mitt på sidan), och `vh` blev designpixlar.
 *
 * Roten och menyn tar därför tillbaka skalan: lika stora som lådans SYNLIGA
 * yta (`--tv-scene-box-vw/vh`, skärmpixlar) och skalade med 1/skalan, så
 * nettot är exakt 1. Transformen gör dem också till ankare för `fixed`-barn,
 * så Spelas nu, kön och bakgrunden fyller sidans yta bredvid menyn.
 *
 * Reglerna gäller bara INNE i en låda. Utan låda (äldre värd) ritas sidan som
 * förut. TV och telefon bär inte attributet.
 */
export const UNSCALED_ATTR = 'data-music-unscaled'
/** Sidans rullande lager (skrivbordet). Utan scenlåda är det `display: contents`. */
export const SCROLL_ATTR = 'data-music-scroll'
const S = 'var(--tv-scene-box-scale, 1)'
export const UNSCALE_CSS =
  `[data-tv-scene-box="1"] [${UNSCALED_ATTR}="page"]{position:absolute!important;top:0;left:0;width:var(--tv-scene-box-vw);height:var(--tv-scene-box-vh);min-height:0!important;transform:scale(calc(1 / ${S}));transform-origin:0 0;overflow:hidden}` +
  // Rullningen bor i ett inre lager. Roten är ankare för `fixed`-barnen, och
  // ett ankare som själv rullar tar dem med sig: Spelas nu åkte upp ur bild
  // när man rullade över den (Jerry 2026-12-14).
  `[data-tv-scene-box="1"] [${UNSCALED_ATTR}="page"]>[${SCROLL_ATTR}]{display:flex!important;flex-direction:column;flex:1 1 auto;min-height:0;height:100%;overflow-y:auto;overscroll-behavior:contain}` +
  // Menyn: platsen (slot) håller layoutbredden i designpixlar så värdens
  // mätning ger rätt skärmbredd; själva menyn ritas i riktiga pixlar ovanpå.
  `[data-tv-scene-box="frame"] [${UNSCALED_ATTR}="rail-slot"]{position:relative;height:100%;width:calc(var(--music-rail-w) / ${S})}` +
  `[data-tv-scene-box="frame"] [${UNSCALED_ATTR}="rail"]{position:absolute;top:0;left:0;height:calc(100% * ${S})!important;transform:scale(calc(1 / ${S}));transform-origin:0 0}`
