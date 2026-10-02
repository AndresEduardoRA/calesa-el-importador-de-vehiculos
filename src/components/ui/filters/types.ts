/**
 * Esquema declarativo del panel de filtros (sidebar en desktop, bottom-sheet en
 * mobile). Cada página describe *qué* se filtra; el panel resuelve el render,
 * los chips activos, el contador y la escritura en la URL.
 *
 * Los esquemas se construyen en el `lib/` de cada feature con las opciones
 * dinámicas que le pasa la página (estados, puertos, etiquetas, asesores).
 */

export interface FilterOptionItem {
  value: string
  label: string
  /** Punto de color a la izquierda (estados de vehículo, etiquetas de lead). */
  color?: string | undefined
}

interface FilterFieldBase {
  /** Etiqueta del control. Se oculta si el grupo tiene un solo campo homónimo. */
  label: string
}

/** Checkboxes multi-valor; el param viaja como CSV. */
export interface MultiFilterField extends FilterFieldBase {
  kind: 'multi'
  param: string
  options: FilterOptionItem[]
  /** Añade un buscador dentro del grupo (listas largas: ciudades, asesores). */
  searchable?: boolean | undefined
  /** Colapsa la lista a N opciones con un "Ver más". */
  collapseAfter?: number | undefined
}

/** Selección única (radio): un param, un valor. Volver a pulsar lo desactiva. */
export interface SingleFilterField extends FilterFieldBase {
  kind: 'single'
  param: string
  options: FilterOptionItem[]
}

/** Rango numérico abierto por ambos lados. */
export interface RangeFilterField extends FilterFieldBase {
  kind: 'range'
  minParam: string
  maxParam: string
  placeholderMin?: string | undefined
  placeholderMax?: string | undefined
  step?: string | undefined
  /** Prefijo mostrado en el chip activo (ej. `$`). */
  unit?: string | undefined
}

/** Rango de fechas (`<input type="date">`, `YYYY-MM-DD` en la URL). */
export interface DateRangeFilterField extends FilterFieldBase {
  kind: 'date-range'
  fromParam: string
  toParam: string
}

/** Sí / No / indiferente sobre una columna booleana o una presencia. */
export interface BoolFilterField extends FilterFieldBase {
  kind: 'bool'
  param: string
  trueLabel: string
  falseLabel: string
}

/**
 * Texto libre (un param, un valor): «contiene». Para campos con demasiados
 * valores para una lista de checkboxes (cliente, VIN, contenedor). Se confirma
 * al salir del campo o con Enter, como el rango: no navega por cada tecla.
 */
export interface TextFilterField extends FilterFieldBase {
  kind: 'text'
  param: string
  placeholder?: string | undefined
}

export type FilterField =
  | MultiFilterField
  | SingleFilterField
  | RangeFilterField
  | DateRangeFilterField
  | BoolFilterField
  | TextFilterField

/** Accordion del panel: un título y los campos que agrupa. */
export interface FilterGroupDef {
  id: string
  label: string
  defaultOpen?: boolean | undefined
  fields: FilterField[]
}

/** Chip removible derivado de un filtro activo. */
export interface ActiveFilterChip {
  key: string
  label: string
  color?: string | undefined
  /** Params a borrar al quitar el chip. */
  clear: { param: string; value: string | null }[]
}

/** Selector de orden que acompaña al buscador (opcional por página). */
export interface FilterSortConfig {
  param: string
  label: string
  options: { value: string; label: string }[]
}

/** Params que un grupo controla — usado para contar activos y limpiar. */
export function fieldParams(field: FilterField): string[] {
  switch (field.kind) {
    case 'multi':
    case 'single':
    case 'bool':
    case 'text':
      return [field.param]
    case 'range':
      return [field.minParam, field.maxParam]
    case 'date-range':
      return [field.fromParam, field.toParam]
  }
}
