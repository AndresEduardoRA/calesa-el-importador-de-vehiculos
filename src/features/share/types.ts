/**
 * Los cinco modos de cambio de una cotización — mismo vocabulario que
 * `ExchangeMode` (`configuracion/lib/quote-settings.ts`), duplicado a
 * propósito acá: `share` no depende de `cotizaciones` (ver docblock de
 * `quote-share.ts`) y tampoco puede depender de `configuracion` sin invertir
 * la dirección ya establecida (`configuracion/actions/card-template-actions.ts`
 * importa de `share` — nunca al revés, CLAUDE.md "Dirección de dependencia
 * entre features"). Fuente única DENTRO de `share`: antes cada archivo
 * repetía el literal por su cuenta.
 */
export type ShareExchangeMode =
  'official' | 'blue' | 'unified' | 'both' | 'customs'

/** Formato de lienzo del editor de imagen (ver `ART_FORMATS`). */
export type ArtFormat = {
  key: 'story' | 'square' | 'portrait' | 'landscape' | 'wide'
  label: string
  width: number
  height: number
}
