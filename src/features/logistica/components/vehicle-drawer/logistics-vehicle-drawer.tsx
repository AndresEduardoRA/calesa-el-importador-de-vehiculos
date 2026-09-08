'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ExternalLink,
  FileStack,
  Info,
  Link2,
  Loader2,
  Route,
  Wallet,
} from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import {
  DocumentChecklistPanel,
  MarginCard,
} from '@/features/vehiculos/components/vehicle-detail'
import { LogisticsStepList } from '../stepper'
import type { LogisticsDrawerContext } from '../../queries/logistics-drawer-context'
import {
  fetchLogisticsVehicleDrawer,
  type LogisticsVehicleDrawerData,
} from '../../queries/logistics-vehicle-drawer.client'
import { LogisticsDrawerResumenTab } from './resumen-tab'
import { LogisticsDrawerRelacionesTab } from './relaciones-tab'

/** Identidad mínima para el título del drawer mientras carga el detalle —
 *  la lista y el tablero pasan sus propias filas, que ya traen estos tres
 *  campos con nombres distintos entre sí; el caller los normaliza acá. */
export interface LogisticsDrawerVehicle {
  id: string
  lot: string
  name: string
}

/**
 * Drawer de logística: el centro de operación de UN vehículo. Cinco tabs —
 * Resumen (fase, cadena de custodia, semáforo), Flujo (mini-stepper),
 * Documentos (checklist por etapa, con subida y revisión), Costos (margen) y
 * Relaciones (ficha comercial, cliente y cotizaciones).
 *
 * **Hasta F9 era deliberadamente de solo lectura** y mandaba a quien opera
 * logística fuera del módulo para cualquier acción. El rediseño invierte esa
 * premisa: lo único que sigue navegando afuera es **editar** una cotización, y
 * eso vuelve solo porque el drawer vive en la URL y `useCurrentReturnTo()` lo
 * captura entero (tab y sub-vista incluidas).
 *
 * Sigue sin ser `VehicleQuickDrawer`: aquella es la superficie del asesor y
 * esta la de quien opera. La diferencia ahora es de encuadre, no de permisos —
 * la ficha comercial completa está a un clic, dentro de Relaciones, sin apilar
 * un segundo `Drawer`.
 *
 * Montado UNA vez fuera del `.map()`, con `selected` — mismo esqueleto que
 * `ShipmentDrawer`/`CustomsDrawer`. El detalle se trae on-demand al abrir
 * (`fetchLogisticsVehicleDrawer`), no en el bundle de la lista/el tablero.
 */
export function LogisticsVehicleDrawer({
  vehicle,
  onClose,
  context,
  paramPrefix,
}: {
  vehicle: LogisticsDrawerVehicle | null
  onClose: () => void
  /** Sesión y permisos que necesitan las superficies prestadas de otras
   *  features (ficha, lead, cotización) y el checklist. Lo resuelve la página
   *  con `getLogisticsDrawerContext()` y baja por props — ningún componente
   *  consulta permisos ni compara `role` por su cuenta. */
  context: LogisticsDrawerContext
  /**
   * Prefijo de los params de URL de este drawer; sin él, todo es estado local.
   *
   * Son siete niveles anidados (tab · sub-vista · y las tabs internas de la
   * ficha, el lead y la cotización), así que se derivan de un prefijo en vez de
   * pasarse uno por uno como hacen `QuoteQuickDrawer` y compañía: con dos son
   * props legibles, con siete son ruido. Con `'v'` la URL queda
   * `?v=…&vtab=relaciones&vrel=lead&vltab=cotizaciones`.
   */
  paramPrefix?: string | undefined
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

  // El checklist sube y revisa documentos, y eso cambia el progreso, los
  // motivos de bloqueo y las próximas fases. Su hook cae a `router.refresh()`
  // si no le pasan nada, que refresca el Server Component de la lista pero no
  // este estado: sin este refetch el checklist quedaría desactualizado hasta
  // cerrar y reabrir.
  const vehicleId = vehicle?.id ?? null
  const refetch = useCallback(() => {
    if (!vehicleId) {
      return
    }
    void fetchLogisticsVehicleDrawer(vehicleId).then(setDetail)
  }, [vehicleId])

  const tabs: DetailTabItem[] = detail
    ? [
        {
          key: 'resumen',
          label: 'Resumen',
          showLabel: false,
          icon: <Info size={14} />,
          content: <LogisticsDrawerResumenTab detail={detail} />,
        },
        {
          key: 'flujo',
          label: 'Flujo',
          showLabel: false,
          icon: <Route size={14} />,
          // Los pasos vienen ya derivados de la query con la MISMA
          // `deriveLogisticsSteps` que alimenta el detalle completo: el
          // stepper es presentacional y acá tampoco deriva nada.
          content: <LogisticsStepList steps={detail.steps} />,
        },
        {
          key: 'documentos',
          label: 'Documentos',
          showLabel: false,
          icon: <FileStack size={14} />,
          complete:
            detail.docsProgress.expected > 0 &&
            detail.docsProgress.approved >= detail.docsProgress.expected,
          // El mismo panel del detalle de vehículo, no una segunda versión
          // "de drawer": subir, aprobar y rechazar son sus acciones de
          // siempre, con el permiso resuelto server-side.
          content: (
            <DocumentChecklistPanel
              vehicleId={detail.id}
              documents={detail.documents}
              requirementsByState={detail.requirementsByState}
              steps={detail.steps}
              currentState={detail.currentState}
              canWrite={context.canWriteDocuments}
              onChanged={refetch}
            />
          ),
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
        {
          key: 'relaciones',
          label: 'Relaciones',
          showLabel: false,
          icon: <Link2 size={14} />,
          content: (
            <LogisticsDrawerRelacionesTab
              vehicleId={detail.id}
              context={context}
              onCloseDrawer={onClose}
              {...(paramPrefix
                ? {
                    relParam: `${paramPrefix}rel`,
                    vehicleTabParam: `${paramPrefix}ftab`,
                    vehicleQuoteParam: `${paramPrefix}fcot`,
                    leadTabParam: `${paramPrefix}ltab`,
                    quoteTabParam: `${paramPrefix}qtab`,
                    quoteHistoryParam: `${paramPrefix}qhist`,
                  }
                : {})}
            />
          ),
        },
      ]
    : []

  return (
    <Drawer
      open={vehicle !== null}
      onClose={onClose}
      title={vehicle ? `${vehicle.name} · Lote ${vehicle.lot}` : 'Vehículo'}
      size="lg"
      footer={
        vehicle && context.canOpenLogisticsDetail ? (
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
        <DetailTabs
          key={detail.id}
          tabs={tabs}
          ariaLabel="Detalle logístico del vehículo"
          {...(paramPrefix ? { urlParam: `${paramPrefix}tab` } : {})}
        />
      )}
    </Drawer>
  )
}
