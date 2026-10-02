/**
 * Teclado de la hoja: moverse entre las filas de repuestos (no entre las filas
 * separadoras de cada vehículo). Puro: devuelve a qué fila ir; el componente
 * mueve el foco.
 *
 *  ↑ / ↓       fila anterior / siguiente
 *  Inicio/Fin  primera / última
 *  Re Pág/Av Pág  saltar `PAGE_JUMP` filas
 *
 * No «da la vuelta» en los bordes: en la primera fila, ↑ se queda donde está.
 */

export const PAGE_JUMP = 10

export type SheetNavKey =
  'ArrowUp' | 'ArrowDown' | 'Home' | 'End' | 'PageUp' | 'PageDown'

export function isSheetNavKey(key: string): key is SheetNavKey {
  return (
    key === 'ArrowUp' ||
    key === 'ArrowDown' ||
    key === 'Home' ||
    key === 'End' ||
    key === 'PageUp' ||
    key === 'PageDown'
  )
}

/** El índice al que lleva `key` desde `current` en una lista de `count` filas. */
export function nextRowIndex(
  key: SheetNavKey,
  current: number,
  count: number,
): number {
  if (count <= 0) {
    return -1
  }
  const last = count - 1
  const from = current < 0 ? 0 : current
  switch (key) {
    case 'ArrowUp':
      return current < 0 ? 0 : Math.max(0, from - 1)
    case 'ArrowDown':
      return current < 0 ? 0 : Math.min(last, from + 1)
    case 'Home':
      return 0
    case 'End':
      return last
    case 'PageUp':
      return Math.max(0, from - PAGE_JUMP)
    case 'PageDown':
      return Math.min(last, from + PAGE_JUMP)
  }
}
