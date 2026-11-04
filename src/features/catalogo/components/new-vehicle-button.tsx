'use client'

import { Plus } from 'lucide-react'
import { useUrlState } from '@/hooks/use-url-state'

/**
 * Botón "+" para el slot `searchTrailing` de `FilterShell`, compartido por
 * China, Oficina y Dealer: el contrato `?nuevo=1` → abrir el editor es idéntico en
 * los tres, y nunca se montan a la vez. Solo escribe la URL — quien la lee y
 * abre el modal es cada catalog client (`OfficeCatalogClient`/`ChinaCatalogClient`/`DealerCatalogClient`).
 */
export function NewVehicleButton() {
  const [, setNuevo] = useUrlState('nuevo', { history: 'push' })

  return (
    <button
      type="button"
      onClick={() => setNuevo('1')}
      aria-label="Nuevo vehículo"
      title="Nuevo vehículo"
      className="btn btn-copper h-11 w-11 shrink-0 p-0"
    >
      <Plus size={18} />
    </button>
  )
}
