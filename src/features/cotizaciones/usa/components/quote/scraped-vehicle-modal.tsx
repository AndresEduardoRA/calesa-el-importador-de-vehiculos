'use client'

import { useCallback, useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { useConfirm } from '@/components/ui/use-confirm'
import type { CopartScrapedData } from '@/features/vehiculos/actions/actions-copart'
import {
  createVehicleFromForm,
  fetchVehicleById,
  updateVehicleFromForm,
} from '@/features/vehiculos/actions/vehicle-crud'
import { FormField } from '@/features/vehiculos/components/vehicle-form/form-field'
import { InlineError } from '@/features/vehiculos/components/vehicle-form/inline-error'
import { InlineWarning } from '@/features/vehiculos/components/vehicle-form/inline-warning'
import { VehicleAuctionCard } from '@/features/vehiculos/components/vehicle-form/vehicle-auction-card'
import { ImageGallery } from '@/features/vehiculos/components/vehicle-form/image-gallery'
import type { VehicleFormDefaults } from '@/features/vehiculos/components/vehicle-form/types'
import {
  WARN_KEYS,
  IDENTITY_EXTRA_FIELDS,
  TECHNICAL_FIELDS,
  CONDITION_FIELDS,
  DAMAGE_FIELDS,
} from '@/features/vehiculos/lib/form-fields'
import {
  MIN_VEHICLE_YEAR,
  isYearBelowMinimum,
} from '@/features/vehiculos/lib/vehicle-auction/parse'
import {
  applyChoice,
  applyPhotoChoice,
  formDataToDefaults,
  mergeScrapeOntoStored,
  scrapedToFormValues,
  vinChangeWarning,
  type Choice,
  type FieldChange,
  type PhotoChoice,
  type ScrapeMerge,
} from '@/features/vehiculos/lib/scrape-merge'
import type { PhaseLock } from '@/lib/phase-lock'
import { detectPlatformFromUrl } from '@/features/vehiculos/lib/vehicle-auction/platform'
import {
  resolveUpdateFailureActions,
  resolveVehicleModalMode,
  resolveVehicleSaveMode,
  shouldMergeScrape,
} from '../../utils/vehicle-save-mode'
import { ScrapeDiffPanel } from './scraped-diff'
import type { LinkedVehicle } from '../../types'
import type { VehicleUpdateFailure } from '@/features/vehiculos/types'
import type { AuctionPlatform } from '@/types/database'

// Campos por descriptor de `form-fields.ts`, elegidos uno por uno (no
// mapeando el array entero) porque esta agrupación reparte los campos entre
// secciones distinto de como las agrupaba el viejo formulario por tarjetas
// (`VehicleFormCards`, eliminado — este modal ya tiene su propio formulario).
const colorField = IDENTITY_EXTRA_FIELDS.find((f) => f.name === 'color')!
const vehicleTypeField = IDENTITY_EXTRA_FIELDS.find(
  (f) => f.name === 'vehicle_type',
)!
const bodyStyleField = IDENTITY_EXTRA_FIELDS.find(
  (f) => f.name === 'body_style',
)!
const vinField = IDENTITY_EXTRA_FIELDS.find((f) => f.name === 'vin')!

const transmissionField = TECHNICAL_FIELDS.find(
  (f) => f.name === 'transmission',
)!
const drivetrainField = TECHNICAL_FIELDS.find((f) => f.name === 'drivetrain')!
const engineTypeField = TECHNICAL_FIELDS.find((f) => f.name === 'engine_type')!
const cylindersField = TECHNICAL_FIELDS.find((f) => f.name === 'cylinders')!
const fuelTypeField = TECHNICAL_FIELDS.find((f) => f.name === 'fuel_type')!
const hasKeyField = TECHNICAL_FIELDS.find((f) => f.name === 'has_key')!
const mileageField = TECHNICAL_FIELDS.find((f) => f.name === 'mileage')!
const locationField = TECHNICAL_FIELDS.find((f) => f.name === 'location')!

const titleCodeField = CONDITION_FIELDS.find((f) => f.name === 'title_code')!
const runAndDriveField = CONDITION_FIELDS.find(
  (f) => f.name === 'run_and_drive',
)!

const primaryDamageField = DAMAGE_FIELDS.find(
  (f) => f.name === 'primary_damage',
)!
const secondaryDamageField = DAMAGE_FIELDS.find(
  (f) => f.name === 'secondary_damage',
)!

/**
 * Agrupador plano de campos: kicker en mayúsculas + línea divisoria, sin
 * envolver en `Card` (evita tarjetas dentro de tarjetas en el layout de dos
 * columnas). Local a este modal a propósito, igual que en
 * `catalog-vehicle-modal.tsx` (China) — mismo patrón, duplicado adrede.
 */
function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="border-b border-(--color-line) pb-2">
        <h3 className="kicker">{title}</h3>
      </div>
      <div className="mt-4 space-y-4">{children}</div>
    </div>
  )
}

