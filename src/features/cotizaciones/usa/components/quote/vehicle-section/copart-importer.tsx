'use client'

import { useState } from 'react'
import {
  AlertTriangle,
  Car,
  Check,
  Download,
  Loader2,
  RotateCcw,
} from 'lucide-react'
import type { CopartScrapedData } from '@/features/vehiculos/actions/actions-copart'
import { lookupVehicleByLot } from '@/features/vehiculos/actions/vehicle-crud'
import { useScrapingStore } from '@/features/cotizaciones/stores/scraping-store'
import { normalizeCopartInput } from '@/features/cotizaciones/usa/utils/copart-input'
import { toCopartUrl } from '@/features/cotizaciones/usa/utils/url'
import type { LinkedVehicle } from '../../../types'

export type ExistingVehicle = Pick<
  LinkedVehicle,
  'id' | 'lot' | 'name' | 'image_url'
> & { id: string }

export interface ImportedPayload {
  lot: string
  data: CopartScrapedData
  sourceUrl?: string | undefined
}

/**
 * Importador de Copart (pegar link o número de lote). Extraído del modal de
 * crear vehículo para vivir directamente en el modal de vehículo. Conserva 1:1
 * todas las protecciones previas a la llamada a la API:
 *
 * - `normalizeCopartInput`: normaliza URL→lote y valida el formato.
 * - `lookupVehicleByLot`: comprobación previa en BD antes de scrapear.
 * - `useScrapingStore`: deduplica peticiones en vuelo, cachea por lote (sesión),
 *   aplica cooldown tras fallo y sobrevive al cierre del modal (store a nivel de
 *   módulo). Al reabrir, restaura el lote en curso/resuelto sin relanzar nada.
 * - `disabled={importing}`: bloquea el doble submit.
 *
 * Al resolver: si el lote ya existe en BD ofrece vincularlo (`onSelectExisting`);
 * si se scrapea con éxito, entrega los datos para abrir el formulario de
 * confirmación (`onImported`).
 */
export function CopartImporter({
  onImported,
  onSelectExisting,
}: {
  onImported: (payload: ImportedPayload) => void
  onSelectExisting: (vehicle: ExistingVehicle) => void
}) {
  const byLot = useScrapingStore((s) => s.byLot)
  const setCurrentLot = useScrapingStore((s) => s.setCurrentLot)
  const importLot = useScrapingStore((s) => s.importLot)
  // Restaura el lote en curso/resuelto al reabrir el modal (no relanza nada).
  const [activeLot, setActiveLot] = useState<string | null>(
    () => useScrapingStore.getState().currentLot,
  )
  const [importInput, setImportInput] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [existing, setExisting] = useState<ExistingVehicle | null>(null)

  const lotState = activeLot ? byLot[activeLot] : undefined
  const importing = lotState?.status === 'loading' || checking
  const importedData = lotState?.status === 'done' ? lotState.data : null

  async function handleImport(force = false) {
    const parsed = normalizeCopartInput(importInput)
    if ('error' in parsed) {
      setImportError(parsed.error)
      return
    }
    setImportError(null)
    setExisting(null)
    const targetLot = parsed.lot
    setActiveLot(targetLot)
    setCurrentLot(targetLot)

    // Comprobar PRIMERO en la BD: si el lote ya existe, no scrapear.
    if (!force) {
      setChecking(true)
      const { vehicle } = await lookupVehicleByLot(targetLot)
      setChecking(false)
      if (vehicle?.id) {
        setExisting({ ...vehicle, id: vehicle.id })
        return
      }
    }
    await importLot(targetLot, { force })
  }

  function clearImport() {
    setActiveLot(null)
    setCurrentLot(null)
    setImportInput('')
    setImportError(null)
    setExisting(null)
  }

  function confirmImported() {
    if (!activeLot || !importedData) {
      return
    }
    onImported({
      lot: importedData.lot ?? activeLot,
      data: importedData,
      sourceUrl: toCopartUrl(activeLot),
    })
  }

  return (
    <div className="space-y-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
      <p className="text-xs font-medium text-(--color-ink-soft)">
        Importar desde Copart (opcional)
      </p>
      <div className="flex gap-2">
        <input
          type="text"
          value={importInput}
          onChange={(e) => {
            setImportInput(e.target.value)
            setImportError(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleImport()
            }
          }}
          placeholder="Pega el enlace o el número de lote…"
          className="input h-9 flex-1 text-sm"
        />
        <button
          type="button"
          onClick={() => handleImport()}
          disabled={importing || importInput.trim().length === 0}
          className="btn btn-copper btn-sm shrink-0 gap-1.5"
        >
          {importing ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Download size={14} />
          )}
          Traer datos
        </button>
      </div>

      {importError && (
        <p className="flex items-center gap-1.5 text-xs text-(--color-rust)">
          <AlertTriangle size={13} /> {importError}
        </p>
      )}

      {/* Lote ya existente en la BD */}
      {existing && (
        <div className="flex items-center gap-3 rounded-md border border-amber-300/70 bg-amber-50 p-2.5 dark:border-amber-700/50 dark:bg-amber-900/20">
          {existing.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={existing.image_url}
              alt=""
              className="h-11 w-14 shrink-0 rounded object-cover"
            />
          ) : (
            <div className="flex h-11 w-14 shrink-0 items-center justify-center rounded bg-(--color-surface-3) text-(--color-ink-faint)">
              <Car size={16} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{existing.name}</p>
            <p className="text-xs text-(--color-ink-soft)">
              Ya existe · Lote {existing.lot}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectExisting(existing)}
            className="btn btn-copper btn-sm shrink-0"
          >
            Seleccionar
          </button>
          <button
            type="button"
            onClick={() => handleImport(true)}
            className="btn btn-ghost btn-sm shrink-0 gap-1"
            title="Scrapear de nuevo aunque ya exista"
          >
            <RotateCcw size={13} /> Actualizar
          </button>
        </div>
      )}

      {/* Error de scraping */}
      {lotState?.status === 'error' && lotState.errorMessage && (
        <p className="flex items-center gap-1.5 text-xs text-(--color-rust)">
          <AlertTriangle size={13} /> {lotState.errorMessage}
        </p>
      )}

      {/* Importado con éxito */}
      {importedData && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-green-300/70 bg-green-50 p-2.5 text-xs text-green-700 dark:border-green-700/50 dark:bg-green-900/20 dark:text-green-400">
          <Check size={14} className="shrink-0" />
          <span className="min-w-0 flex-1">
            Datos importados de Copart. Revísalos y confirma.
          </span>
          <button
            type="button"
            onClick={confirmImported}
            className="btn btn-copper btn-sm shrink-0"
          >
            Revisar y confirmar
          </button>
          <button
            type="button"
            onClick={clearImport}
            className="font-medium underline hover:no-underline"
          >
            Limpiar
          </button>
        </div>
      )}
    </div>
  )
}
