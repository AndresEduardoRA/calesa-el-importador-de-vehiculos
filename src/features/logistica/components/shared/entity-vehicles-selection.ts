'use client'

import { useCallback, useMemo, useState } from 'react'
import type { EntityVehicleRow } from '../../types'

export interface EntitySelection {
  /** Los ids **vivos**: siempre un subconjunto de las filas actuales. */
  selectedIds: Set<string>
  toggle: (vehicleId: string) => void
  /** Marca todas las filas seleccionables, o desmarca si ya están todas. */
  toggleAll: () => void
  /** ¿Están marcadas TODAS las seleccionables? Lo decide el hook y no el
   *  componente porque solo el hook sabe cuáles son seleccionables. */
  allSelected: boolean
  clear: () => void
}

/**
 * Selección múltiple sobre los vehículos de una entidad de operación masiva.
 * Entidad-agnóstico a propósito: no sabe si viene de un embarque o de una
 * declaración, solo de `EntityVehicleRow[]`. G8 lo hereda tal cual.
 *
 * **La selección efectiva se DERIVA intersectando con las filas actuales**, y
 * eso es lo que evita el pie fantasma. Guardar el `Set` crudo alcanzaría para
 * el caso feliz, pero deja dos agujeros reales: un vehículo que se quita del
 * embarque seguiría contando en «3 seleccionados» sin fila que lo muestre, y
 * lo mismo pasa cuando `router.refresh()` trae una lista distinta después de
 * avanzar. Derivar en cada render los cierra los dos sin un `useEffect` que
 * sincronice estado con props.
 *
 * `selectable` acota qué filas se pueden marcar (por ejemplo: solo las que
 * tienen fase actual). Las no seleccionables quedan fuera de `toggleAll` y de
 * la intersección, así que tampoco pueden colarse por el «marcar todo».
 */
export function useEntitySelection(
  vehicles: EntityVehicleRow[],
  selectable: (row: EntityVehicleRow) => boolean = () => true,
): EntitySelection {
  const [picked, setPicked] = useState<Set<string>>(new Set())

  const selectableIds = useMemo(
    () => new Set(vehicles.filter(selectable).map((v) => v.vehicleId)),
    // `selectable` suele ser una arrow inline del llamante: depender de ella
    // recalcularía en cada render. Las filas son la entrada que importa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vehicles],
  )

  const selectedIds = useMemo(() => {
    const live = new Set<string>()
    for (const id of picked) {
      if (selectableIds.has(id)) {
        live.add(id)
      }
    }
    return live
  }, [picked, selectableIds])

  const toggle = useCallback((vehicleId: string) => {
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(vehicleId)) {
        next.delete(vehicleId)
      } else {
        next.add(vehicleId)
      }
      return next
    })
  }, [])

  const toggleAll = useCallback(() => {
    setPicked((prev) => {
      const allPicked = [...selectableIds].every((id) => prev.has(id))
      return allPicked ? new Set() : new Set(selectableIds)
    })
  }, [selectableIds])

  const clear = useCallback(() => setPicked(new Set()), [])

  const allSelected =
    selectableIds.size > 0 && selectedIds.size === selectableIds.size

  return { selectedIds, toggle, toggleAll, allSelected, clear }
}
