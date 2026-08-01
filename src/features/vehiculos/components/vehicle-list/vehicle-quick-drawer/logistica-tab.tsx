'use client'

import { useEffect, useState } from 'react'
import { Loader2, Lock } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { VehicleStateHistoryCard } from '@/features/vehiculos/components/vehicle-detail-sections'
import {
  fetchVehicleLogisticsSummary,
  type VehicleLogisticsSummary,
} from '@/features/vehiculos/queries/vehicle-logistics-summary.client'

const EMPTY: VehicleLogisticsSummary = {
  hasAccess: false,
  history: [],
  allStates: [],
  pendingReviewCount: 0,
}

/**
 * Resumen de logística del drawer rápido: timeline + conteo de documentos por
 * revisar, sin acciones. Para editar documentos/gastos, "Ver página completa"
 * (footer del drawer) lleva a la tab Logística real.
 */
export function LogisticaResumenTab({ vehicleId }: { vehicleId: string }) {
  const [loaded, setLoaded] = useState(false)
  const [summary, setSummary] = useState<VehicleLogisticsSummary>(EMPTY)

  useEffect(() => {
    let canceled = false
    fetchVehicleLogisticsSummary(vehicleId).then((res) => {
      if (!canceled) {
        setSummary(res)
        setLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [vehicleId])

  if (!loaded) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 size={18} className="animate-spin text-(--color-ink-faint)" />
      </div>
    )
  }

  if (!summary.hasAccess) {
    return (
      <EmptyState
        icon={<Lock size={24} />}
        title="Sin acceso a la logística"
        description="Solo ves el avance logístico de vehículos de tus clientes o que registraste."
      />
    )
  }

  return (
    <div className="space-y-3">
      {summary.pendingReviewCount > 0 && (
        <p className="text-sm text-(--color-ink-soft)">
          <span className="font-semibold text-(--color-copper)">
            {summary.pendingReviewCount}
          </span>{' '}
          documento(s) por revisar.
        </p>
      )}
      <VehicleStateHistoryCard
        history={summary.history}
        allStates={summary.allStates}
      />
    </div>
  )
}
