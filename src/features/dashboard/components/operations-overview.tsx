import { FileWarning, History, Lock } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { AdminInsightCard } from './admin-insight-card'
import { AdminInsightDrawers } from './admin-insight-drawers'
import { InfoModalButton } from './info-modal-button'
import { KpiTileButton } from './kpi-tile-button'
import { OperationsDrawers } from './operations-drawers'
import { SectionDrawerButton } from './section-drawer'
import { UrgentListCard } from './urgent-list-card'
import type { AdminWorkQueue } from '../lib/admin-work-queue'
import {
  buildAgeBuckets,
  buildDocumentBuckets,
  sortByAgeDesc,
  sortByDocumentThenAge,
} from '../lib/admin-insights'
import type { AdminOperationsData } from '../queries/admin-operations'

/**
 * La fila de KPI + las tarjetas de insight ("Antigüedad de lo trabado", "Qué
 * documento falta más", "Lo más urgente") que reemplazan, en el rediseño del
 * mockup, a las tres tarjetas de operación que antes iban inline en el panel
 * (`OperationsPanel`). El detalle completo de cada una sigue existiendo —
 * ahora exclusivamente en sus drawers (`OperationsDrawers` +
 * `AdminInsightDrawers`, montados acá).
 *
 * La comparten el inicio de admin y el de owner sin cambios: owner ve
 * exactamente esto más sus dos bloques propios de plata (`FinanceCards`).
 */
