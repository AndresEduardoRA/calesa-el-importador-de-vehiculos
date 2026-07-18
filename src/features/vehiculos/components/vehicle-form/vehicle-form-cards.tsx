'use client'

import { useState, useCallback } from 'react'
import { cn } from '@/lib/utils'
import { Card, Field } from '@/components/ui/ui'
import type { VehicleFormDefaults } from './types'
import { InlineError } from './inline-error'
import { AdvancedSection } from './advanced-section'
import { ImageGallery } from './image-gallery'
import { VehicleAuctionCard } from './vehicle-auction-card'

const MIN_YEAR = 2025

interface Props {
  defaults?: VehicleFormDefaults
  fieldErrors?: Record<string, string>
  onClearError?: ((key: string) => void) | undefined
  onIgnoreIncomplete?: (() => void) | undefined
  warnEmpty?: boolean | undefined
  /**
   * "manual": alta manual — solo lo esencial (nombre, enlace, subasta, lote);
   * el resto va dentro de "Datos avanzados". "full" (por defecto): todo visible.
   */
  mode?: 'full' | 'manual'
}

const WARN_KEYS = [
  'year',
  'mileage',
  'engine_type',
  'color',
  'transmission',
  'title_code',
  'run_and_drive',
  'primary_damage',
  'has_key',
] as const

