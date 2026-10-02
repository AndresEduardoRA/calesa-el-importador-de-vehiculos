/**
 * Adónde va el foco en la hoja editable del proyecto (`ItemsSheet`), como en el
 * Excel: **Tab** avanza a la celda de al lado (y al final de la fila baja a la
 * primera de la siguiente), **Enter** baja por la misma columna, las **flechas**
 * se mueven de a una celda. Pasado el último repuesto se llega a la fila de
 * «agregar»; antes del primero no se va a ningún lado.
 *
 * Puro: recibe la forma de la grilla y una función que dice si una celda se puede
 * enfocar (la fase de un repuesto que no se puede mover, por ejemplo, no tiene
 * botón); devuelve a dónde ir. El DOM lo mueve el componente.
 */

export type GridKey =
  'Tab' | 'Enter' | 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'

export interface CellPos {
  row: number
  col: number
}

export type GridMove =
  | { kind: 'cell'; row: number; col: number }
  /** La fila de «agregar un repuesto» que cierra la tabla. */
  | { kind: 'add' }
  /** El botón que abre el drawer del repuesto de esa fila (a la izquierda de la primera columna). */
  | { kind: 'open'; row: number }
  | { kind: 'stay' }

export function isGridKey(key: string): key is GridKey {
  return (
    key === 'Tab' ||
    key === 'Enter' ||
    key === 'ArrowUp' ||
    key === 'ArrowDown' ||
    key === 'ArrowLeft' ||
    key === 'ArrowRight'
  )
}

export function moveFrom(
  pos: CellPos,
  key: GridKey,
  reverse: boolean,
  rows: number,
  cols: number,
  isFocusable: (row: number, col: number) => boolean,
): GridMove {
  /** El primer enfocable yendo en `dir` por el recorrido lineal fila a fila. */
  function linear(dir: 1 | -1): GridMove {
    let index = pos.row * cols + pos.col + dir
    while (index >= 0 && index < rows * cols) {
      const row = Math.floor(index / cols)
      const col = index % cols
      if (isFocusable(row, col)) {
        return { kind: 'cell', row, col }
      }
      index += dir
    }
    return dir === 1 ? { kind: 'add' } : { kind: 'stay' }
  }

  /** El primer enfocable de la misma columna yendo hacia abajo o hacia arriba. */
  function vertical(dir: 1 | -1): GridMove {
    let row = pos.row + dir
    while (row >= 0 && row < rows) {
      if (isFocusable(row, pos.col)) {
        return { kind: 'cell', row, col: pos.col }
      }
      row += dir
    }
    return dir === 1 ? { kind: 'add' } : { kind: 'stay' }
  }

  switch (key) {
    case 'Tab':
      return linear(reverse ? -1 : 1)
    case 'Enter':
      return vertical(reverse ? -1 : 1)
    case 'ArrowDown':
      return vertical(1)
    case 'ArrowUp':
      return vertical(-1)
    case 'ArrowRight': {
      for (let col = pos.col + 1; col < cols; col += 1) {
        if (isFocusable(pos.row, col)) {
          return { kind: 'cell', row: pos.row, col }
        }
      }
      return { kind: 'stay' }
    }
    case 'ArrowLeft': {
      for (let col = pos.col - 1; col >= 0; col -= 1) {
        if (isFocusable(pos.row, col)) {
          return { kind: 'cell', row: pos.row, col }
        }
      }
      return { kind: 'open', row: pos.row }
    }
  }
}
