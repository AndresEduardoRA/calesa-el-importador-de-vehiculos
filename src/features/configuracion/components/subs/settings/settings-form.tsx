'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Check } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import type { AppSettings } from '@/types/database'

type ActionResult = { ok?: boolean; error?: string }

type SettingsField = {
  key: keyof AppSettings
  label: string
  step?: string
  hint?: string
}

const GROUPS: { title: string; help?: string; fields: SettingsField[] }[] = [
  {
    title: 'Cotización USA',
    help: 'Impuestos y cargos que aplican solo a las cotizaciones de USA. Los porcentajes van en decimal (0.10 = 10%).',
    fields: [
      {
        key: 'quote_ga_percent',
        label: 'GA (%)',
        step: '0.0001',
        hint: 'Gravamen arancelario. USA suele ir en 0.10.',
      },
      { key: 'quote_iva_percent', label: 'IVA (%)', step: '0.0001' },
      {
        key: 'quote_ice_percent',
        label: 'ICE (%)',
        step: '0.0001',
        hint: 'USA suele ir en 0.15.',
      },
      { key: 'quote_commission', label: 'Comisión (USD)' },
      { key: 'quote_documentation', label: 'Documentación (USD)' },
      { key: 'quote_hybrid_export_cost', label: 'Costo export. híbrido (USD)' },
      {
        key: 'quote_special_usa_account',
        label: 'Cuenta especial USA (USD)',
        hint: 'Monto por defecto del toggle opcional. Se suma a costos USA cuando se activa.',
      },
    ],
  },
  {
    title: 'Cotización China',
    help: 'Costos fijos e impuestos propios de China, independientes de USA. Los impuestos van en decimal (0.1494 = 14.94%). GA e ICE de China normalmente van en 0.',
    fields: [
      { key: 'quote_china_export_docs', label: 'Documentos exportación (USD)' },
      { key: 'quote_china_crane', label: 'Grúa (USD)' },
      {
        key: 'quote_china_logistics_commission',
        label: 'Comisión logística (USD)',
      },
      { key: 'quote_china_entry_docs', label: 'Documentos de ingreso (USD)' },
      {
        key: 'quote_china_ga_percent',
        label: 'GA China (%)',
        step: '0.0001',
        hint: 'Gravamen arancelario China. Por defecto 0.',
      },
      {
        key: 'quote_china_iva_percent',
        label: 'IVA China (%)',
        step: '0.0001',
        hint: 'Por defecto 0.1494 (14.94%).',
      },
      {
        key: 'quote_china_ice_percent',
        label: 'ICE China (%)',
        step: '0.0001',
        hint: 'Por defecto 0.',
      },
    ],
  },
  {
    title: 'Compartidas (póliza y logística)',
    help: 'Constantes que afectan tanto a USA como a China: base CIF, despacho/póliza y tipos de cambio.',
    fields: [
      {
        key: 'quote_gasoline_dp_factor',
        label: 'Factor gasolina/DP',
        step: '0.0001',
      },
      { key: 'quote_sure_percent', label: 'Seguro (%)', step: '0.0001' },
      { key: 'quote_flete', label: 'Flete marítimo (USD)' },
      { key: 'quote_gto_pto', label: 'Gasto puerto (USD)' },
      { key: 'quote_gto_garage', label: 'Gasto garaje (USD)' },
      { key: 'quote_utility', label: 'Utilidad (USD)' },
      { key: 'quote_fees_percent', label: 'Fees (%)', step: '0.0001' },
      {
        key: 'quote_transfer_percent',
        label: 'Transferencia (%)',
        step: '0.0001',
      },
      { key: 'quote_policy_garage_invoice', label: 'Factura garaje (USD)' },
      { key: 'quote_policy_agencia', label: 'Agencia (USD)' },
      { key: 'quote_policy_gas_and_sao', label: 'Gas y SAO (USD)' },
      { key: 'quote_policy_sales_invoice', label: 'Factura venta (USD)' },
      { key: 'quote_policy_storage', label: 'Almacenaje (USD)' },
      {
        key: 'quote_official_dollar',
        label: 'Dólar oficial (Bs)',
        step: '0.01',
      },
      { key: 'quote_blue_dollar', label: 'Dólar paralelo (Bs)', step: '0.01' },
      {
        key: 'quote_participation_guarantee_percent',
        label: 'Garantía participación (%)',
        step: '0.0001',
        hint: 'Base: precio remate. Ej: 0.15 = 15%.',
      },
    ],
  },
]

