'use client'

import { useState } from 'react'
import { Card } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { DepreciationTableEditor } from '@/features/cotizaciones/components/depreciation-table-editor'
import {
  createDepreciationFactor,
  updateDepreciationFactor,
  deleteDepreciationFactor,
} from '@/features/configuracion/actions/depreciation-actions'
import type { DepreciationScope } from '@/features/configuracion/types'

const USA_TABS = [
  { value: 'usa', label: 'Auto / híbrido / USA → Chile' },
  { value: 'usa_moto', label: 'Motos' },
] as const

/**
 * Alta/edición/baja de `quote_depreciation_factors`, montado dentro del
 * cotizador — antes vivía en la ruta `/cotizaciones/depreciacion`. El
 * disparador que abre este modal (ver `dpSection` en usa/china
 * `quote/index.tsx`) ya filtra por `canEdit`, así que a diferencia de
 * `TaxModal` no hace falta un modo de solo lectura acá adentro.
 *
 * Nunca muestra las tres variantes juntas: China no tiene pestañas (una sola
 * tabla), USA elige entre `usa`/`usa_moto` con `SegmentedControl`, abriendo
 * en la que corresponde al vehículo actual (`initialScope`).
 */
export function DepreciationModal({
  open,
  onClose,
  initialScope,
}: {
  open: boolean
  onClose: () => void
  initialScope: DepreciationScope
}) {
  const { depreciationRows } = useQuoteDefaults()
  const isUsaVariant = initialScope !== 'china'

  const [activeScope, setActiveScope] =
    useState<DepreciationScope>(initialScope)
  // Reabrir con otro `initialScope` (ej. cambió de moto a auto mientras
  // estaba cerrado) resetea la pestaña activa. Se decide en el render, sin
  // efecto, igual que `use-tax-reference.ts`.
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setActiveScope(initialScope)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Factores de depreciación"
      size="lg"
    >
      <div className="space-y-4">
        <Card className="p-4">
          <p className="text-sm text-(--color-ink-soft)">
            Editar estos factores{' '}
            <strong>no altera ninguna cotización guardada</strong>: el factor
            usado al cotizar queda congelado en esa cotización y nunca se
            recalcula. Esto solo cambia qué se ofrece en el cotizador de acá en
            adelante.
          </p>
        </Card>

        {isUsaVariant && (
          <SegmentedControl
            options={USA_TABS}
            value={activeScope}
            onChange={(v) => setActiveScope(v as DepreciationScope)}
            size="sm"
            ariaLabel="Variante de depreciación USA"
          />
        )}

        <DepreciationTableEditor
          scopes={isUsaVariant ? [activeScope] : ['china']}
          tables={depreciationRows}
          onCreate={createDepreciationFactor}
          onUpdate={updateDepreciationFactor}
          onDelete={deleteDepreciationFactor}
        />
      </div>
    </Modal>
  )
}