function parseYearInput(raw: string | undefined): number | undefined {
  if (!raw) {
    return undefined
  }
  const n = parseInt(raw, 10)
  return isNaN(n) ? undefined : n
}

function yearWarningMessage(year: number): string {
  return `Año ${year} anterior al mínimo permitido (${MIN_VEHICLE_YEAR}). Se puede guardar igual.`
}

export function ScrapedVehicleModal({
  lot,
  data,
  sourceUrl,
  vehicleId,
  platformHint,
  editDefaults,
  stored,
  phaseLock,
  onSave,
  onClose,
  onIgnoreIncomplete,
  warnEmpty,
}: {
  lot: string
  data?: CopartScrapedData
  sourceUrl?: string | undefined
  vehicleId?: string | undefined
  /** La subasta que resolvió el scrape: la plataforma cuando no hay URL. */
  platformHint?: AuctionPlatform | undefined
  editDefaults?: VehicleFormDefaults
  /**
   * Lo guardado en el vehículo que este scrape actualiza. Con él el formulario NACE de lo
   * guardado y el scrape se mezcla encima (`lib/scrape-merge.ts`), y el modal muestra qué
   * cambia. Sin él, un `data` con `vehicleId` no se guarda: sería pisar a ciegas.
   */
  stored?: VehicleFormDefaults | undefined
  /** Lo que la fase actual del vehículo pide como bloqueante (aviso de cambio de VIN). */
  phaseLock?: PhaseLock | null | undefined
  onSave: (vehicle: LinkedVehicle) => void
  onClose: () => void
  onIgnoreIncomplete?: (() => void) | undefined
  warnEmpty?: boolean
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Por qué se rechazó el último guardado (decide qué salidas se ofrecen).
  const [failure, setFailure] = useState<VehicleUpdateFailure | undefined>(
    undefined,
  )
  // Lo ya guardado en el vehículo, cuando la persona elige «Editar a mano» tras
  // un rechazo de H2: reemplaza lo traído por el scrape como base del formulario.
  const [manualDefaults, setManualDefaults] =
    useState<VehicleFormDefaults | null>(null)
  const [loadingManual, setLoadingManual] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const isEdit = resolveVehicleSaveMode(vehicleId) === 'update'
  const merging = shouldMergeScrape({
    hasScrapedData: data != null,
    vehicleId,
    hasStored: stored != null,
  })

  // Lo traído por el scrape como valores del formulario (para crear, o para mezclar encima de lo guardado).
  const [incoming] = useState<VehicleFormDefaults>(() => ({
    ...scrapedToFormValues(lot, data),
    source_url: sourceUrl,
  }))
  // La mezcla se hace una vez, al abrir: lo que la persona elija después se aplica sobre el
  // formulario vivo, no se recalcula.
  const [merge] = useState<ScrapeMerge | null>(() =>
    merging && stored ? mergeScrapeOntoStored(stored, incoming) : null,
  )
  // Elecciones del diff (campo → guardado/nuevo) y de las fotos.
  const [choices, setChoices] = useState<Record<string, Choice>>(() =>
    Object.fromEntries(
      (merge?.changes ?? []).map((c) => [c.key, c.defaultChoice]),
    ),
  )
  const [photoChoice, setPhotoChoice] = useState<PhotoChoice>('proposed')
  // El formulario usa `defaultValue`: cambiar una elección rearma sus defaults desde lo que la
  // persona ya escribió y lo remonta con otra `key`.
  const [formBase, setFormBase] = useState<VehicleFormDefaults | null>(
    () => merge?.merged ?? null,
  )
  const [formKey, setFormKey] = useState(0)
  const { confirm, dialog } = useConfirm()

  // El copy sale del modo REAL (importado nuevo / actualizando uno que ya
  // existía / alta manual / edición manual), no de `isEdit`, que colapsaba
  // los dos primeros. `isEdit` sigue mandando en la rama de guardado.
  const modalMode = resolveVehicleModalMode({
    hasScrapedData: data != null && manualDefaults == null,
    vehicleId,
  })

  const defaults: VehicleFormDefaults = manualDefaults ??
    formBase ??
    editDefaults ?? {
      ...incoming,
    }
  const showDiff = merge != null && manualDefaults == null

  // ── Estado de "campo importante vacío" (antes vivía en el viejo formulario
  // por tarjetas, ya eliminado) ──
  const [warnedFields, setWarnedFields] = useState<Set<string>>(() => {
    const warned = new Set<string>()
    // Un scrape que llegó sin lote o sin nombre no se descarta: se abre acá
    // con esos dos campos (los únicos obligatorios) marcados, que es lo que
    // el importador promete al mandar a "Completar datos".
    if (data) {
      for (const key of ['lot', 'name'] as const) {
        if (!defaults[key]) {
          warned.add(key)
        }
      }
    }
    // Año viejo (precargado del scrape o de una edición): se avisa siempre,
    // no solo cuando `warnEmpty` pidió avisar de campos vacíos.
    if (isYearBelowMinimum(parseYearInput(defaults.year))) {
      warned.add('year')
    }
    if (!warnEmpty) {
      return warned
    }
    for (const key of WARN_KEYS) {
      if (!defaults[key as keyof VehicleFormDefaults]) {
        warned.add(key)
      }
    }
    return warned
  })
  const [yearWarningText, setYearWarningText] = useState<string | null>(() => {
    const y = parseYearInput(defaults.year)
    return isYearBelowMinimum(y) ? yearWarningMessage(y!) : null
  })

  const clearWarn = useCallback((key: string) => {
    setWarnedFields((prev) => {
      if (!prev.has(key)) {
        return prev
      }
      const next = new Set(prev)
      next.delete(key)
      return next
    })
  }, [])

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      const { [key]: _drop, ...rest } = prev
      return rest
    })
  }

  const clearOn = (key: string) => () => {
    clearFieldError(key)
    clearWarn(key)
  }

  const err = (key: string) => fieldErrors[key]

  const inputCls = (key: string) =>
    cn(
      'input',
      fieldErrors[key]
        ? 'border-(--color-rust)'
        : warnedFields.has(key)
          ? 'border-orange-400 dark:border-orange-600'
          : '',
    )

  const showIncompleteBanner =
    warnEmpty && !!onIgnoreIncomplete && warnedFields.size > 0

  const MODAL_COPY: Record<
    typeof modalMode,
    { title: string; subtitle: string; submit: string }
  > = {
    'import-create': {
      title: 'Confirmar vehículo importado',
      subtitle: 'Revisá los datos traídos de la subasta antes de guardar.',
      submit: 'Guardar y vincular',
    },
    'import-update': {
      title: 'Confirmar datos actualizados',
      subtitle:
        'Este lote ya estaba en la base. Abajo ves qué cambia; lo que el scrape no trae se conserva.',
      submit: 'Actualizar y vincular',
    },
    'manual-create': {
      title: 'Crear vehículo',
      subtitle: 'Completa los datos para crear el vehículo.',
      submit: 'Guardar y vincular',
    },
    'manual-edit': {
      title: 'Editar vehículo',
      subtitle: 'Actualiza los datos del vehículo.',
      submit: 'Guardar cambios',
    },
  }
  const modalTitle = MODAL_COPY[modalMode].title
  const modalSubtitle = MODAL_COPY[modalMode].subtitle

  async function handleSave(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (saving || !formRef.current) {
      return
    }
    const fd = new FormData(formRef.current)

    const lotVal = (fd.get('lot') as string)?.trim()
    const nameVal = (fd.get('name') as string)?.trim()

    const newErrors: Record<string, string> = {}
    if (!lotVal) {
      newErrors.lot = 'El lote es obligatorio.'
    }
    if (!nameVal) {
      newErrors.name = 'El nombre es obligatorio.'
    }
    if (Object.keys(newErrors).length > 0) {
      setFieldErrors(newErrors)
      return
    }
    setFieldErrors({})

    // Un scrape sobre un vehículo guardado sin tener lo guardado a la vista pisaría todo lo que
    // apibara no trae. No pasa (quien abre el modal lee la fila antes), pero si pasara, no se guarda.
    if (data && isEdit && !stored) {
      setError(
        'No se pudo leer lo guardado del vehículo: cerrá y volvé a intentar.',
      )
      return
    }

    // La fase actual pide el VIN y este guardado lo cambia: se avisa antes de escribir.
    const vinWarn = vinChangeWarning(
      phaseLock,
      stored?.vin,
      fd.get('vin') as string | null,
    )
    if (
      vinWarn &&
      !(await confirm(vinWarn, {
        title: 'Cambia el VIN',
        confirmLabel: 'Actualizar igual',
        zIndex: 10_000,
      }))
    ) {
      return
    }

    const imageUrl = (fd.get('image_url') as string) || null

    setSaving(true)
    setError(null)
    setFailure(undefined)

    // Sin el try/catch, una server action que rechaza (red, 500) dejaba
    // `saving` en true para siempre y el botón de guardar quedaba muerto.
    try {
      if (isEdit) {
        const res = await updateVehicleFromForm(vehicleId!, fd, platformHint)
        if (res.error) {
          setError(res.error)
          setFailure(res.reason)
          return
        }
        onSave({
          id: vehicleId!,
          lot: lotVal,
          name: nameVal,
          image_url: imageUrl,
        })
      } else {
        const res = await createVehicleFromForm(fd, sourceUrl, platformHint)
        if (res.error || !res.id) {
          setError(res.error ?? 'Error al crear el vehículo.')
          return
        }
        onSave({
          id: res.id,
          lot: lotVal,
          name: nameVal,
          image_url: imageUrl,
        })
      }
    } catch {
      setError('No se pudo guardar: se cortó la conexión. Probá de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  // Tras un rechazo de H2 en una importación que actualiza: las salidas que
  // ofrece el modal (la base decide; esto no intenta saltar la guarda).
  const failureActions = resolveUpdateFailureActions(failure, modalMode)

  /** Rearma el formulario desde lo que la persona ya escribió, con `next` aplicado encima. */
  function rebuildForm(
    apply: (live: VehicleFormDefaults) => VehicleFormDefaults,
  ) {
    if (!formRef.current) {
      return
    }
    const live = formDataToDefaults(
      new FormData(formRef.current),
      defaults.all_images,
    )
    const next = apply(live)
    setFormBase(next)
    setFormKey((k) => k + 1)
    const y = parseYearInput(next.year)
    setYearWarningText(isYearBelowMinimum(y) ? yearWarningMessage(y!) : null)
  }

  function chooseField(change: FieldChange, choice: Choice) {
    if (!stored) {
      return
    }
    setChoices((prev) => ({ ...prev, [change.key]: choice }))
    rebuildForm((live) => applyChoice(live, change, choice, stored, incoming))
  }

  function choosePhotos(choice: PhotoChoice) {
    if (!merge?.photos) {
      return
    }
    const photos = merge.photos
    setPhotoChoice(choice)
    rebuildForm((live) => applyPhotoChoice(live, photos, choice))
  }

  function keepAllSaved() {
    if (!stored || !merge) {
      return
    }
    setChoices(
      Object.fromEntries(merge.changes.map((c) => [c.key, 'saved' as Choice])),
    )
    setPhotoChoice('saved')
    rebuildForm((live) => {
      let next = live
      for (const change of merge.changes) {
        next = applyChoice(next, change, 'saved', stored, incoming)
      }
      return merge.photos ? applyPhotoChoice(next, merge.photos, 'saved') : next
    })
  }

  // El VIN que quedaría con las elecciones de ahora, para avisar ya en el diff.
  const vinChange = merge?.changes.find((c) => c.key === 'vin')
  const vinWarningNow =
    vinChange && choices['vin'] !== 'saved'
      ? vinChangeWarning(phaseLock, stored?.vin, vinChange.incoming)
      : null

  /** «Editar a mano»: vuelve a lo guardado en el vehículo, sin lo traído del scrape. */
  async function handleEditManually() {
    if (!vehicleId || loadingManual) {
      return
    }
    setLoadingManual(true)
    try {
      const res = await fetchVehicleById(vehicleId)
      if (res.error) {
        setError(res.error)
        setFailure(undefined)
        return
      }
      const saved = res as VehicleFormDefaults
      setManualDefaults(saved)
      setFormKey((k) => k + 1)
      setWarnedFields(new Set())
      const y = parseYearInput(saved.year)
      setYearWarningText(isYearBelowMinimum(y) ? yearWarningMessage(y!) : null)
      setFieldErrors({})
      setError(null)
      setFailure(undefined)
    } catch {
      setError('No se pudo leer el vehículo guardado. Probá de nuevo.')
    } finally {
      setLoadingManual(false)
    }
  }

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={modalTitle}
      subtitle={modalSubtitle}
      size="2xl"
      noPadding
    >
      <form
        key={formKey}
        ref={formRef}
        onSubmit={handleSave}
        className="contents"
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            {showIncompleteBanner && (
              <div className="mb-6 flex items-center justify-between gap-3 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2.5 text-sm dark:border-orange-700 dark:bg-orange-950/20">
                <span className="text-orange-700 dark:text-orange-400">
                  Algunos campos importantes están vacíos — se muestran en
                  naranja.
                </span>
                <button
                  type="button"
                  onClick={onIgnoreIncomplete}
                  className="shrink-0 rounded px-2 py-1 text-xs font-medium text-orange-700 hover:bg-orange-100 dark:text-orange-400 dark:hover:bg-orange-900/30"
                >
                  Ignorar
                </button>
              </div>
            )}

            {showDiff && merge && (
              <ScrapeDiffPanel
                merge={merge}
                choices={choices}
                photoChoice={photoChoice}
                vinWarning={vinWarningNow}
                onChoose={(key, choice) => {
                  const change = merge.changes.find((c) => c.key === key)
                  if (change) {
                    chooseField(change, choice)
                  }
                }}
                onChoosePhotos={choosePhotos}
                onKeepAllSaved={keepAllSaved}
              />
            )}

            <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-x-8 gap-y-6">
              {/* ── Columna izquierda ── */}
              <div className="flex min-w-0 flex-col gap-6">
                <Section title="El lote">
                  <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
                    <Field
                      label="Lote *"
                      hint={
                        detectPlatformFromUrl(defaults.source_url) === 'iaai'
                          ? 'En IAAI es el Stock #, no el número del enlace.'
                          : undefined
                      }
                    >
                      <input
                        name="lot"
                        required
                        defaultValue={defaults.lot}
                        className={inputCls('lot')}
                        onChange={clearOn('lot')}
                      />
                      <InlineError message={err('lot')} />
                    </Field>
                    <Field label="Nombre *">
                      <input
                        name="name"
                        required
                        defaultValue={defaults.name}
                        placeholder="Toyota RAV4 2025"
                        className={inputCls('name')}
                        onChange={clearOn('name')}
                      />
                      <InlineError message={err('name')} />
                    </Field>
                  </div>

                  <Field label="Enlace">
                    <input
                      name="source_url"
                      type="url"
                      defaultValue={defaults.source_url}
                      placeholder="https://www.copart.com/lot/…"
                      className="input"
                    />
                  </Field>

                  <VehicleAuctionCard
                    bare
                    defaults={defaults}
                    fieldErrors={fieldErrors}
                    onClearError={clearFieldError}
                    warnedFields={warnedFields}
                    onClearWarn={clearWarn}
                    lotNumber={defaults.lot}
                    yardTimeZone={defaults.yard_time_zone}
                  />
                </Section>

                <Section title="Datos del vehículo">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Año">
                      <input
                        name="year"
                        type="number"
                        defaultValue={defaults.year}
                        className={inputCls('year')}
                        onChange={(e) => {
                          clearOn('year')()
                          const yr = parseYearInput(e.target.value)
                          if (isYearBelowMinimum(yr)) {
                            setWarnedFields((prev) => new Set(prev).add('year'))
                            setYearWarningText(yearWarningMessage(yr!))
                          } else {
                            setYearWarningText(null)
                          }
                        }}
                      />
                      <InlineWarning message={yearWarningText} />
                    </Field>
                    <FormField
                      descriptor={colorField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                    <FormField
                      descriptor={vinField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      descriptor={vehicleTypeField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                    <FormField
                      descriptor={bodyStyleField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                  </div>
                </Section>
              </div>

              {/* ── Columna derecha ── */}
              <div className="flex min-w-0 flex-col gap-6">
                <Section title="Ficha técnica">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <FormField
                      descriptor={transmissionField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                    <FormField
                      descriptor={drivetrainField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                    <FormField
                      descriptor={engineTypeField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <FormField
                      descriptor={cylindersField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                    <FormField
                      descriptor={fuelTypeField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                    <FormField
                      descriptor={mileageField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                  </div>
                  <FormField
                    descriptor={locationField}
                    defaults={defaults}
                    fieldErrors={fieldErrors}
                    warnedFields={warnedFields}
                    onClear={clearOn}
                  />
                </Section>

                <Section title="Condición y título">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <FormField
                      descriptor={titleCodeField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                    <FormField
                      descriptor={runAndDriveField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                    <FormField
                      descriptor={hasKeyField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      descriptor={primaryDamageField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                    <FormField
                      descriptor={secondaryDamageField}
                      defaults={defaults}
                      fieldErrors={fieldErrors}
                      warnedFields={warnedFields}
                      onClear={clearOn}
                    />
                  </div>
                  {/* No controlado (defaultValue): a diferencia de sale_status/
                      sale_flags, este campo no vive detrás de un modal-portal,
                      así que no necesita estado de React ni hidden input. */}
                  <Field label="Nota de subasta">
                    <textarea
                      name="auction_note"
                      rows={3}
                      defaultValue={defaults.auction_note ?? ''}
                      className="textarea"
                    />
                  </Field>
                </Section>
              </div>
            </div>

            <div className="mt-6">
              <Section title="Imágenes">
                <ImageGallery
                  variant="strip"
                  defaults={defaults}
                  fieldErrors={fieldErrors}
                  onClearError={clearFieldError}
                  allImages={defaults.all_images}
                />
              </Section>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-(--color-line) p-4">
            <div className="min-w-0">
              {error && (
                <p role="alert" className="text-sm text-(--color-rust-ink)">
                  {error}
                </p>
              )}
              {failureActions.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {failureActions.includes('edit-manual') && (
                    <button
                      type="button"
                      onClick={handleEditManually}
                      disabled={loadingManual || saving}
                      className="btn btn-copper btn-sm"
                    >
                      Editar a mano
                    </button>
                  )}
                  {failureActions.includes('leave-as-is') && (
                    <button
                      type="button"
                      onClick={onClose}
                      className="btn btn-ghost btn-sm"
                    >
                      Dejarlo como está
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn btn-copper btn-sm gap-1.5"
              >
                {saving ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Check size={14} />
                )}
                {MODAL_COPY[modalMode].submit}
              </button>
            </div>
          </div>
        </div>
      </form>
      {dialog}
    </Modal>
  )
}