export function SettingsForm({
  settings,
  action,
  showOwnerSettings = true,
}: {
  settings: AppSettings
  action: (fd: FormData) => Promise<ActionResult>
  showOwnerSettings?: boolean
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(fd: FormData) {
    setSaving(true)
    setError(null)
    setDone(false)
    const res = await action(fd)
    setSaving(false)
    if (res.error) {
      return setError(res.error)
    }
    setDone(true)
    router.refresh()
    setTimeout(() => setDone(false), 2000)
  }

  return (
    <form action={submit} className="space-y-6">
      {GROUPS.map((g) => (
        <div key={g.title} className="card p-5">
          <h3 className="font-semibold">{g.title}</h3>
          {g.help && (
            <p className="mb-4 mt-1 max-w-3xl text-xs text-(--color-ink-faint)">
              {g.help}
            </p>
          )}
          <div
            className={
              g.help
                ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-4'
                : 'mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4'
            }
          >
            {g.fields.map((f) => (
              <Field key={f.key} label={f.label} hint={f.hint}>
                <input
                  name={f.key}
                  type="number"
                  step={f.step ?? '0.01'}
                  defaultValue={String(settings[f.key] ?? 0)}
                  className="input tabular"
                />
              </Field>
            ))}
          </div>
        </div>
      ))}

      <div className="card p-5">
        <h3 className="mb-3 font-semibold">Modo de cotización</h3>
        <p className="mb-3 text-xs text-(--color-ink-faint) max-w-3xl">
          Controla qué totales se muestran en las cotizaciones. «Ambos» muestra
          solo el dólar paralelo (sin bolivianos). «Oficial» y «Paralelo»
          incluyen el total en Bs.
        </p>
        <div className="flex flex-wrap gap-4">
          {(
            [
              // "both",
              'official',
              'blue',
            ] as const
          ).map((mode) => (
            <label
              key={mode}
              className="flex items-center gap-2 text-sm cursor-pointer"
            >
              <input
                type="radio"
                name="quote_exchange_mode"
                value={mode}
                defaultChecked={
                  (settings.quote_exchange_mode ?? 'both') === mode
                }
              />
              {mode === 'official' ? 'Oficial' : 'Paralelo'}
            </label>
          ))}
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            name="quote_show_bob"
            defaultChecked={settings.quote_show_bob ?? false}
          />
          Mostrar total en bolivianos
        </label>
      </div>

      <div className="card p-5">
        <div className="flex items-start justify-between gap-6">
          {showOwnerSettings && (
            <div className="space-y-1">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  name="registration_open"
                  defaultChecked={settings.registration_open}
                />
                Permitir nuevos registros
              </label>
              <p className="text-xs text-(--color-ink-faint) max-w-sm">
                Cuando está apagado, el botón «Continuar con Google» no aparece
                en /login/panel. Los asesores existentes siguen pudiendo entrar
                con email y contraseña.
              </p>
            </div>
          )}
          <div className="ml-auto flex items-center gap-3">
            {done && (
              <span className="flex items-center gap-1 text-sm text-pine">
                <Check size={15} /> Guardado
              </span>
            )}
            {error && (
              <span className="text-sm text-(--color-rust)">{error}</span>
            )}
            <button type="submit" disabled={saving} className="btn btn-copper">
              {saving && <Loader2 size={15} className="animate-spin" />} Guardar
              configuración
            </button>
          </div>
        </div>
      </div>
    </form>
  )
}
