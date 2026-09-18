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

/**
 * Cada origen tiene dos variantes (auto vs. moto) y elige entre ellas con el
 * mismo `SegmentedControl` — a qué familia pertenece un scope y qué pestañas
 * mostrarle es lo único que cambia entre orígenes.
 */
const TABS_BY_FAMILY = {
  usa: [
    { value: 'usa', label: 'Auto / híbrido / USA → Chile' },
    { value: 'usa_moto', label: 'Motos' },
  ],
  china: [
    { value: 'china', label: 'Autos' },
    { value: 'china_moto', label: 'Motos' },
  ],
} as const satisfies Record<
  string,
  readonly { value: DepreciationScope; label: string }[]
>

function scopeFamily(scope: DepreciationScope): keyof typeof TABS_BY_FAMILY {
  return scope.startsWith('usa') ? 'usa' : 'china'
}

/**
 * Alta/edición/baja de `quote_depreciation_factors`, montado dentro del
 * cotizador — antes vivía en la ruta `/cotizaciones/depreciacion`. El
 * disparador que abre este modal (ver `dpSection` en usa/china
 * `quote/index.tsx`) ya filtra por `canEdit`, así que a diferencia de
 * `TaxModal` no hace falta un modo de solo lectura acá adentro.
 *
 * Nunca muestra las cuatro variantes juntas: cada origen (USA/China) elige
 * entre su auto y su moto con `SegmentedControl`, abriendo en la que
 * corresponde al vehículo actual (`initialScope`).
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
  const tabs = TABS_BY_FAMILY[scopeFamily(initialScope)]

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

        <SegmentedControl
          options={tabs}
          value={activeScope}
          onChange={(v) => setActiveScope(v as DepreciationScope)}
          size="sm"
          ariaLabel="Variante de depreciación"
        />

        <DepreciationTableEditor
          scopes={[activeScope]}
          tables={depreciationRows}
          onCreate={createDepreciationFactor}
          onUpdate={updateDepreciationFactor}
          onDelete={deleteDepreciationFactor}
        />
      </div>
    </Modal>
  )
}