export function VehicleFormCards({
  defaults = {},
  fieldErrors = {},
  onClearError,
  onIgnoreIncomplete,
  warnEmpty = false,
  mode = 'full',
}: Props) {
  const isManual = mode === 'manual'
  const [warnedFields, setWarnedFields] = useState<Set<string>>(() => {
    if (!warnEmpty) {
      return new Set<string>()
    }
    const warned = new Set<string>()
    for (const key of WARN_KEYS) {
      if (!defaults[key as keyof VehicleFormDefaults]) {
        warned.add(key)
      }
    }
    return warned
  })

  const [localYearError, setLocalYearError] = useState<string | null>(null)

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

  const selectWarnCls = (key: string) =>
    cn(
      'select',
      warnedFields.has(key) ? 'border-orange-400 dark:border-orange-600' : '',
    )

  const clearOn = (key: string) => () => {
    onClearError?.(key)
    clearWarn(key)
  }

  const combinedYearError = fieldErrors.year || localYearError || undefined

  const showIncompleteBanner =
    warnEmpty && !!onIgnoreIncomplete && warnedFields.size > 0

  // Campos de identidad secundarios: en línea (modo full) o dentro de "Datos avanzados" (manual).
  const identityFields = (
    <>
      <Field label="Año">
        <input
          name="year"
          type="number"
          defaultValue={defaults.year}
          className={cn(
            'input',
            combinedYearError
              ? 'border-(--color-rust)'
              : warnedFields.has('year')
                ? 'border-orange-400 dark:border-orange-600'
                : '',
          )}
          onChange={(e) => {
            clearOn('year')()
            setLocalYearError(null)
            const yr = parseInt(e.target.value, 10)
            if (!isNaN(yr) && yr < MIN_YEAR) {
              setLocalYearError(
                `Año ${yr} no permitido. Solo vehículos del año ${MIN_YEAR} en adelante.`,
              )
            }
          }}
        />
        <InlineError message={combinedYearError} />
      </Field>
      <Field label="Color">
        <input
          name="color"
          defaultValue={defaults.color}
          className={inputCls('color')}
          onChange={clearOn('color')}
        />
      </Field>
      <Field label="Tipo de vehículo">
        <input
          name="vehicle_type"
          defaultValue={defaults.vehicle_type}
          placeholder="Automobile, Motorcycle…"
          className="input"
        />
      </Field>
      <Field label="Carrocería (Body style)">
        <input
          name="body_style"
          defaultValue={defaults.body_style}
          placeholder="SUV, Sedan, Coupe…"
          className="input"
        />
      </Field>
      <Field label="VIN / Nº de chasis">
        <input
          name="vin"
          defaultValue={defaults.vin}
          placeholder="1HGCM82633A004352"
          className={inputCls('vin')}
          onChange={clearOn('vin')}
        />
        <InlineError message={err('vin')} />
      </Field>
    </>
  )

  return (
    <>
      {showIncompleteBanner && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2.5 text-sm dark:border-orange-700 dark:bg-orange-950/20">
          <span className="text-orange-700 dark:text-orange-400">
            Algunos campos importantes están vacíos — se muestran en naranja.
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

      {/* ── Información del vehículo ── */}
      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Información del vehículo</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Lote *">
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
          <div className="sm:col-span-2">
            <Field label="Enlace">
              <input
                name="source_url"
                type="url"
                defaultValue={defaults.source_url}
                placeholder="https://www.copart.com/lot/…"
                className="input"
              />
            </Field>
          </div>
          {!isManual && identityFields}
        </div>
      </Card>

      {/* ── Subasta ── */}
      <VehicleAuctionCard
        defaults={defaults}
        fieldErrors={fieldErrors}
        onClearError={onClearError}
        warnedFields={warnedFields}
        onClearWarn={clearWarn}
        lotNumber={defaults.lot}
        yardTimeZone={defaults.yard_time_zone}
      />

      <AdvancedSection collapse={isManual}>
        {isManual && (
          <Card className="p-6">
            <h2 className="mb-4 font-semibold">Datos del vehículo</h2>
            <div className="grid gap-4 sm:grid-cols-2">{identityFields}</div>
          </Card>
        )}

        {/* ── Imágenes ── */}
        <Card className="p-6">
          <h2 className="mb-1 font-semibold">Imágenes</h2>
          <p className="mb-4 text-xs text-(--color-text-muted)">
            Arrastra para reordenar · ★ para cambiar la principal · máximo 5
            imágenes
          </p>
          <ImageGallery
            defaults={defaults}
            fieldErrors={fieldErrors}
            onClearError={onClearError}
            allImages={defaults.all_images}
          />
        </Card>

        {/* ── Detalles técnicos ── */}
        <Card className="p-6">
          <h2 className="mb-4 font-semibold">Detalles técnicos</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Transmisión (Transmission)">
              <select
                name="transmission"
                defaultValue={defaults.transmission}
                className={selectWarnCls('transmission')}
                onChange={clearOn('transmission')}
              >
                <option value="">—</option>
                <option value="automatic">Automática</option>
                <option value="manual">Manual</option>
                <option value="cvt">CVT</option>
                <option value="other">Otra</option>
              </select>
            </Field>
            <Field label="Kilometraje (Odometer)">
              <input
                name="mileage"
                type="number"
                min="0"
                step="1"
                defaultValue={defaults.mileage}
                className={inputCls('mileage')}
                onChange={clearOn('mileage')}
                placeholder="0"
              />
              <InlineError message={err('mileage')} />
            </Field>
            <Field label="Motor (Engine type)">
              <input
                name="engine_type"
                defaultValue={defaults.engine_type}
                placeholder="3.5L V-6 DOHC"
                className={inputCls('engine_type')}
                onChange={clearOn('engine_type')}
              />
            </Field>
            <Field label="Cilindros">
              <input
                name="cylinders"
                defaultValue={defaults.cylinders}
                placeholder="4, 6, ROTARY, ELECTRIC…"
                className="input"
              />
            </Field>
            <Field label="Tren motriz (Drivetrain)">
              <input
                name="drivetrain"
                defaultValue={defaults.drivetrain}
                placeholder="FWD, RWD, AWD, 4WD…"
                className="input"
              />
            </Field>
            <Field label="Combustible (Fuel type)">
              <input
                name="fuel_type"
                defaultValue={defaults.fuel_type}
                className={selectWarnCls('fuel_type')}
                placeholder="Gasoline, Electric, Hybrid…"
              />
            </Field>
            <Field label="¿Tiene llave?">
              <select
                name="has_key"
                defaultValue={defaults.has_key ?? ''}
                className={selectWarnCls('has_key')}
                onChange={clearOn('has_key')}
              >
                <option value="">—</option>
                <option value="true">Sí</option>
                <option value="false">No</option>
              </select>
            </Field>
            <Field label="Ubicación (Location)">
              <input
                name="location"
                defaultValue={defaults.location}
                placeholder="Patio / Aduana / EE.UU."
                className="input"
              />
            </Field>
          </div>
        </Card>

        {/* ── Daños ── */}
        <Card className="p-6">
          <h2 className="mb-4 font-semibold">Daños</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Daño primario">
              <input
                name="primary_damage"
                defaultValue={defaults.primary_damage}
                placeholder="Front End, Side…"
                className={inputCls('primary_damage')}
                onChange={clearOn('primary_damage')}
              />
            </Field>
            <Field label="Daño secundario">
              <input
                name="secondary_damage"
                defaultValue={defaults.secondary_damage}
                placeholder="Minor Dents/Scratches…"
                className="input"
              />
            </Field>
          </div>
        </Card>
      </AdvancedSection>
    </>
  )
}
