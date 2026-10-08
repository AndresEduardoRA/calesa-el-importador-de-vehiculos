'use client'

import { useId, useState } from 'react'
import { Check } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import type {
  DocumentExpiryMode,
  DocumentTypeExpiry,
} from '@/features/logistica/lib/document-expiry'

export interface DocumentTypeExpiryChoice {
  mode: DocumentExpiryMode | null
  validityDays: number | null
  warnDays: number | null
}

/** «365» → 365; vacío → null; cualquier otra cosa → undefined (inválido). */
function parseDays(raw: string, min: number): number | null | undefined {
  const t = raw.trim()
  if (t === '') {
    return null
  }
  if (!/^\d+$/.test(t)) {
    return undefined
  }
  const n = Number(t)
  return n >= min ? n : undefined
}

/** Lo que dice el catálogo de un tipo, en una línea: «Vence · Renovar · 365 d de vigencia · avisa 30 d antes». */
export function describeDocumentTypeExpiry(
  expiry: DocumentTypeExpiry | null,
): string {
  if (!expiry) {
    return 'No vence'
  }
  return [
    'Vence',
    expiry.mode === 'renew' ? 'Renovar' : 'Pedir la renovación',
    expiry.validityDays != null
      ? `${expiry.validityDays} d de vigencia`
      : 'fecha a mano',
    expiry.warnDays
      ? `avisa ${expiry.warnDays} d antes`
      : 'avisa el día que vence',
  ].join(' · ')
}

/**
 * Qué vence en un tipo de documento (paso 5 de «chapería, llegadas y vencimientos»): el interruptor
 * «Vence», «Cuando vence: Renovar / Pedir la renovación», «Vigencia sugerida: N días desde la
 * emisión» y «Avisar N días antes». Es un borrador local: «Guardar» aparece cuando difiere de lo
 * guardado y llama a `set_document_type_expiry` (PT409 si el tipo cambió en otra pestaña).
 *
 * Sin `logistics.catalog.write` (`canWrite`) sólo se lee la línea de resumen.
 */
export function DocumentTypeExpiryFields({
  documentTypeName,
  expiry,
  canWrite,
  busy,
  onSave,
}: {
  documentTypeName: string
  expiry: DocumentTypeExpiry | null
  canWrite: boolean
  busy: boolean
  onSave: (choice: DocumentTypeExpiryChoice) => void
}) {
  const baseId = useId()
  const [on, setOn] = useState(expiry != null)
  const [mode, setMode] = useState<DocumentExpiryMode>(expiry?.mode ?? 'renew')
  const [validity, setValidity] = useState(
    expiry?.validityDays != null ? String(expiry.validityDays) : '',
  )
  const [warn, setWarn] = useState(
    expiry?.warnDays != null ? String(expiry.warnDays) : '',
  )

  if (!canWrite) {
    return (
      <p className="m-0 mt-1 text-[11px] text-(--color-ink-faint)">
        {describeDocumentTypeExpiry(expiry)}
      </p>
    )
  }

  const validityDays = parseDays(validity, 1)
  const warnDays = parseDays(warn, 0)
  const invalid = on && (validityDays === undefined || warnDays === undefined)
  const draft: DocumentTypeExpiryChoice = on
    ? {
        mode,
        validityDays: validityDays ?? null,
        warnDays: warnDays ?? null,
      }
    : { mode: null, validityDays: null, warnDays: null }
  const changed =
    draft.mode !== (expiry?.mode ?? null) ||
    draft.validityDays !== (expiry?.validityDays ?? null) ||
    draft.warnDays !== (expiry?.warnDays ?? null)

  return (
    <div className="mt-2 border-t border-(--color-line) pt-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Switch
          checked={on}
          onChange={setOn}
          ariaLabel={`Vence: ${documentTypeName}`}
          size="sm"
          disabled={busy}
        />
        <span className="text-[12px] font-medium text-(--color-ink)">
          Vence
        </span>
        {!on && (
          <span className="text-[11px] text-(--color-ink-faint)">
            Sin fecha de vencimiento obligatoria ni avisos.
          </span>
        )}
      </div>

      {on && (
        <div className="mt-2 space-y-2">
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-1 text-[11.5px] text-(--color-ink-soft)">
              Cuando vence
            </legend>
            <div className="flex flex-col gap-1 text-[12px] sm:flex-row sm:gap-4">
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name={`${baseId}-mode`}
                  checked={mode === 'renew'}
                  onChange={() => setMode('renew')}
                  disabled={busy}
                />
                Renovar (subimos uno nuevo)
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name={`${baseId}-mode`}
                  checked={mode === 'request'}
                  onChange={() => setMode('request')}
                  disabled={busy}
                />
                Pedir la renovación (avisarle a alguien)
              </label>
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-(--color-ink-soft)">
            <label className="flex items-center gap-1.5">
              Vigencia sugerida:
              <input
                inputMode="numeric"
                value={validity}
                onChange={(e) => setValidity(e.target.value)}
                aria-label={`Vigencia sugerida en días: ${documentTypeName}`}
                placeholder="—"
                disabled={busy}
                className="input !h-7 !w-16 !px-2 !text-[12px]"
              />
              días desde la emisión
            </label>
            <label className="flex items-center gap-1.5">
              Avisar
              <input
                inputMode="numeric"
                value={warn}
                onChange={(e) => setWarn(e.target.value)}
                aria-label={`Días de aviso: ${documentTypeName}`}
                placeholder="0"
                disabled={busy}
                className="input !h-7 !w-16 !px-2 !text-[12px]"
              />
              días antes
            </label>
          </div>
          <p className="m-0 text-[10.5px] leading-snug text-(--color-ink-faint)">
            La vigencia prellena «Vence el» al subir (vacía: se carga a mano).
            Sin días de aviso, se avisa sólo el día que vence.
          </p>
          {invalid && (
            <p className="m-0 text-[11.5px] text-(--color-rust-ink)">
              La vigencia es un número de días mayor que 0; los días de aviso, 0
              o más.
            </p>
          )}
        </div>
      )}

      {changed && (
        <button
          type="button"
          disabled={busy || invalid}
          onClick={() => onSave(draft)}
          className="btn btn-copper btn-sm mt-2"
        >
          <Check size={13} /> Guardar
        </button>
      )}
    </div>
  )
}
