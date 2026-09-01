'use client'

import { Fragment, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Card } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { useConfirm } from '@/components/ui/use-confirm'
import { useTaxReference } from '@/features/cotizaciones/hooks/use-tax-reference'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { CatalogEnumCheckboxGroup } from '@/features/cotizaciones/components/catalog-enum-checkboxes'
import {
  CATALOG_BODY_STYLES,
  CATALOG_BODY_STYLE_LABEL,
  CATALOG_FUEL_TYPES,
  CATALOG_FUEL_TYPE_LABEL,
} from '@/features/cotizaciones/china/lib/catalog-vehicle-options'
import {
  createTaxVehicleType,
  updateTaxVehicleType,
  deleteTaxVehicleType,
  createTaxIceBracket,
  updateTaxIceBracket,
  deleteTaxIceBracket,
} from '@/features/configuracion/actions/tax-actions'
import {
  findAmbiguousBodyStyles,
  findAmbiguousFuelTypes,
  findUncoveredBodyStyles,
} from '@/features/configuracion/lib/catalog-coverage'
import type {
  TaxIceBracketInput,
  TaxVehicleTypeInput,
} from '@/features/configuracion/types'
import type { CatalogBodyStyle, CatalogFuelType } from '@/types/database'

const BODY_STYLE_OPTIONS = CATALOG_BODY_STYLES.map((value) => ({
  value,
  label: CATALOG_BODY_STYLE_LABEL[value],
}))

const FUEL_TYPE_OPTIONS = CATALOG_FUEL_TYPES.map((value) => ({
  value,
  label: CATALOG_FUEL_TYPE_LABEL[value],
}))

function summarizeAttrs(
  bodyStyles: readonly CatalogBodyStyle[],
  fuelTypes: readonly CatalogFuelType[],
): string {
  const parts: string[] = []
  if (bodyStyles.length > 0) {
    parts.push(
      `Carrocerías: ${bodyStyles.map((b) => CATALOG_BODY_STYLE_LABEL[b]).join(', ')}`,
    )
  }
  if (fuelTypes.length > 0) {
    parts.push(
      `Combustible: ${fuelTypes.map((f) => CATALOG_FUEL_TYPE_LABEL[f]).join(', ')}`,
    )
  }
  return parts.length > 0
    ? parts.join(' · ')
    : 'Sin carrocerías ni combustible asignados'
}

function pct(n: number): string {
  return `${parseFloat((n * 100).toFixed(2))}%`.replace('.', ',')
}

/** Los porcentajes se escriben en entero (14,94) y se guardan en decimal. */
function toPctInput(n: number | null): string {
  return n == null ? '' : String(parseFloat((n * 100).toFixed(4)))
}

function fromPctInput(v: string): number | null {
  const t = v.trim()
  if (t === '') {
    return null
  }
  const n = Number(t)
  return Number.isFinite(n) ? n / 100 : null
}

const cellBtn =
  'rounded px-1.5 py-0.5 font-mono text-xs font-semibold transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)'

const thCls =
  'px-3 py-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)'

const editInput =
  'w-full rounded border border-(--color-line) bg-(--color-surface) px-1.5 py-1 text-xs outline-none focus:border-(--color-copper)'

const iconBtn =
  'rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)'

/** Borrador de fila de «impuestos por tipo de vehículo». */
interface TypeDraft {
  label: string
  ga: string
  iva: string
  ice: string
  sort_order: string
  is_active: boolean
  body_styles: CatalogBodyStyle[]
  fuel_types: CatalogFuelType[]
}

/** Borrador de fila de «ICE por año y cilindrada». */
interface BracketDraft {
  year_offset: string
  displacement: string
  ice: string
  sort_order: string
  is_active: boolean
}

const EMPTY_TYPE: TypeDraft = {
  label: '',
  ga: '',
  iva: '',
  ice: '',
  sort_order: '',
  is_active: true,
  body_styles: [],
  fuel_types: [],
}