export function OperationsOverview({
  operations,
  queue,
  notificationsTotal,
}: {
  operations: AdminOperationsData
  queue: AdminWorkQueue
  /** No leídas operativas antes del tope de la consulta. */
  notificationsTotal: number
}) {
  if (!operations.hasLogisticsAccess) {
    return (
      <EmptyState
        icon={<Lock size={32} />}
        title="Sin acceso a la logística"
        description="Tu perspectiva actual no incluye la lectura de logística, así que no hay cola de trabajo ni alertas que mostrar."
      />
    )
  }

  const blockedRows = [...queue.cola, ...queue.tercero]
  const staleRows = operations.rows.filter((r) =>
    r.signals.some((s) => s.kind === 'stale'),
  )
  const dueRows = operations.rows.filter((r) =>
    r.signals.some((s) => s.kind === 'eta_due' || s.kind === 'tax_due'),
  )
  const ageBuckets = buildAgeBuckets(blockedRows)
  const documentBuckets = buildDocumentBuckets(blockedRows)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="mb-2 flex justify-end">
          <InfoModalButton
            label="Cómo se cuentan estos números"
            subtitle="Una sola lectura de vehículos, repartida en cinco cifras"
            paragraphs={[
              'Los cinco números salen de la misma consulta de vehículos en fase logística. Un vehículo aparece en un solo bucket de trabajo: si tiene documentos cargados esperando revisión, es tuyo; si no queda nada por revisar de este lado, se asume que espera a alguien más.',
            ]}
            bullets={[
              {
                k: 'Para revisar',
                v: 'Bloqueados con al menos un documento cargado que alguien de la casa tiene que aprobar.',
              },
              {
                k: 'Esperando a un tercero',
                v: 'Bloqueados sin nada cargado: falta que el documento llegue de afuera.',
              },
              {
                k: 'Trabados',
                v: 'Superaron el límite de días configurado para su estado actual (0 = ese estado nunca vence).',
              },
              {
                k: 'Vencen esta semana',
                v: 'ETA de embarque o vencimiento de tributos dentro de la ventana de aviso configurada.',
              },
              {
                k: 'Avisos sin leer',
                v: 'Notificaciones operativas de los últimos 30 días que todavía no abriste.',
              },
            ]}
          />
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(158px,1fr))] gap-3">
          <KpiTileButton
            value={String(queue.cola.length)}
            label="Para revisar"
            panelId="cola"
          />
          <KpiTileButton
            value={String(queue.tercero.length)}
            label="Esperando a un tercero"
            panelId="tercero"
          />
          <KpiTileButton
            value={String(staleRows.length)}
            label="Trabados"
            panelId="trabados"
            tone="rust"
          />
          <KpiTileButton
            value={String(dueRows.length)}
            label="Vencen esta semana"
            panelId="vencen"
            tone="amber"
          />
          <KpiTileButton
            value={String(notificationsTotal)}
            label="Avisos sin leer"
            panelId="avisos"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-4">
        <AdminInsightCard
          icon={<History size={16} className="text-(--color-copper)" />}
          title="Antigüedad de lo trabado"
          headerMeta={`${blockedRows.length} ${blockedRows.length === 1 ? 'vehículo' : 'vehículos'}`}
          headerAction={
            <>
              <InfoModalButton
                label="Antigüedad de lo trabado"
                subtitle="Cuántos días lleva cada vehículo bloqueado en su estado actual"
                paragraphs={[
                  'Mide días en el estado actual de cada vehículo bloqueado, no días desde la compra. No usa el límite propio de cada estado (ese es el que arma la señal "Trabados"): es una lectura cruda de antigüedad, en cuatro rangos fijos.',
                ]}
                bullets={[
                  {
                    k: '≤ 7 días',
                    v: 'Recién entró al estado, todavía no es un problema.',
                  },
                  {
                    k: '8 – 15 días',
                    v: 'Dentro del plazo pero acercándose al límite habitual.',
                  },
                  {
                    k: '16 – 30 días',
                    v: 'La mayoría de los estados ya lo consideran trabado a esta altura.',
                  },
                  {
                    k: '+ 30 días',
                    v: 'Más de un mes sin moverse. Casi siempre es un documento que nadie reclamó.',
                  },
                ]}
              />
              <SectionDrawerButton id="antiguedad" label="Ver detalle" />
            </>
          }
          buckets={ageBuckets}
          emptyDescription="Ningún vehículo está bloqueado por un documento pendiente."
        />

        <AdminInsightCard
          icon={<FileWarning size={16} className="text-(--color-copper)" />}
          title="Qué documento falta más"
          headerMeta={`${blockedRows.length} ${blockedRows.length === 1 ? 'bloqueo' : 'bloqueos'}`}
          headerAction={
            <>
              <InfoModalButton
                label="Qué documento falta más"
                subtitle="Un vehículo cuenta una vez, por lo que lo traba"
                paragraphs={[
                  'Cada barra cuenta vehículos, no documentos: si a uno le faltan dos papeles, se cuenta en el primero que calculó la lectura de logística. Los motivos salen de las reglas de transición de estado, así que la barra más larga es el trámite que más plata tiene detenida.',
                ]}
              />
              <SectionDrawerButton id="bloqueos" label="Ver detalle" />
            </>
          }
          buckets={documentBuckets}
          emptyDescription="Ningún vehículo está bloqueado por un documento pendiente."
        />
      </div>

      <UrgentListCard
        rows={queue.alerts}
        headerAction={
          <>
            <InfoModalButton
              label="Lo más urgente"
              subtitle="Cómo se prioriza el patio"
              paragraphs={[
                'No se ordena por fecha sino por severidad: cada señal encendida suma peso y el vehículo con más peso sube. A igual severidad, manda el que lleva más días en su estado.',
              ]}
              bullets={[
                {
                  k: 'Bloqueado',
                  v: 'Peso 4. Falta un documento aprobado para poder avanzar.',
                },
                {
                  k: 'Tributos por vencer',
                  v: 'Peso 3. La fecha de pago de aduana está cerca o ya pasó.',
                },
                {
                  k: 'ETA cerca',
                  v: 'Peso 2. El embarque llega dentro de la ventana de aviso.',
                },
                {
                  k: 'Trabado',
                  v: 'Peso 1. Pasó el límite de días en el estado.',
                },
              ]}
            />
            <SectionDrawerButton id="alertas" label="Ver detalle" />
          </>
        }
      />

      <OperationsDrawers
        operations={operations}
        queue={queue}
        notificationsTotal={notificationsTotal}
      />
      <AdminInsightDrawers
        notifications={queue.notifications}
        notificationsTotal={notificationsTotal}
        staleRows={staleRows}
        dueRows={dueRows}
        byAge={sortByAgeDesc(blockedRows)}
        byDocument={sortByDocumentThenAge(blockedRows)}
      />
    </div>
  )
}
