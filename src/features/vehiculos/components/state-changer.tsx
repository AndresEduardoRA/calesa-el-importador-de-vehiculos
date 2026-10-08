'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, ArrowRightLeft, Lock } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { contrastText } from '@/lib/utils'
import { usePrompt } from '@/components/ui/use-confirm'
import { VEHICLE_NOTE_MAX_BODY } from '@/features/logistica/lib/vehicle-timeline'
import type { VehicleState } from '@/types/database'

export function StateChanger({
  current,
  targets,
  blockedReasons,
  onChange,
}: {
  current: VehicleState | null
  targets: VehicleState[]
  /**
   * stateId -> motivo por el que esa transición se rechazaría en el servidor
   * (documentos, datos o esperas obligatorios que faltan). Con esto presente, el
   * estado se muestra atenuado con candado, con el motivo a la vista y en el
   * tooltip, en vez de dejar que el usuario lo descubra recién al hacer clic —
   * mismo patrón `disabledReason` de `XCell` en el cotizador. El rechazo del
   * servidor sigue siendo la fuente de verdad: si de todos modos se intenta (o
   * el motivo quedó desactualizado), el error de `change_vehicle_state()` se
   * muestra igual.
   */
  blockedReasons?: Record<string, string>
  onChange: (
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { promptText, dialog } = usePrompt()

  async function pick(target: VehicleState) {
    setError(null)
    // `null` = canceló la ventana de la nota: no se mueve nada. La nota sigue siendo
    // opcional: «Mover sin nota» (o enviar vacío) devuelve `''`.
    const note = await promptText(
      `Nota para el cambio a "${target.name}" (opcional):`,
      { skipLabel: 'Mover sin nota', maxLength: VEHICLE_NOTE_MAX_BODY },
    )
    if (note == null) {
      return
    }
    setPending(target.id)
    const res = await onChange(target.id, note || null)
    setPending(null)
    if (res.error) {
      setError(res.error)
      return
    }
    setOpen(false)
    router.refresh()
  }

  return (
    <div>
      {dialog}
      <div className="flex items-center gap-2">
        <StatePill name={current?.name ?? null} color={current?.color} />
        {targets.length > 0 && (
          <button
            onClick={() => setOpen(true)}
            className="btn btn-ghost btn-sm"
          >
            <ArrowRightLeft size={14} /> Cambiar estado
          </button>
        )}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Cambiar estado"
        size="sm"
      >
        <div className="space-y-1.5">
          <p className="px-2 py-1 text-xs text-(--color-ink-faint)">
            Transiciones disponibles:
          </p>
          {targets.map((t) => {
            const reason = blockedReasons?.[t.id]
            const blocked = reason != null
            return (
              <button
                key={t.id}
                onClick={() => !blocked && pick(t)}
                disabled={pending !== null || blocked}
                title={blocked ? reason : undefined}
                className={`flex w-full items-center justify-between rounded px-2 py-2 text-left text-sm ${
                  blocked
                    ? 'cursor-not-allowed'
                    : 'hover:bg-(--color-surface-2)'
                }`}
              >
                <span className="flex min-w-0 flex-col gap-1">
                  <span
                    className={`flex items-center gap-2 ${
                      blocked ? 'opacity-45 grayscale-[0.4]' : ''
                    }`}
                  >
                    <span
                      className="badge border-transparent"
                      style={{
                        background: t.color,
                        color: contrastText(t.color),
                      }}
                    >
                      {t.name}
                    </span>
                    {t.is_final && (
                      <span className="text-xs text-(--color-ink-faint)">
                        final
                      </span>
                    )}
                    {blocked && (
                      <Lock size={11} className="text-(--color-ink-faint)" />
                    )}
                  </span>
                  {/* El motivo, a la vista: antes sólo estaba en el tooltip, que no existe
                      en un teléfono. Es lo que la base va a decir si se intenta igual. */}
                  {blocked && (
                    <span className="text-xs leading-snug text-(--color-ink-soft)">
                      {reason}
                    </span>
                  )}
                </span>
                {pending === t.id && (
                  <Loader2 size={14} className="animate-spin" />
                )}
              </button>
            )
          })}
          {error && <p className="px-2 text-xs text-(--color-rust)">{error}</p>}
        </div>
      </Modal>
    </div>
  )
}
