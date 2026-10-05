import { Check, Clock, Info, Lock } from 'lucide-react'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import type { DecisionCardData } from '../../lib/decision-card'
import { latestDocumentByType } from '../../lib/document-progress'
import { AdvancePanel } from './advance-panel'

/**
 * La tarjeta de decisión de `1a`: la única con sombra y borde índigo, la
 * cara visible de "qué falta para seguir".
 *
 * **El botón primario abre el paso guiado** (`AdvancePanel`), no el
 * `StateChanger`: un panel lateral sobre UN destino —el del camino feliz— que
 * valida, deja subir lo que frena y confirma. `StateChanger` sigue vivo y sin
 * cambios en la cabecera de la página, que es el camino para mover a un
 * destino que **no** es el siguiente.
 *
 * **"Alcanzable ≠ desbloqueado"**: la tarjeta nombra el destino y sus
 * requisitos aunque `resolveStateTargets` no lo ofrezca (es diagnóstico, y el
 * riel hace lo mismo), pero el botón —que es acción— solo aparece si el
 * destino está entre los `targets`. Ver `isAdvanceTargetReachable`.
 *
 * `data` ya viene resuelto por `buildDecisionCard()` (`lib/decision-card.ts`):
 * este componente no decide qué frena, solo lo pinta — y le pasa esas mismas
 * filas al panel, que tampoco las recalcula.
 */
export function DecisionCard({
  data,
  reachable,
  vehicleId,
  documents,
  canWriteDocuments,
  containerNotice = null,
  onChangeState,
}: {
  data: DecisionCardData<VehicleDocumentRequirement>
  /** ¿El destino está entre los `targets` de este rol? Lo resuelve
   *  `isAdvanceTargetReachable` una sola vez, arriba, porque el alto que la
   *  barra anclada de teléfono reserva al pie de la pantalla depende de lo
   *  mismo. */
  reachable: boolean
  vehicleId: string
  /** Documentos del vehículo, `created_at desc`. */
  documents: VehicleDocumentRow[]
  canWriteDocuments: boolean
  /**
   * H9: por qué la persona queda trabada cuando la fase siguiente pide el contenedor y la actual no
   * deja asignarlo (`containerAdvanceNotice`). `null` = nada que decir.
   */
  containerNotice?: string | null
  onChangeState: (
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
}) {
  const latestByType = latestDocumentByType(documents)

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-(--color-copper)/45 bg-(--color-surface) px-5 py-4 shadow-(--shadow-theme-md)">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-semibold tracking-[0.12em] text-(--color-copper-ink) uppercase">
            Para continuar
          </p>
          <h2 className="mt-1.5 text-xl leading-tight font-semibold text-(--color-ink)">
            {data.title}
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-(--color-ink-soft)">
            {data.subtitle}
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {data.target && reachable ? (
            <>
              <AdvancePanel
                vehicleId={vehicleId}
                target={data.target}
                rows={data.rows}
                otherMissing={data.otherMissing}
                documents={documents}
                canWriteDocuments={canWriteDocuments}
                onConfirm={onChangeState}
              />
              {/* En teléfono esta misma pista viaja dentro de la barra
                  anclada, debajo del botón — acá quedaría suelta bajo una
                  tarjeta cuyo botón no se está mostrando. */}
              <span className="hidden text-[11.5px] text-(--color-ink-faint) lg:inline">
                Valida sin mover nada · podés dejar nota
              </span>
            </>
          ) : (
            data.target && (
              <span className="text-[11.5px] text-(--color-ink-faint) lg:max-w-56 lg:text-right">
                Tu rol no tiene esta transición habilitada. «Cambiar estado»,
                arriba, sigue disponible.
              </span>
            )
          )}
        </div>
      </div>

      {(data.rows.length > 0 || data.otherMissing.length > 0) && (
        <div className="flex flex-col gap-1">
          {data.rows.map((row) => {
            // Mismo criterio que el paso guiado: el vigente solo matiza el
            // motivo, nunca cambia si la fila frena. `row.blocking` manda.
            const latest = latestByType.get(row.requirement.documentTypeId)
            const inReview = row.blocking && latest?.status === 'uploaded'
            const Icon = row.blocking ? (inReview ? Clock : Lock) : Check
            return (
              <div
                key={row.requirement.documentTypeId}
                className={`flex items-center gap-3 rounded-lg border px-3.5 py-1.5 ${
                  row.blocking
                    ? 'border-(--color-rust-ink)/35 bg-(--color-rust-soft)'
                    : 'border-(--color-pine-ink)/28 bg-(--color-pine-soft)'
                }`}
              >
                <span
                  className={
                    row.blocking
                      ? 'shrink-0 text-(--color-rust-ink)'
                      : 'shrink-0 text-(--color-pine-ink)'
                  }
                >
                  <Icon size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-(--color-ink)">
                    {row.requirement.documentTypeName}
                  </p>
                  <p
                    className={`mt-0.5 text-[11.5px] ${
                      row.blocking
                        ? 'text-(--color-rust-ink)'
                        : 'text-(--color-ink-soft)'
                    }`}
                  >
                    {!row.blocking
                      ? `Aprobado. No frena el paso a ${data.target?.name ?? 'esta fase'}.`
                      : inReview
                        ? 'Subido, esperando revisión. Sigue frenando hasta que se apruebe.'
                        : `Falta. Sin este documento aprobado, el servidor rechaza el paso a ${data.target?.name ?? 'esta fase'}.`}
                  </p>
                </div>
                <span
                  className={`shrink-0 text-[10.5px] font-semibold tracking-[0.09em] uppercase ${
                    row.blocking
                      ? 'text-(--color-rust-ink)'
                      : 'text-(--color-pine-ink)'
                  }`}
                >
                  {row.blocking ? 'Frena' : 'Subido'}
                </span>
              </div>
            )
          })}
          {data.otherMissing.map((label) => (
            <div
              key={label}
              className="flex items-center gap-3 rounded-lg border border-(--color-rust-ink)/35 bg-(--color-rust-soft) px-3.5 py-1.5"
            >
              <span className="shrink-0 text-(--color-rust-ink)">
                <Lock size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-(--color-ink)">
                  {label}
                </p>
                <p className="mt-0.5 text-[11.5px] text-(--color-rust-ink)">
                  {`Falta. No se resuelve subiendo un documento: sin esto, el servidor rechaza el paso a ${data.target?.name ?? 'esta fase'}.`}
                </p>
              </div>
              <span className="shrink-0 text-[10.5px] font-semibold tracking-[0.09em] text-(--color-rust-ink) uppercase">
                Frena
              </span>
            </div>
          ))}
        </div>
      )}

      {containerNotice && (
        <p
          role="status"
          data-testid="container-advance-notice"
          className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3.5 py-2 text-[12.5px] leading-relaxed text-(--color-ink-soft)"
        >
          {containerNotice}
        </p>
      )}

      <div className="flex items-center gap-2.5 border-t border-(--color-line) pt-2.5">
        <Info size={14} className="shrink-0 text-(--color-ink-faint)" />
        <p className="text-xs text-(--color-ink-faint)">
          Lo que frena la salida son los documentos, datos y esperas que pide la
          fase{' '}
          <strong className="font-semibold text-(--color-ink-soft)">
            destino
          </strong>
          , no la actual — igual que valida el servidor.
        </p>
      </div>
    </div>
  )
}
