'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Loader2,
  Check,
  Plus,
  Trash2,
  ArrowRight,
  Pencil,
  ChevronDown,
} from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { contrastText } from '@/lib/utils'
import type {
  AppSettings,
  ContactCategory,
  HelpLink,
  TaxVehicleType,
  TaxIceBracket,
  TransportRoute,
  TransportRate,
} from '@/types/database'

type ActionResult = { ok?: boolean; error?: string }

/* ---------------- Settings form ---------------- */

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

/* ---------------- States manager ---------------- */

export function StatesManager({
  label,
  states,
  transitions,
  onCreate,
  onAddTransition,
  onRemoveTransition,
}: {
  label: string
  states: {
    id: string
    name: string
    color: string
    is_initial: boolean
    allowed_roles: string[]
    is_final: boolean
  }[]
  transitions: { id: string; from_state_id: string; to_state_id: string }[]
  onCreate: (fd: FormData) => Promise<ActionResult>
  onAddTransition: (from: string, to: string) => Promise<ActionResult>
  onRemoveTransition: (id: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const nameById = new Map(states.map((s) => [s.id, s]))

  async function create(fd: FormData) {
    setBusy(true)
    setError(null)
    const res = await onCreate(fd)
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    setAdding(false)
    router.refresh()
  }
  async function addTrans() {
    if (!from || !to || from === to) {
      return
    }
    setBusy(true)
    setError(null)
    const res = await onAddTransition(from, to)
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    setFrom('')
    setTo('')
    router.refresh()
  }
  async function removeTrans(id: string) {
    setBusy(true)
    await onRemoveTransition(id)
    setBusy(false)
    router.refresh()
  }

  return (
    <div className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-semibold">{label}</h3>
        <button
          onClick={() => setAdding((a) => !a)}
          className="btn btn-ghost btn-sm"
        >
          <Plus size={14} /> Nuevo estado
        </button>
      </div>

      {/* States list */}
      <div className="flex flex-wrap gap-2">
        {states.map((st) => (
          <span
            key={st.id}
            className="badge border-transparent"
            style={{ background: st.color, color: contrastText(st.color) }}
          >
            {st.name}
            {st.is_initial && ' ·inicial'}
            {st.is_final && ' ·final'}
          </span>
        ))}
        {states.length === 0 && (
          <p className="text-sm text-(--color-ink-faint)">
            Sin estados configurados.
          </p>
        )}
      </div>

      {adding && (
        <form
          action={create}
          className="mt-4 grid gap-3 rounded border border-(--color-line) bg-(--color-surface-2) p-4 sm:grid-cols-2"
        >
          <Field label="Nombre *">
            <input name="name" required className="input" />
          </Field>
          <Field label="Color">
            <input
              name="color"
              type="color"
              defaultValue="#a8541f"
              className="input h-10 p-1"
            />
          </Field>
          <Field label="Orden">
            <input
              name="sort_order"
              type="number"
              defaultValue={states.length}
              className="input"
            />
          </Field>
          <Field label="Descripción">
            <input name="description" className="input" />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_initial" /> Estado inicial
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_final" /> Estado final
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="btn btn-copper btn-sm"
            >
              {busy && <Loader2 size={14} className="animate-spin" />} Crear
              estado
            </button>
          </div>
        </form>
      )}

      {/* Transitions */}
      <div className="mt-5 border-t border-(--color-line) pt-4">
        <p className="kicker mb-3">Transiciones permitidas</p>
        <div className="mb-3 flex flex-wrap items-end gap-2">
          <select
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="select w-auto text-sm"
          >
            <option value="">Desde…</option>
            {states.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <ArrowRight size={16} className="mb-2 text-(--color-ink-faint)" />
          <select
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="select w-auto text-sm"
          >
            <option value="">Hacia…</option>
            {states.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            onClick={addTrans}
            disabled={busy || !from || !to}
            className="btn btn-ghost btn-sm"
          >
            <Plus size={14} /> Agregar
          </button>
        </div>
        <ul className="space-y-1.5">
          {transitions.map((t) => (
            <li
              key={t.id}
              className="flex items-center justify-between rounded border border-(--color-line) px-3 py-2 text-sm"
            >
              <span className="flex items-center gap-2">
                {nameById.get(t.from_state_id)?.name ?? '?'}
                <ArrowRight size={13} className="text-(--color-ink-faint)" />
                {nameById.get(t.to_state_id)?.name ?? '?'}
              </span>
              <button
                onClick={() => removeTrans(t.id)}
                disabled={busy}
                className="text-(--color-ink-faint) hover:text-(--color-rust)"
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
          {transitions.length === 0 && (
            <li className="text-sm text-(--color-ink-faint)">
              Sin transiciones: cualquier estado inicial estará disponible al
              empezar.
            </li>
          )}
        </ul>
      </div>

      {error && <p className="mt-3 text-sm text-(--color-rust)">{error}</p>}
    </div>
  )
}

/* ---------------- Tax vehicle types manager ---------------- */

export function TaxVehicleTypesManager({
  rows,
  onCreate,
  onUpdate,
  onDelete,
}: {
  rows: TaxVehicleType[]
  onCreate: (fd: FormData) => Promise<ActionResult>
  onUpdate: (id: string, fd: FormData) => Promise<ActionResult>
  onDelete: (id: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(fn: () => Promise<ActionResult>, after: () => void) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    after()
    router.refresh()
  }

  return (
    <div className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-semibold">Impuestos por tipo de vehículo</h3>
        <button
          onClick={() => setAdding((a) => !a)}
          className="btn btn-ghost btn-sm"
        >
          <Plus size={14} /> Nuevo tipo
        </button>
      </div>

      {adding && (
        <form
          action={(fd) =>
            run(
              () => onCreate(fd),
              () => setAdding(false),
            )
          }
          className="mb-4 grid gap-3 rounded border border-(--color-line) bg-(--color-surface-2) p-4 sm:grid-cols-2"
        >
          <Field label="Label *">
            <input name="label" required className="input" />
          </Field>
          <Field label="Orden">
            <input
              name="sort_order"
              type="number"
              defaultValue={rows.length}
              className="input"
            />
          </Field>
          <Field label="GA" hint="Decimal, ej. 0.10">
            <input
              name="ga"
              type="number"
              step="0.0001"
              defaultValue="0"
              className="input"
            />
          </Field>
          <Field label="IVA" hint="Decimal, ej. 0.1494">
            <input
              name="iva"
              type="number"
              step="0.0001"
              defaultValue="0.1494"
              className="input"
            />
          </Field>
          <Field label="ICE" hint="Vacío = variable">
            <input name="ice" type="number" step="0.0001" className="input" />
          </Field>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="btn btn-copper btn-sm"
            >
              {busy && <Loader2 size={14} className="animate-spin" />} Crear
            </button>
          </div>
        </form>
      )}

      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li
            key={r.id}
            className="rounded border border-(--color-line) px-3 py-2 text-sm"
          >
            {editingId === r.id ? (
              <form
                action={(fd) =>
                  run(
                    () => onUpdate(r.id, fd),
                    () => setEditingId(null),
                  )
                }
                className="grid gap-3 sm:grid-cols-2"
              >
                <Field label="Label *">
                  <input
                    name="label"
                    required
                    defaultValue={r.label}
                    className="input"
                  />
                </Field>
                <Field label="Orden">
                  <input
                    name="sort_order"
                    type="number"
                    defaultValue={r.sort_order}
                    className="input"
                  />
                </Field>
                <Field label="GA">
                  <input
                    name="ga"
                    type="number"
                    step="0.0001"
                    defaultValue={r.ga}
                    className="input"
                  />
                </Field>
                <Field label="IVA">
                  <input
                    name="iva"
                    type="number"
                    step="0.0001"
                    defaultValue={r.iva}
                    className="input"
                  />
                </Field>
                <Field label="ICE" hint="Vacío = variable">
                  <input
                    name="ice"
                    type="number"
                    step="0.0001"
                    defaultValue={r.ice ?? ''}
                    className="input"
                  />
                </Field>
                <label className="flex items-center gap-2 self-end pb-2 text-sm">
                  <input
                    type="checkbox"
                    name="is_active"
                    defaultChecked={r.is_active}
                  />
                  Activo
                </label>
                <div className="flex gap-2 sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn btn-copper btn-sm"
                  >
                    {busy && <Loader2 size={14} className="animate-spin" />}{' '}
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="btn btn-ghost btn-sm"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between">
                <span>
                  {r.label}
                  {!r.is_active && (
                    <span className="ml-2 badge text-[10px] text-(--color-ink-faint)">
                      Inactivo
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-1">
                  <button
                    onClick={() => setEditingId(r.id)}
                    className="text-(--color-ink-faint) hover:text-(--color-copper)"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() =>
                      run(
                        () => onDelete(r.id),
                        () => {},
                      )
                    }
                    disabled={busy}
                    className="text-(--color-ink-faint) hover:text-(--color-rust)"
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
            )}
          </li>
        ))}
        {rows.length === 0 && (
          <li className="text-sm text-(--color-ink-faint)">
            Sin tipos configurados.
          </li>
        )}
      </ul>

      {error && <p className="mt-3 text-sm text-(--color-rust)">{error}</p>}
    </div>
  )
}

/* ---------------- Tax ICE brackets manager ---------------- */

export function TaxIceBracketsManager({
  rows,
  onCreate,
  onUpdate,
  onDelete,
}: {
  rows: TaxIceBracket[]
  onCreate: (fd: FormData) => Promise<ActionResult>
  onUpdate: (id: string, fd: FormData) => Promise<ActionResult>
  onDelete: (id: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(fn: () => Promise<ActionResult>, after: () => void) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    after()
    router.refresh()
  }

  return (
    <div className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-semibold">ICE por año y cilindrada</h3>
        <button
          onClick={() => setAdding((a) => !a)}
          className="btn btn-ghost btn-sm"
        >
          <Plus size={14} /> Nuevo bracket
        </button>
      </div>

      {adding && (
        <form
          action={(fd) =>
            run(
              () => onCreate(fd),
              () => setAdding(false),
            )
          }
          className="mb-4 grid gap-3 rounded border border-(--color-line) bg-(--color-surface-2) p-4 sm:grid-cols-2"
        >
          <Field label="Año relativo" hint="0 = actual, -1 = anterior">
            <input
              name="year_offset"
              type="number"
              defaultValue="0"
              className="input"
            />
          </Field>
          <Field label="Orden">
            <input
              name="sort_order"
              type="number"
              defaultValue={rows.length}
              className="input"
            />
          </Field>
          <Field label="Cilindrada *">
            <input
              name="displacement"
              required
              placeholder="0 – 2.000 cc"
              className="input"
            />
          </Field>
          <Field label="ICE *">
            <input
              name="ice"
              type="number"
              step="0.0001"
              required
              className="input"
            />
          </Field>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="btn btn-copper btn-sm"
            >
              {busy && <Loader2 size={14} className="animate-spin" />} Crear
            </button>
          </div>
        </form>
      )}

      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li
            key={r.id}
            className="rounded border border-(--color-line) px-3 py-2 text-sm"
          >
            {editingId === r.id ? (
              <form
                action={(fd) =>
                  run(
                    () => onUpdate(r.id, fd),
                    () => setEditingId(null),
                  )
                }
                className="grid gap-3 sm:grid-cols-2"
              >
                <Field label="Año relativo">
                  <input
                    name="year_offset"
                    type="number"
                    defaultValue={r.year_offset}
                    className="input"
                  />
                </Field>
                <Field label="Orden">
                  <input
                    name="sort_order"
                    type="number"
                    defaultValue={r.sort_order}
                    className="input"
                  />
                </Field>
                <Field label="Cilindrada *">
                  <input
                    name="displacement"
                    required
                    defaultValue={r.displacement}
                    className="input"
                  />
                </Field>
                <Field label="ICE *">
                  <input
                    name="ice"
                    type="number"
                    step="0.0001"
                    required
                    defaultValue={r.ice}
                    className="input"
                  />
                </Field>
                <label className="flex items-center gap-2 self-end pb-2 text-sm">
                  <input
                    type="checkbox"
                    name="is_active"
                    defaultChecked={r.is_active}
                  />
                  Activo
                </label>
                <div className="flex gap-2 sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn btn-copper btn-sm"
                  >
                    {busy && <Loader2 size={14} className="animate-spin" />}{' '}
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="btn btn-ghost btn-sm"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between">
                <span>
                  {r.year_offset === 0 ? 'Actual' : `${r.year_offset}`} ·{' '}
                  {r.displacement}
                  {!r.is_active && (
                    <span className="ml-2 badge text-[10px] text-(--color-ink-faint)">
                      Inactivo
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-1">
                  <button
                    onClick={() => setEditingId(r.id)}
                    className="text-(--color-ink-faint) hover:text-(--color-copper)"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() =>
                      run(
                        () => onDelete(r.id),
                        () => {},
                      )
                    }
                    disabled={busy}
                    className="text-(--color-ink-faint) hover:text-(--color-rust)"
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
            )}
          </li>
        ))}
        {rows.length === 0 && (
          <li className="text-sm text-(--color-ink-faint)">
            Sin brackets configurados.
          </li>
        )}
      </ul>

      {error && <p className="mt-3 text-sm text-(--color-rust)">{error}</p>}
    </div>
  )
}

/* ---------------- Transport routes manager ---------------- */

type RouteWithRates = TransportRoute & { rates: TransportRate[] }

export function TransportRoutesManager({
  routes,
  onUpdateRoute,
  onCreateRate,
  onUpdateRate,
  onDeleteRate,
}: {
  routes: RouteWithRates[]
  onUpdateRoute: (id: string, fd: FormData) => Promise<ActionResult>
  onCreateRate: (routeId: string, fd: FormData) => Promise<ActionResult>
  onUpdateRate: (id: string, fd: FormData) => Promise<ActionResult>
  onDeleteRate: (id: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [expandedId, setExpandedId] = useState<string | null>(
    routes[0]?.id ?? null,
  )

  return (
    <div className="space-y-3">
      {routes.map((route) => (
        <RouteCard
          key={route.id}
          route={route}
          expanded={expandedId === route.id}
          onToggle={() =>
            setExpandedId((v) => (v === route.id ? null : route.id))
          }
          onUpdateRoute={onUpdateRoute}
          onCreateRate={onCreateRate}
          onUpdateRate={onUpdateRate}
          onDeleteRate={onDeleteRate}
          onChanged={() => router.refresh()}
        />
      ))}
    </div>
  )
}

function RouteCard({
  route,
  expanded,
  onToggle,
  onUpdateRoute,
  onCreateRate,
  onUpdateRate,
  onDeleteRate,
  onChanged,
}: {
  route: RouteWithRates
  expanded: boolean
  onToggle: () => void
  onUpdateRoute: (id: string, fd: FormData) => Promise<ActionResult>
  onCreateRate: (routeId: string, fd: FormData) => Promise<ActionResult>
  onUpdateRate: (id: string, fd: FormData) => Promise<ActionResult>
  onDeleteRate: (id: string) => Promise<ActionResult>
  onChanged: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [addingRate, setAddingRate] = useState(false)
  const [editingRateId, setEditingRateId] = useState<string | null>(null)

  async function run(fn: () => Promise<ActionResult>, after?: () => void) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    after?.()
    onChanged()
  }

  return (
    <div className="card overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between p-4 text-left transition-colors hover:bg-(--color-surface-2)"
      >
        <div>
          <p className="font-semibold">{route.name}</p>
          <p className="text-xs text-(--color-ink-faint)">
            {route.origins.join(', ') || 'Sin orígenes'} · {route.rates.length}{' '}
            tarifa(s)
          </p>
        </div>
        <ChevronDown
          className={`shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}
          size={16}
        />
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-(--color-line) p-4">
          <form
            action={(fd) => run(() => onUpdateRoute(route.id, fd))}
            className="grid gap-3 sm:grid-cols-2"
          >
            <Field label="Nombre">
              <input name="name" defaultValue={route.name} className="input" />
            </Field>
            <Field label="Orígenes" hint="Separados por coma">
              <input
                name="origins"
                defaultValue={route.origins.join(', ')}
                className="input"
              />
            </Field>
            <Field label="Nota (opcional)">
              <input
                name="note"
                defaultValue={route.note ?? ''}
                className="input"
              />
            </Field>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy}
                className="btn btn-copper btn-sm"
              >
                {busy && <Loader2 size={14} className="animate-spin" />} Guardar
                ruta
              </button>
            </div>
          </form>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="kicker">Tarifas</p>
              <button
                type="button"
                onClick={() => setAddingRate((v) => !v)}
                className="btn btn-ghost btn-sm"
              >
                <Plus size={13} /> Nueva tarifa
              </button>
            </div>

            {addingRate && (
              <form
                action={(fd) =>
                  run(
                    () => onCreateRate(route.id, fd),
                    () => setAddingRate(false),
                  )
                }
                className="mb-3 grid gap-3 rounded border border-(--color-line) bg-(--color-surface-2) p-3 sm:grid-cols-2"
              >
                <Field label="Categoría *">
                  <input name="category" required className="input text-sm" />
                </Field>
                <Field label="Orden">
                  <input
                    name="sort_order"
                    type="number"
                    defaultValue={route.rates.length}
                    className="input text-sm"
                  />
                </Field>
                <Field label="Precio oficina">
                  <input
                    name="office_price"
                    type="number"
                    step="0.01"
                    className="input text-sm"
                  />
                </Field>
                <Field label="Precio cliente">
                  <input
                    name="client_price"
                    type="number"
                    step="0.01"
                    className="input text-sm"
                  />
                </Field>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn btn-copper btn-sm"
                  >
                    {busy && <Loader2 size={14} className="animate-spin" />}{' '}
                    Crear tarifa
                  </button>
                </div>
              </form>
            )}

            <ul className="space-y-1.5">
              {route.rates.map((rate) => (
                <li
                  key={rate.id}
                  className="rounded border border-(--color-line) px-3 py-2 text-sm"
                >
                  {editingRateId === rate.id ? (
                    <form
                      action={(fd) =>
                        run(
                          () => onUpdateRate(rate.id, fd),
                          () => setEditingRateId(null),
                        )
                      }
                      className="grid gap-3 sm:grid-cols-2"
                    >
                      <Field label="Categoría *">
                        <input
                          name="category"
                          required
                          defaultValue={rate.category}
                          className="input text-sm"
                        />
                      </Field>
                      <Field label="Orden">
                        <input
                          name="sort_order"
                          type="number"
                          defaultValue={rate.sort_order}
                          className="input text-sm"
                        />
                      </Field>
                      <Field label="Precio oficina">
                        <input
                          name="office_price"
                          type="number"
                          step="0.01"
                          defaultValue={rate.office_price ?? ''}
                          className="input text-sm"
                        />
                      </Field>
                      <Field label="Precio cliente">
                        <input
                          name="client_price"
                          type="number"
                          step="0.01"
                          defaultValue={rate.client_price ?? ''}
                          className="input text-sm"
                        />
                      </Field>
                      <label className="flex items-center gap-2 self-end pb-2 text-sm">
                        <input
                          type="checkbox"
                          name="is_active"
                          defaultChecked={rate.is_active}
                        />
                        Activo
                      </label>
                      <div className="flex gap-2 sm:col-span-2">
                        <button
                          type="submit"
                          disabled={busy}
                          className="btn btn-copper btn-sm"
                        >
                          {busy && (
                            <Loader2 size={14} className="animate-spin" />
                          )}{' '}
                          Guardar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingRateId(null)}
                          className="btn btn-ghost btn-sm"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between">
                      <span>
                        {rate.category}
                        {!rate.is_active && (
                          <span className="ml-2 badge text-[10px] text-(--color-ink-faint)">
                            Inactivo
                          </span>
                        )}
                        <span className="ml-2 text-xs text-(--color-ink-faint)">
                          Of: {rate.office_price ?? '—'} · Cli:{' '}
                          {rate.client_price ?? '—'}
                        </span>
                      </span>
                      <span className="flex items-center gap-1">
                        <button
                          onClick={() => setEditingRateId(rate.id)}
                          className="text-(--color-ink-faint) hover:text-(--color-copper)"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => run(() => onDeleteRate(rate.id))}
                          disabled={busy}
                          className="text-(--color-ink-faint) hover:text-(--color-rust)"
                        >
                          <Trash2 size={14} />
                        </button>
                      </span>
                    </div>
                  )}
                </li>
              ))}
              {route.rates.length === 0 && (
                <li className="text-sm text-(--color-ink-faint)">
                  Sin tarifas configuradas.
                </li>
              )}
            </ul>
          </div>

          {error && <p className="text-sm text-(--color-rust)">{error}</p>}
        </div>
      )}
    </div>
  )
}

/* ---------------- Help links (globales) manager ---------------- */

export function HelpLinksManager({
  rows,
  onCreate,
  onUpdate,
  onDelete,
}: {
  rows: HelpLink[]
  onCreate: (fd: FormData) => Promise<ActionResult>
  onUpdate: (id: string, fd: FormData) => Promise<ActionResult>
  onDelete: (id: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(fn: () => Promise<ActionResult>, after: () => void) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    after()
    router.refresh()
  }

  return (
    <div className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-semibold">Links de ayuda</h3>
        <button
          onClick={() => setAdding((a) => !a)}
          className="btn btn-ghost btn-sm"
        >
          <Plus size={14} /> Nuevo link
        </button>
      </div>
      <p className="mb-4 max-w-3xl text-xs text-(--color-ink-faint)">
        Accesos globales del botón Ayuda del topbar. Cada usuario puede
        ocultarlos para sí desde el modal; el orden lo define &quot;Orden&quot;.
      </p>

      {adding && (
        <form
          action={(fd) =>
            run(
              () => onCreate(fd),
              () => setAdding(false),
            )
          }
          className="mb-4 grid gap-3 rounded border border-(--color-line) bg-(--color-surface-2) p-4 sm:grid-cols-2"
        >
          <Field label="Nombre *">
            <input name="name" required className="input" />
          </Field>
          <Field
            label="URL *"
            hint="Si no lleva protocolo, se antepone https://"
          >
            <input
              name="url"
              required
              placeholder="https://…"
              className="input"
            />
          </Field>
          <Field label="Orden">
            <input
              name="sort_order"
              type="number"
              defaultValue={rows.length}
              className="input"
            />
          </Field>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="btn btn-copper btn-sm"
            >
              {busy && <Loader2 size={14} className="animate-spin" />} Crear
            </button>
          </div>
        </form>
      )}

      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li
            key={r.id}
            className="rounded border border-(--color-line) px-3 py-2 text-sm"
          >
            {editingId === r.id ? (
              <form
                action={(fd) =>
                  run(
                    () => onUpdate(r.id, fd),
                    () => setEditingId(null),
                  )
                }
                className="grid gap-3 sm:grid-cols-2"
              >
                <Field label="Nombre *">
                  <input
                    name="name"
                    required
                    defaultValue={r.name}
                    className="input"
                  />
                </Field>
                <Field label="URL *">
                  <input
                    name="url"
                    required
                    defaultValue={r.url}
                    className="input"
                  />
                </Field>
                <Field label="Orden">
                  <input
                    name="sort_order"
                    type="number"
                    defaultValue={r.sort_order}
                    className="input"
                  />
                </Field>
                <div className="flex gap-2 sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn btn-copper btn-sm"
                  >
                    {busy && <Loader2 size={14} className="animate-spin" />}{' '}
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="btn btn-ghost btn-sm"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate">
                  <span className="font-medium">{r.name}</span>
                  <span className="ml-2 text-xs text-(--color-ink-faint)">
                    {r.url}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => setEditingId(r.id)}
                    className="text-(--color-ink-faint) hover:text-(--color-copper)"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() =>
                      run(
                        () => onDelete(r.id),
                        () => {},
                      )
                    }
                    disabled={busy}
                    className="text-(--color-ink-faint) hover:text-(--color-rust)"
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
            )}
          </li>
        ))}
        {rows.length === 0 && (
          <li className="text-sm text-(--color-ink-faint)">
            Sin links configurados.
          </li>
        )}
      </ul>

      {error && <p className="mt-3 text-sm text-(--color-rust)">{error}</p>}
    </div>
  )
}
