/**
 * Los hex de DATO que hoy están sueltos en los componentes del editor
 * (docs/rediseno/plantillas-tarjeta-plan.md §9.c) — no son tokens de tema:
 * son valores de partida de la PLANTILLA (`definition.palette`), que es hex
 * por diseño y sin modo oscuro. Centralizarlos acá es lo que permite
 * verificar con un `grep` sin excepciones que ningún componente del editor
 * escribe un hex a mano (§9.d).
 */

/** Color de un token de paleta recién creado — el admin lo ajusta después
 *  con el `ColorPicker` (`palette-panel.tsx:42`). */
export const DEFAULT_NEW_PALETTE_COLOR: `#${string}` = '#cccccc'

/** Caída de una muestra que referencia un token sin color definido
 *  (`field-controls.tsx:188`). */
export const SWATCH_FALLBACK_HEX: `#${string}` = '#ffffff'

/** Caída del punto de color de un rol sin estilo resuelto
 *  (`field-controls.tsx:225`). */
export const ROLE_SWATCH_FALLBACK_HEX = '#fff'

/** Caída de `normalizeHexColor` para un hex que no matchea ni 3 ni 6 dígitos
 *  (`field-controls.tsx:53`). */
export const INVALID_HEX_FALLBACK: `#${string}` = '#000000'

/**
 * 3 o 6 dígitos hex → siempre 6, en minúscula. Cualquier otra cosa cae a
 * `INVALID_HEX_FALLBACK` — el `ColorPicker` siempre entrega un valor válido,
 * así que esto sólo protege contra un borrador escrito por fuera del editor.
 */
export function normalizeHexColor(hex: string): `#${string}` {
  const h = hex.trim().toLowerCase()
  if (/^#[0-9a-f]{3}$/.test(h)) {
    return `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` as `#${string}`
  }
  if (/^#[0-9a-f]{6}$/.test(h)) {
    return h as `#${string}`
  }
  return INVALID_HEX_FALLBACK
}
