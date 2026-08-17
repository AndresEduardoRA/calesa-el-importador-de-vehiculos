'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, Info, Loader2, Wallet } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import { MarginCard } from '@/features/vehiculos/components/vehicle-detail'
import {
  fetchLogisticsVehicleDrawer,
  type LogisticsVehicleDrawerData,
} from '../../queries/logistics-vehicle-drawer.client'
import { LogisticsDrawerResumenTab } from './resumen-tab'

/** Identidad mínima para el título del drawer mientras carga el detalle —
 *  la lista y el tablero pasan sus propias filas, que ya traen estos tres
 *  campos con nombres distintos entre sí; el caller los normaliza acá. */
export interface LogisticsDrawerVehicle {
  id: string
  lot: string
  name: string
}

/**
 * Drawer de logística: resumen del avance de UN vehículo (fase, cadena de
 * custodia, semáforo documental, próximas fases, costos), no la ficha
 * comercial completa — es la superficie de "ver rápido" de quien opera
 * logística, deliberadamente distinta de `VehicleQuickDrawer`
 * (`vehiculos`), que es la del asesor y arrastra cotizaciones, seguimientos y
 * fotos que acá no pintan nada.
 *
 * Montado UNA vez fuera del `.map()`, con `selected` — mismo esqueleto que
 * `ShipmentDrawer`/`CustomsDrawer`. El detalle se trae on-demand al abrir
 * (`fetchLogisticsVehicleDrawer`), no en el bundle de la lista/el tablero.
 */
export function LogisticsVehicleDrawer({
  vehicle,
  onClose,
  canOpenLogisticsDetail,
}: {
  vehicle: LogisticsDrawerVehicle | null
  onClose: () => void
  /** Solo bajo perspectiva admin/owner — la página lo resuelve con
   *  `getPerspective()` (server) y lo baja por prop, mismo criterio que el
   *  link de la ficha de vehículo (Fase 2) y que la página de detalle
   *  logístico (Fase 1) en la que este botón entra. */
  canOpenLogisticsDetail: boolean
}) {
  const [detail, setDetail] = useState<LogisticsVehicleDrawerData | null>(null)

  // Descarta el detalle del vehículo anterior en cuanto cambia la selección
  // — mismo criterio que ShipmentDrawer/OperationsBoard (setState síncrono en
  // el cuerpo del render, no en el efecto, para no disparar el warning de
  // cascading-render).
  const [prevVehicleId, setPrevVehicleId] = useState<string | null>(null)
  if ((vehicle?.id ?? null) !== prevVehicleId) {
    setPrevVehicleId(vehicle?.id ?? null)
    setDetail(null)
  }
  const loading = vehicle !== null && detail === null

  useEffect(() => {
    if (!vehicle) {
      return
    }
    let canceled = false
    fetchLogisticsVehicleDrawer(vehicle.id).then((d) => {
      if (!canceled) {
        setDetail(d)
      }
    })
    return () => {
      canceled = true
    }
  }, [vehicle])

  const tabs: DetailTabItem[] = detail
    ? [
        {
          key: 'resumen',
          label: 'Resumen',
          showLabel: false,
          icon: <Info size={14} />,
          content: <LogisticsDrawerResumenTab detail={detail} />,
        },
        // Sin tab de costos si `margin` es null: mismo criterio que el bloque
        // condicional de `VehicleLogisticsDetail` (RPC gateado por
        // `logistics.margin.read`, o sin datos que mostrar).
        ...(detail.margin
          ? [
              {
                key: 'costos',
                label: 'Costos',
                showLabel: false,
                icon: <Wallet size={14} />,
                content: (
                  <div className="card p-4">
                    <MarginCard margin={detail.margin} />
                  </div>
                ),
              },
            ]
          : []),
      ]
    : []

  return (
    <Drawer
      open={vehicle !== null}
      onClose={onClose}
      title={vehicle ? `${vehicle.name} · Lote ${vehicle.lot}` : 'Vehículo'}
      size="lg"
      footer={
        vehicle && canOpenLogisticsDetail ? (
          <Link
            href={`/logistica/vehiculo/${vehicle.id}`}
            className="btn btn-primary w-full justify-center gap-2"
          >
            <ExternalLink size={13} /> Abrir detalle logístico
          </Link>
        ) : undefined
      }
    >
      {loading || !detail ? (
        <div className="flex justify-center py-10">
          <Loader2
            size={20}
            className="animate-spin text-(--color-ink-faint)"
          />
        </div>
      ) : (
        <DetailTabs tabs={tabs} ariaLabel="Detalle logístico del vehículo" />
      )}
    </Drawer>
  )
}
