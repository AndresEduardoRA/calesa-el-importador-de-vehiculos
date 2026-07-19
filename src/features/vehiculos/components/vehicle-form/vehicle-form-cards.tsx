'use client'

import { useState, useCallback } from 'react'
import { cn } from '@/lib/utils'
import { Card, Field } from '@/components/ui/ui'
import type { VehicleFormDefaults } from './types'
import { InlineError } from './inline-error'
import { AdvancedSection } from './advanced-section'
import { ImageGallery } from './image-gallery'
import { VehicleAuctionCard } from './vehicle-auction-card'
import { FormField } from './form-field'
import {
  WARN_KEYS,
  IDENTITY_EXTRA_FIELDS,
  TECHNICAL_FIELDS,
  DAMAGE_FIELDS,
} from '@/features/vehiculos/lib/form-fields'

const MIN_YEAR = 2025

interface VehicleFormCardsProps {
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

export function VehicleFormCards({
  defaults = {},
  fieldErrors = {},
  onClearError,
  onIgnoreIncomplete,
  warnEmpty = false,
  mode = 'full',
}: VehicleFormCardsProps) {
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
      {IDENTITY_EXTRA_FIELDS.map((f) => (
        <FormField
          key={f.name}
          descriptor={f}
          defaults={defaults}
          fieldErrors={fieldErrors}
          warnedFields={warnedFields}
          onClear={clearOn}
        />
      ))}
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
            {TECHNICAL_FIELDS.map((f) => (
              <FormField
                key={f.name}
                descriptor={f}
                defaults={defaults}
                fieldErrors={fieldErrors}
                warnedFields={warnedFields}
                onClear={clearOn}
              />
            ))}
          </div>
        </Card>

        {/* ── Daños ── */}
        <Card className="p-6">
          <h2 className="mb-4 font-semibold">Daños</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {DAMAGE_FIELDS.map((f) => (
              <FormField
                key={f.name}
                descriptor={f}
                defaults={defaults}
                fieldErrors={fieldErrors}
                warnedFields={warnedFields}
                onClear={clearOn}
              />
            ))}
          </div>
        </Card>
      </AdvancedSection>
    </>
  )
}