const EMPTY_BRACKET: BracketDraft = {
  year_offset: '0',
  displacement: '',
  ice: '',
  sort_order: '',
  is_active: true,
}

/**
 * Referencia de impuestos del cotizador. Cualquiera puede consultar las tablas
 * y aplicar un porcentaje a la celda; admin/owner además las editan aquí mismo
 * (son la fuente de verdad de estas ayudas, antes en el panel de
 * configuración).
 */
export function TaxModal({
  open,
  onClose,
  onSelectGa,
  onSelectIva,
  onSelectIce,
}: {
  open: boolean
  onClose: () => void
  onSelectGa: (v: number) => void
  onSelectIva: (v: number) => void
  onSelectIce: (v: number) => void
}) {
  const currentYear = new Date().getFullYear()
  const { canEdit } = useQuoteDefaults()
  const { loading, vehicleTypes, iceBrackets, reload } = useTaxReference(
    open,
    canEdit,
  )
  const { confirm, dialog } = useConfirm()

  const [editingType, setEditingType] = useState<string | null>(null)
  const [typeDraft, setTypeDraft] = useState<TypeDraft>(EMPTY_TYPE)
  const [addingType, setAddingType] = useState(false)

  const [editingBracket, setEditingBracket] = useState<string | null>(null)
  const [bracketDraft, setBracketDraft] = useState<BracketDraft>(EMPTY_BRACKET)
  const [addingBracket, setAddingBracket] = useState(false)

  const [busy, setBusy] = useState(false)

  function pick(fn: (v: number) => void, v: number) {
    fn(v)
    onClose()
  }

  /** Ejecuta una mutación, avisa del error y refresca las tablas. */
  async function run(fn: () => Promise<{ ok?: boolean; error?: string }>) {
    setBusy(true)
    const res = await fn()
    if (res.error) {
      setBusy(false)
      toast.error(res.error)
      return false
    }
    await reload()
    setBusy(false)
    return true
  }

  // ── Impuestos por tipo de vehículo ────────────────────────────────────────

  function typePayload(d: TypeDraft): TaxVehicleTypeInput | string {
    if (!d.label.trim()) {
      return 'El tipo de vehículo necesita un nombre'
    }
    const ga = fromPctInput(d.ga)
    const iva = fromPctInput(d.iva)
    if (ga == null || iva == null) {
      return 'GA e IVA son obligatorios'
    }
    return {
      label: d.label.trim(),
      ga,
      iva,
      ice: fromPctInput(d.ice),
      sort_order: Number(d.sort_order) || 0,
      is_active: d.is_active,
      body_styles: d.body_styles,
      fuel_types: d.fuel_types,
    }
  }

  async function saveType(id: string | null) {
    const payload = typePayload(typeDraft)
    if (typeof payload === 'string') {
      toast.error(payload)
      return
    }
    const ok = await run(() =>
      id ? updateTaxVehicleType(id, payload) : createTaxVehicleType(payload),
    )
    if (ok) {
      setEditingType(null)
      setAddingType(false)
    }
  }

  async function removeType(id: string, label: string) {
    if (
      !(await confirm(`¿Eliminar «${label}»?`, { confirmLabel: 'Eliminar' }))
    ) {
      return
    }
    await run(() => deleteTaxVehicleType(id))
  }

  // ── ICE por año y cilindrada ──────────────────────────────────────────────

  function bracketPayload(d: BracketDraft): TaxIceBracketInput | string {
    if (!d.displacement.trim()) {
      return 'La cilindrada es obligatoria'
    }
    const ice = fromPctInput(d.ice)
    if (ice == null) {
      return 'El ICE es obligatorio'
    }
    return {
      year_offset: Number(d.year_offset) || 0,
      displacement: d.displacement.trim(),
      ice,
      sort_order: Number(d.sort_order) || 0,
      is_active: d.is_active,
    }
  }

  async function saveBracket(id: string | null) {
    const payload = bracketPayload(bracketDraft)
    if (typeof payload === 'string') {
      toast.error(payload)
      return
    }
    const ok = await run(() =>
      id ? updateTaxIceBracket(id, payload) : createTaxIceBracket(payload),
    )
    if (ok) {
      setEditingBracket(null)
      setAddingBracket(false)
    }
  }

  async function removeBracket(id: string, label: string) {
    if (
      !(await confirm(`¿Eliminar el tramo «${label}»?`, {
        confirmLabel: 'Eliminar',
      }))
    ) {
      return
    }
    await run(() => deleteTaxIceBracket(id))
  }

  const typeCols = canEdit ? 5 : 4
  const bracketCols = canEdit ? 4 : 3

  // Diagnóstico del mapeo — solo tiene sentido para quien puede arreglarlo.
  const ambiguousBody = canEdit
    ? findAmbiguousBodyStyles(vehicleTypes, CATALOG_BODY_STYLES)
    : []
  const ambiguousFuel = canEdit
    ? findAmbiguousFuelTypes(vehicleTypes, CATALOG_FUEL_TYPES)
    : []
  const uncoveredBody = canEdit
    ? findUncoveredBodyStyles(vehicleTypes, CATALOG_BODY_STYLES)
    : []

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Referencia de impuestos"
      size={canEdit ? 'lg' : 'md'}
    >
      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2
            size={20}
            className="animate-spin text-(--color-ink-faint)"
          />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Tabla 1 — resumen por tipo de vehículo */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
              Impuestos por tipo de vehículo
            </p>

            {(ambiguousBody.length > 0 || ambiguousFuel.length > 0) && (
              <Card className="mb-2 flex items-start gap-3 border-(--color-rust) p-3">
                <AlertTriangle
                  size={16}
                  className="mt-0.5 shrink-0 text-(--color-rust)"
                />
                <div className="text-xs">
                  <p className="font-medium">
                    Mapeo ambiguo: el resolver no va a sugerir nada para estos
                    valores hasta que quede una sola fila activa por valor.
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-(--color-ink-soft)">
                    {ambiguousBody.map((b) => (
                      <li key={b}>
                        Carrocería «{CATALOG_BODY_STYLE_LABEL[b]}»
                      </li>
                    ))}
                    {ambiguousFuel.map((f) => (
                      <li key={f}>
                        Combustible «{CATALOG_FUEL_TYPE_LABEL[f]}»
                      </li>
                    ))}
                  </ul>
                </div>
              </Card>
            )}

            {uncoveredBody.length > 0 && (
              <p className="mb-2 text-xs text-(--color-ink-faint)">
                Sin cobertura:{' '}
                {uncoveredBody
                  .map((b) => CATALOG_BODY_STYLE_LABEL[b])
                  .join(', ')}
                .
              </p>
            )}

            <div className="overflow-x-auto rounded-lg border border-(--color-line)">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
                    <th className={`${thCls} text-left`}>Tipo de vehículo</th>
                    <th className={`${thCls} text-center`}>GA</th>
                    <th className={`${thCls} text-center`}>IVA</th>
                    <th className={`${thCls} text-center`}>ICE</th>
                    {canEdit && <th className={`${thCls} w-20`} />}
                  </tr>
                </thead>
                <tbody>
                  {vehicleTypes.map((row, i) => {
                    const { id, label, ga, iva, ice, is_active } = row
                    const border = i > 0 ? 'border-t border-(--color-line)' : ''

                    if (editingType === id) {
                      return (
                        <Fragment key={id}>
                          <tr className={border}>
                            <td className="px-3 py-2">
                              <input
                                className={editInput}
                                value={typeDraft.label}
                                onChange={(e) =>
                                  setTypeDraft({
                                    ...typeDraft,
                                    label: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                className={`${editInput} text-right`}
                                type="number"
                                step="0.01"
                                value={typeDraft.ga}
                                onChange={(e) =>
                                  setTypeDraft({
                                    ...typeDraft,
                                    ga: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                className={`${editInput} text-right`}
                                type="number"
                                step="0.01"
                                value={typeDraft.iva}
                                onChange={(e) =>
                                  setTypeDraft({
                                    ...typeDraft,
                                    iva: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                className={`${editInput} text-right`}
                                type="number"
                                step="0.01"
                                placeholder="variable"
                                value={typeDraft.ice}
                                onChange={(e) =>
                                  setTypeDraft({
                                    ...typeDraft,
                                    ice: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="px-2 py-2">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => saveType(id)}
                                  title="Guardar"
                                  className={iconBtn}
                                >
                                  {busy ? (
                                    <Loader2
                                      size={13}
                                      className="animate-spin"
                                    />
                                  ) : (
                                    <Check size={13} />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingType(null)}
                                  title="Cancelar"
                                  className={iconBtn}
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            </td>
                          </tr>
                          <tr className={border}>
                            <td
                              colSpan={typeCols}
                              className="bg-(--color-surface-2)/40 px-3 py-2"
                            >
                              <div className="flex flex-wrap gap-4">
                                <CatalogEnumCheckboxGroup
                                  label="Carrocerías"
                                  options={BODY_STYLE_OPTIONS}
                                  selected={typeDraft.body_styles}
                                  onChange={(v) =>
                                    setTypeDraft({
                                      ...typeDraft,
                                      body_styles: v,
                                    })
                                  }
                                />
                                <CatalogEnumCheckboxGroup
                                  label="Combustible"
                                  options={FUEL_TYPE_OPTIONS}
                                  selected={typeDraft.fuel_types}
                                  onChange={(v) =>
                                    setTypeDraft({
                                      ...typeDraft,
                                      fuel_types: v,
                                    })
                                  }
                                />
                              </div>
                            </td>
                          </tr>
                        </Fragment>
                      )
                    }

                    return (
                      <tr key={id} className={border}>
                        <td className="px-3 py-2.5 text-xs">
                          {label}
                          {!is_active && (
                            <span className="ml-1.5 rounded bg-(--color-surface-2) px-1 text-[10px] text-(--color-ink-faint)">
                              Inactivo
                            </span>
                          )}
                          {canEdit && (
                            <p className="mt-0.5 text-[10px] text-(--color-ink-faint)">
                              {summarizeAttrs(row.body_styles, row.fuel_types)}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => pick(onSelectGa, ga)}
                            className={cellBtn}
                          >
                            {pct(ga)}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => pick(onSelectIva, iva)}
                            className={cellBtn}
                          >
                            {pct(iva)}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {ice !== null ? (
                            <button
                              type="button"
                              onClick={() => pick(onSelectIce, ice)}
                              className={cellBtn}
                            >
                              {pct(ice)}
                            </button>
                          ) : (
                            <span className="text-xs italic text-(--color-ink-faint)">
                              variable
                            </span>
                          )}
                        </td>
                        {canEdit && (
                          <td className="px-2 py-2.5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                title="Editar"
                                className={iconBtn}
                                onClick={() => {
                                  setAddingType(false)
                                  setEditingType(id)
                                  setTypeDraft({
                                    label,
                                    ga: toPctInput(ga),
                                    iva: toPctInput(iva),
                                    ice: toPctInput(ice),
                                    sort_order: String(row.sort_order ?? 0),
                                    is_active,
                                    body_styles: [...row.body_styles],
                                    fuel_types: [...row.fuel_types],
                                  })
                                }}
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                title="Eliminar"
                                className={iconBtn}
                                onClick={() => removeType(id, label)}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    )
                  })}

                  {canEdit && addingType && (
                    <>
                      <tr className="border-t border-(--color-line) bg-(--color-surface-2)/40">
                        <td className="px-3 py-2">
                          <input
                            autoFocus
                            className={editInput}
                            placeholder="Tipo de vehículo"
                            value={typeDraft.label}
                            onChange={(e) =>
                              setTypeDraft({
                                ...typeDraft,
                                label: e.target.value,
                              })
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            className={`${editInput} text-right`}
                            type="number"
                            step="0.01"
                            placeholder="GA %"
                            value={typeDraft.ga}
                            onChange={(e) =>
                              setTypeDraft({
                                ...typeDraft,
                                ga: e.target.value,
                              })
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            className={`${editInput} text-right`}
                            type="number"
                            step="0.01"
                            placeholder="IVA %"
                            value={typeDraft.iva}
                            onChange={(e) =>
                              setTypeDraft({
                                ...typeDraft,
                                iva: e.target.value,
                              })
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            className={`${editInput} text-right`}
                            type="number"
                            step="0.01"
                            placeholder="variable"
                            value={typeDraft.ice}
                            onChange={(e) =>
                              setTypeDraft({
                                ...typeDraft,
                                ice: e.target.value,
                              })
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => saveType(null)}
                              title="Añadir"
                              className={iconBtn}
                            >
                              {busy ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Check size={13} />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setAddingType(false)}
                              title="Cancelar"
                              className={iconBtn}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                      <tr className="bg-(--color-surface-2)/40">
                        <td colSpan={typeCols} className="px-3 py-2">
                          <div className="flex flex-wrap gap-4">
                            <CatalogEnumCheckboxGroup
                              label="Carrocerías"
                              options={BODY_STYLE_OPTIONS}
                              selected={typeDraft.body_styles}
                              onChange={(v) =>
                                setTypeDraft({
                                  ...typeDraft,
                                  body_styles: v,
                                })
                              }
                            />
                            <CatalogEnumCheckboxGroup
                              label="Combustible"
                              options={FUEL_TYPE_OPTIONS}
                              selected={typeDraft.fuel_types}
                              onChange={(v) =>
                                setTypeDraft({
                                  ...typeDraft,
                                  fuel_types: v,
                                })
                              }
                            />
                          </div>
                        </td>
                      </tr>
                    </>
                  )}

                  {canEdit && !addingType && (
                    <tr className="border-t border-(--color-line)">
                      <td colSpan={typeCols} className="px-3 py-1.5">
                        <button
                          type="button"
                          className="flex items-center gap-1 text-xs text-(--color-ink-faint) transition-colors hover:text-(--color-copper)"
                          onClick={() => {
                            setEditingType(null)
                            setAddingType(true)
                            setTypeDraft({
                              ...EMPTY_TYPE,
                              sort_order: String(vehicleTypes.length),
                            })
                          }}
                        >
                          <Plus size={12} /> Añadir tipo de vehículo
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tabla 2 — ICE por año y cilindrada */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
              ICE según año y cilindrada
            </p>
            <div className="overflow-x-auto rounded-lg border border-(--color-line)">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
                    <th className={`${thCls} text-left`}>Año</th>
                    <th className={`${thCls} text-left`}>Cilindrada (cc)</th>
                    <th className={`${thCls} text-right`}>ICE</th>
                    {canEdit && <th className={`${thCls} w-20`} />}
                  </tr>
                </thead>
                <tbody>
                  {iceBrackets.map((row, i) => {
                    const { id, year_offset, displacement, ice, is_active } =
                      row
                    const year = currentYear + year_offset
                    const yearLabel =
                      year_offset === 0
                        ? `${year} (año actual)`
                        : `${year} (año anterior)`
                    const border = i > 0 ? 'border-t border-(--color-line)' : ''

                    if (editingBracket === id) {
                      return (
                        <tr key={id} className={border}>
                          <td className="px-2 py-2">
                            <input
                              className={editInput}
                              type="number"
                              title="0 = año actual, -1 = anterior"
                              value={bracketDraft.year_offset}
                              onChange={(e) =>
                                setBracketDraft({
                                  ...bracketDraft,
                                  year_offset: e.target.value,
                                })
                              }
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              className={editInput}
                              value={bracketDraft.displacement}
                              onChange={(e) =>
                                setBracketDraft({
                                  ...bracketDraft,
                                  displacement: e.target.value,
                                })
                              }
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              className={`${editInput} text-right`}
                              type="number"
                              step="0.01"
                              value={bracketDraft.ice}
                              onChange={(e) =>
                                setBracketDraft({
                                  ...bracketDraft,
                                  ice: e.target.value,
                                })
                              }
                            />
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => saveBracket(id)}
                                title="Guardar"
                                className={iconBtn}
                              >
                                {busy ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <Check size={13} />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingBracket(null)}
                                title="Cancelar"
                                className={iconBtn}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    }

                    return (
                      <tr
                        key={id}
                        className={`${border} ${
                          canEdit
                            ? ''
                            : 'cursor-pointer transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)'
                        }`}
                        onClick={
                          canEdit ? undefined : () => pick(onSelectIce, ice)
                        }
                      >
                        <td className="px-3 py-2.5 text-xs">
                          {yearLabel}
                          {!is_active && (
                            <span className="ml-1.5 rounded bg-(--color-surface-2) px-1 text-[10px] text-(--color-ink-faint)">
                              Inactivo
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-xs">{displacement}</td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => pick(onSelectIce, ice)}
                            className={cellBtn}
                          >
                            {pct(ice)}
                          </button>
                        </td>
                        {canEdit && (
                          <td className="px-2 py-2.5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                title="Editar"
                                className={iconBtn}
                                onClick={() => {
                                  setAddingBracket(false)
                                  setEditingBracket(id)
                                  setBracketDraft({
                                    year_offset: String(year_offset),
                                    displacement,
                                    ice: toPctInput(ice),
                                    sort_order: String(row.sort_order ?? 0),
                                    is_active,
                                  })
                                }}
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                title="Eliminar"
                                className={iconBtn}
                                onClick={() => removeBracket(id, displacement)}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    )
                  })}

                  {canEdit && addingBracket && (
                    <tr className="border-t border-(--color-line) bg-(--color-surface-2)/40">
                      <td className="px-2 py-2">
                        <input
                          className={editInput}
                          type="number"
                          title="0 = año actual, -1 = anterior"
                          value={bracketDraft.year_offset}
                          onChange={(e) =>
                            setBracketDraft({
                              ...bracketDraft,
                              year_offset: e.target.value,
                            })
                          }
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          autoFocus
                          className={editInput}
                          placeholder="0 – 2.000 cc"
                          value={bracketDraft.displacement}
                          onChange={(e) =>
                            setBracketDraft({
                              ...bracketDraft,
                              displacement: e.target.value,
                            })
                          }
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          className={`${editInput} text-right`}
                          type="number"
                          step="0.01"
                          placeholder="ICE %"
                          value={bracketDraft.ice}
                          onChange={(e) =>
                            setBracketDraft({
                              ...bracketDraft,
                              ice: e.target.value,
                            })
                          }
                        />
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => saveBracket(null)}
                            title="Añadir"
                            className={iconBtn}
                          >
                            {busy ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Check size={13} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAddingBracket(false)}
                            title="Cancelar"
                            className={iconBtn}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}

                  {canEdit && !addingBracket && (
                    <tr className="border-t border-(--color-line)">
                      <td colSpan={bracketCols} className="px-3 py-1.5">
                        <button
                          type="button"
                          className="flex items-center gap-1 text-xs text-(--color-ink-faint) transition-colors hover:text-(--color-copper)"
                          onClick={() => {
                            setEditingBracket(null)
                            setAddingBracket(true)
                            setBracketDraft({
                              ...EMPTY_BRACKET,
                              sort_order: String(iceBrackets.length),
                            })
                          }}
                        >
                          <Plus size={12} /> Añadir tramo ICE
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-xs text-(--color-ink-faint)">
            Haz clic en un porcentaje para aplicarlo a la celda correspondiente.
            {canEdit &&
              ' Los porcentajes se escriben en entero (14,94 = 14,94%).'}
          </p>
        </div>
      )}
      {dialog}
    </Modal>
  )
}
