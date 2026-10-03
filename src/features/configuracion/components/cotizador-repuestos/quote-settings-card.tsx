'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card } from '@/components/ui/ui'
import { savePartQuoteSettings } from '@/features/configuracion/actions/part-quote-config-actions'
import {
  describeRounding,
  formatFactor,
  formatSurcharge,
  LOCAL_ROUNDING_OPTIONS,
  type LocalRounding,
  type QuoteSettingsVersion,
} from '@/features/configuracion/lib/part-quote-config'
import { fmtDate } from '@/lib/dates'
import { ConfigNumberCell } from './config-number-cell'

/**
 * El factor de los importados (el ×1,15 del Excel) y el recargo de los locales (el
 * +4 %). **Cada guardado agrega una versión** (`part_quote_settings` sólo se agrega,
 * §9.1): las celdas editan un borrador y «Guardar nueva versión» lo publica, así que
 * dos cambios (factor y recargo) son una sola versión y queda quién cambió qué. La
 * vigente es la última. Sin ninguna, el cotizador dice «Falta configurar el
 * cotizador de repuestos».
 */
export function QuoteSettingsCard({
  current,
  history,
}: {
  current: QuoteSettingsVersion | null
  history: readonly QuoteSettingsVersion[]
}) {
  const router = useRouter()
  const [factor, setFactor] = useState<number | null>(
    current?.importFactor ?? null,
  )
  // El recargo se escribe en porcentaje (4), como en el Excel; la base guarda la razón.
  const [surchargePercent, setSurchargePercent] = useState<number | null>(
    current ? Math.round(current.localSurcharge * 10000) / 100 : null,
  )
  const [rounding, setRounding] = useState<LocalRounding>(
    current?.localRounding ?? 'none',
  )
  const [saving, setSaving] = useState(false)

  const currentPercent = current
    ? Math.round(current.localSurcharge * 10000) / 100
    : null
  const complete = factor != null && surchargePercent != null
  const changed =
    current == null ||
    factor !== current.importFactor ||
    surchargePercent !== currentPercent ||
    rounding !== current.localRounding

  async function save() {
    if (factor == null || surchargePercent == null) {
      return
    }
    setSaving(true)
    const result = await savePartQuoteSettings({
      importFactor: factor,
      localSurchargePercent: surchargePercent,
      localRounding: rounding,
    })
    setSaving(false)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success('Configuración guardada.')
    router.refresh()
  }

  return (
    <Card className="p-6">
      <section aria-label="Factores del cotizador de repuestos">
        <h3 className="mb-1 text-sm font-semibold">Factores</h3>
        <p className="mb-4 text-xs text-(--color-ink-faint)">
          El factor multiplica el <strong>costo</strong> de una línea importada;
          el recargo se suma sobre <strong>costo + logística + caja</strong> de
          una línea local, y el redondeo sólo toca a los locales (la planilla
          los redondea al entero). Cada guardado agrega una versión: la vigente
          es la última y las anteriores quedan abajo.
        </p>

        {current == null && (
          <p
            role="status"
            className="mb-4 rounded-lg border border-(--color-copper)/40 bg-(--color-copper)/10 px-3 py-2 text-[13px]"
          >
            Todavía no hay configuración: el cotizador de repuestos va a decir
            «Falta configurar el cotizador de repuestos» hasta que se carguen
            los dos valores.
          </p>
        )}

        <div className="grid max-w-xl gap-4 sm:grid-cols-3">
          <div className="space-y-1">
            <span className="text-xs font-medium text-(--color-ink-soft)">
              Factor de importados (×)
            </span>
            <ConfigNumberCell
              group="Factor de importados"
              value={factor ?? 0}
              empty={factor == null}
              decimals={2}
              onCommit={setFactor}
            />
          </div>
          <div className="space-y-1">
            <span className="text-xs font-medium text-(--color-ink-soft)">
              Recargo de locales (%)
            </span>
            <ConfigNumberCell
              group="Recargo de locales"
              value={surchargePercent ?? 0}
              empty={surchargePercent == null}
              decimals={2}
              onCommit={setSurchargePercent}
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor="local-rounding"
              className="text-xs font-medium text-(--color-ink-soft)"
            >
              Redondeo de locales
            </label>
            <select
              id="local-rounding"
              value={rounding}
              onChange={(e) =>
                setRounding(e.target.value === 'integer' ? 'integer' : 'none')
              }
              className="h-9 w-full rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-[13px] outline-none focus:border-(--color-copper)"
            >
              {LOCAL_ROUNDING_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="m-0 text-xs text-(--color-ink-faint)">
            {current
              ? `Vigente: ${formatFactor(current.importFactor)} y ${formatSurcharge(current.localSurcharge)} · ${describeRounding(current.localRounding)}, desde ${fmtDate(current.createdAt)}${current.createdByName ? ` · ${current.createdByName}` : ''}.`
              : 'Sin versión vigente.'}
          </p>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !complete || !changed}
            className="btn btn-copper btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {current ? 'Guardar nueva versión' : 'Guardar configuración'}
          </button>
        </div>

        {history.length > 1 && (
          <details className="mt-4 text-xs text-(--color-ink-soft)">
            <summary className="cursor-pointer select-none">
              Versiones anteriores ({history.length - 1})
            </summary>
            <ul className="mt-2 space-y-1" aria-label="Versiones anteriores">
              {history.slice(1).map((v) => (
                <li key={v.id}>
                  {formatFactor(v.importFactor)} ·{' '}
                  {formatSurcharge(v.localSurcharge)} ·{' '}
                  {describeRounding(v.localRounding)} — {fmtDate(v.createdAt)}
                  {v.createdByName ? ` · ${v.createdByName}` : ''}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </Card>
  )
}
