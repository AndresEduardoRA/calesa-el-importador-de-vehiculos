'use client'

import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Car,
  Check,
  Download,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'
import type { CopartScrapedData } from '@/features/vehiculos/actions/actions-copart'
import {
  lookupVehicleByLot,
  lookupVehicleBySourceUrl,
} from '@/features/vehiculos/actions/vehicle-crud'
import { detectPlatformFromUrl } from '@/features/vehiculos/lib/vehicle-auction/platform'
import {
  lotCacheKey,
  secondsUntil,
  useScrapingStore,
} from '@/features/cotizaciones/stores/scraping-store'
import { normalizeCopartInput } from '@/features/cotizaciones/usa/utils/copart-input'
import { isAuctionUrl } from '@/features/cotizaciones/usa/utils/url'
import type { LinkedVehicle } from '../../../types'

const INPUT_DEBOUNCE_MS = 350

export type ExistingVehicle = Pick<
  LinkedVehicle,
  'id' | 'lot' | 'name' | 'image_url'
> & { id: string }

export interface ImportedPayload {
  lot: string
  data: CopartScrapedData
  sourceUrl?: string | undefined
  /** Id del vehículo ya existente que este scrape debe actualizar (en vez de
   * crear uno nuevo), resuelto por `checkExisting()`. */
  vehicleId?: string | undefined
}

/** ¿Lo pegado/tecleado parece un link o lote de Copart (en vez de texto de búsqueda)? */
function looksLikeImportInput(input: string): boolean {
  if (isAuctionUrl(input)) {
    return true
  }
  const digits = input.replace(/[\s-]/g, '')
  return digits.length > 0 && /^\d+$/.test(digits)
}

/**
 * Campo único: fusiona el buscador de vehículos en BD con el importador de
 * Copart. El modo se decide por el formato de lo tecleado/pegado
 * (`looksLikeImportInput`):
 *
 * - Texto libre → busca en BD (con debounce, vía `onSearchQueryChange`, que
 *   filtra `VehiclePickerList` en el componente padre).
 * - Link/lote de Copart → comprueba PRIMERO en BD (`lookupVehicleByLot`,
 *   obligatorio antes de scrapear, la API es cara):
 *   - Si existe: se ofrece seleccionarlo directamente y además se refleja
 *     como búsqueda (aparece resaltado en la lista de abajo si está "en
 *     subasta").
 *   - Si no existe: dos acciones explícitas — "Traer datos automáticamente"
 *     (scraping) o "Crear manualmente" (`onOpenCreate`).
 *
 * Conserva 1:1 el resto de protecciones del antiguo `CopartImporter`:
 * `useScrapingStore` (dedup en vuelo, caché por lote, cooldown, resiliencia
 * al cierre del modal) y bloqueo de doble submit (`disabled={importing}`).
 */
export function VehicleQuickFind({
  linkedVehicleId,
  onImported,
  onSelectExisting,
  onSearchQueryChange,
  onOpenCreate,
}: {
  /** Id del vehículo ya vinculado a la cotización, si hay uno. */
  linkedVehicleId?: string | undefined
  onImported: (payload: ImportedPayload) => void
  onSelectExisting: (vehicle: ExistingVehicle) => void
  onSearchQueryChange: (query: string) => void
  onOpenCreate: (raw: string) => void
}) {
  const byLot = useScrapingStore((s) => s.byLot)
  const setCurrentLot = useScrapingStore((s) => s.setCurrentLot)
  const setCurrentSourceUrl = useScrapingStore((s) => s.setCurrentSourceUrl)
  const importLot = useScrapingStore((s) => s.importLot)
  const cancelRetry = useScrapingStore((s) => s.cancelRetry)
  // Restaura el lote en curso/resuelto al reabrir el modal (no relanza nada).
  const [activeLot, setActiveLot] = useState<string | null>(
    () => useScrapingStore.getState().currentLot,
  )
  // Texto original pegado (URL), asociado a activeLot — lo que se persiste
  // como source_url, no una URL reconstruida del lote.
  const [activeSourceUrl, setActiveSourceUrl] = useState<string | undefined>(
    () => useScrapingStore.getState().currentSourceUrl ?? undefined,
  )
  const [importInput, setImportInput] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [existing, setExisting] = useState<ExistingVehicle | null>(null)
  const [notFound, setNotFound] = useState(false)
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (debounce.current) {
        clearTimeout(debounce.current)
      }
    }
  }, [])

  const mode = looksLikeImportInput(importInput) ? 'import' : 'search'
  const cacheKey = activeLot
    ? lotCacheKey({ lot: activeLot, original: activeSourceUrl })
    : null
  const lotState = cacheKey ? byLot[cacheKey] : undefined
  const scraping = lotState?.status === 'loading'
  const waiting = lotState?.status === 'waiting'
  const importing = scraping || waiting || checking
  const importedData = lotState?.status === 'done' ? lotState.data : null

  // Cancela el reintento pendiente (si lo hay) cuando el usuario deja de
  // mirar este lote — cierra el modal (unmount) o pega otro lote/URL
  // (cacheKey cambia antes de apuntar al nuevo). Un reintento agendado no
  // debe seguir disparando en background para una clave que nadie mira.
  useEffect(() => {
    return () => {
      if (cacheKey) {
        cancelRetry(cacheKey)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey])

  // Countdown en vivo del próximo reintento automático. `retryAt` es un
  // timestamp fijo en el store; este interval solo fuerza el re-render.
  const [nowTick, setNowTick] = useState(() => Date.now())
  useEffect(() => {
    if (!waiting) {
      return
    }
    const id = setInterval(() => setNowTick(Date.now()), 500)
    return () => clearInterval(id)
    // Reinicia el interval en cada nueva espera (retryAt cambia por reintento),
    // así el primer tick del countdown llega rápido en vez de tardar hasta
    // 500ms del interval anterior.
  }, [waiting, lotState?.retryAt])
  const retrySecondsLeft = secondsUntil(lotState?.retryAt, nowTick)

  // Tras vincular un vehículo (creado o ya existente), deja el campo de
  // importación listo para el siguiente en vez de mostrar el estado previo.
  const prevLinkedVehicleId = useRef(linkedVehicleId)
  useEffect(() => {
    if (linkedVehicleId && linkedVehicleId !== prevLinkedVehicleId.current) {
      clearImport()
    }
    prevLinkedVehicleId.current = linkedVehicleId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedVehicleId])

  // Comprobación PRIMERO en la BD: si el lote ya existe, no scrapear. El
  // lote sigue siendo el chequeo primario (Copart funciona igual que
  // siempre) — solo si no encuentra nada Y hay una URL pegada, un segundo
  // chequeo por source_url (capa 1 de duplicados): arregla IAAI, cuya URL
  // trae un itemID que no es el lot_number que apibara devuelve, así que el
  // chequeo por lote nunca matchea ahí.
  async function checkExisting(lot: string, original?: string) {
    setActiveLot(lot)
    setActiveSourceUrl(original)
    setCurrentLot(lot)
    setCurrentSourceUrl(original ?? null)
    setChecking(true)
    const platform = original ? detectPlatformFromUrl(original) : null
    let { vehicle } = await lookupVehicleByLot(lot, platform ?? undefined)
    if (!vehicle && original) {
      ;({ vehicle } = await lookupVehicleBySourceUrl(original))
    }
    setChecking(false)
    if (vehicle?.id) {
      setExisting({ ...vehicle, id: vehicle.id })
      setNotFound(false)
      // También lo refleja como búsqueda: aparece en la lista si está "en subasta".
      onSearchQueryChange(lot)
    } else {
      setExisting(null)
      setNotFound(true)
    }
  }

  function handleInputChange(value: string) {
    setImportInput(value)
    setImportError(null)
    setExisting(null)
    setNotFound(false)
    if (debounce.current) {
      clearTimeout(debounce.current)
    }

    if (!looksLikeImportInput(value)) {
      onSearchQueryChange('')
      debounce.current = setTimeout(
        () => onSearchQueryChange(value),
        INPUT_DEBOUNCE_MS,
      )
      return
    }

    onSearchQueryChange('')
    debounce.current = setTimeout(() => {
      const parsed = normalizeCopartInput(value)
      if ('error' in parsed) {
        setImportError(parsed.error)
        return
      }
      checkExisting(parsed.lot, parsed.original)
    }, INPUT_DEBOUNCE_MS)
  }

  async function handleScrape(force = false) {
    const parsed = normalizeCopartInput(importInput)
    if ('error' in parsed) {
      setImportError(parsed.error)
      return
    }
    setImportError(null)
    setNotFound(false)
    const targetLot = parsed.lot
    setActiveLot(targetLot)
    setActiveSourceUrl(parsed.original)
    setCurrentLot(targetLot)
    setCurrentSourceUrl(parsed.original ?? null)
    await importLot({ lot: targetLot, original: parsed.original }, { force })
  }

  function clearImport() {
    setActiveLot(null)
    setActiveSourceUrl(undefined)
    setCurrentLot(null)
    setCurrentSourceUrl(null)
    setImportInput('')
    setImportError(null)
    setExisting(null)
    setNotFound(false)
    onSearchQueryChange('')
  }

  function confirmImported() {
    if (!activeLot || !importedData) {
      return
    }
    onImported({
      lot: importedData.lot ?? activeLot,
      data: importedData,
      sourceUrl: activeSourceUrl,
      vehicleId: existing?.id,
    })
  }

  function selectDuplicateInstead() {
    if (!lotState?.possibleDuplicate) {
      return
    }
    onSelectExisting(lotState.possibleDuplicate)
    clearImport()
  }

  return (
    <>
      <div className="flex gap-2">
        <div className="relative flex-1">
          {mode === 'import' ? (
            <Download
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
            />
          ) : (
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
            />
          )}
          <input
            type="text"
            value={importInput}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || mode !== 'import') {
                return
              }
              e.preventDefault()
              if (debounce.current) {
                clearTimeout(debounce.current)
              }
              const parsed = normalizeCopartInput(importInput)
              if ('error' in parsed) {
                setImportError(parsed.error)
                return
              }
              if (notFound) {
                handleScrape(false)
              } else if (!existing) {
                checkExisting(parsed.lot, parsed.original)
              }
            }}
            placeholder="Link/lote de Copart o nombre del vehículo…"
            className="input h-9 w-full pl-8 text-sm"
          />
          {checking && (
            <Loader2
              size={14}
              className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-(--color-ink-faint)"
            />
          )}
        </div>
        <button
          type="button"
          onClick={() => onOpenCreate(importInput)}
          title="Crear vehículo manualmente"
          aria-label="Crear vehículo manualmente"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-(--color-line) bg-(--color-surface) text-(--color-ink-soft) transition-colors hover:border-(--color-copper) hover:text-(--color-copper)"
        >
          <Plus size={16} />
        </button>
      </div>

      {importError && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-(--color-rust)">
          <AlertTriangle size={13} /> {importError}
        </p>
      )}

      {/* Lote ya existente en la BD */}
      {existing && (
        <div className="flex items-center gap-3 mt-3 rounded-md border border-amber-300/70 bg-amber-50 p-2.5 dark:border-amber-700/50 dark:bg-amber-900/20">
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
          {existing.id === linkedVehicleId ? (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-(--color-copper)/15 px-2.5 py-1 text-xs font-medium text-(--color-copper)">
              Ya seleccionado
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onSelectExisting(existing)}
              className="btn btn-copper btn-sm shrink-0"
            >
              Seleccionar
            </button>
          )}
          <button
            type="button"
            onClick={() => handleScrape(true)}
            disabled={scraping}
            className="btn btn-ghost btn-sm shrink-0 gap-1"
            title="Scrapear de nuevo aunque ya exista"
          >
            <RotateCcw size={13} /> Actualizar
          </button>
        </div>
      )}

      {/* Lote no encontrado: ofrecer las dos acciones */}
      {notFound && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-(--color-line) bg-(--color-surface) p-2.5 text-xs">
          <span className="min-w-0 flex-1 text-(--color-ink-soft)">
            No está en la base todavía.
          </span>
          <button
            type="button"
            onClick={() => handleScrape(false)}
            disabled={importing}
            className="btn btn-copper btn-sm shrink-0 gap-1.5"
          >
            {importing ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
            Importar datos
          </button>
          <button
            type="button"
            onClick={() => onOpenCreate(importInput)}
            className="btn btn-secondary btn-sm shrink-0 gap-1.5"
          >
            <Plus size={14} />
            Crear manualmente
          </button>
        </div>
      )}

      {/* Scraping en curso: feedback visual mientras trae los datos de la subasta */}
      {scraping && (
        <div className="mt-3 flex items-center gap-2 rounded-md border border-(--color-line) bg-(--color-surface) p-2.5 text-xs text-(--color-ink-soft)">
          <Loader2
            size={14}
            className="shrink-0 animate-spin text-(--color-copper)"
          />
          Trayendo datos de la subasta…
          {lotState?.attempt != null && ` (intento ${lotState.attempt} de 5)`}
        </div>
      )}

      {/* Reintento automático agendado: el proveedor falló pero puede mejorar solo */}
      {waiting && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-(--color-line) bg-(--color-surface) p-2.5 text-xs text-(--color-ink-soft)">
          <Loader2
            size={14}
            className="shrink-0 animate-spin text-(--color-copper)"
          />
          <span className="min-w-0 flex-1">
            No se pudo traer los datos (intento {lotState?.attempt} de 5).
            Reintentando en {retrySecondsLeft}s…
          </span>
          <button
            type="button"
            onClick={() => cacheKey && cancelRetry(cacheKey)}
            className="btn btn-ghost btn-sm shrink-0 gap-1"
          >
            <X size={13} /> Cancelar
          </button>
        </div>
      )}

      {/* Se agotaron los reintentos automáticos: ofrecer el alta manual */}
      {lotState?.status === 'error' && lotState.retriesExhausted && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-(--color-line) bg-(--color-surface) p-2.5 text-xs">
          <span className="min-w-0 flex-1 text-(--color-ink-soft)">
            <AlertTriangle
              size={13}
              className="mr-1 inline shrink-0 text-(--color-rust)"
            />
            La extracción automática no funcionó. Cargá el vehículo a mano.
          </span>
          <button
            type="button"
            onClick={() => onOpenCreate(importInput)}
            className="btn btn-secondary btn-sm shrink-0 gap-1.5"
          >
            <Plus size={14} />
            Crear manualmente
          </button>
        </div>
      )}

      {/* Error de scraping (no reintentable, o reintentos agotados) */}
      {lotState?.status === 'error' &&
        !lotState.retriesExhausted &&
        lotState.errorMessage && (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-(--color-rust)">
            <AlertTriangle size={13} /> {lotState.errorMessage}
          </p>
        )}

      {/* Posible duplicado (capa 2, por VIN): avisa, no bloquea */}
      {importedData && lotState?.possibleDuplicate && (
        <div className="mt-3 flex items-center gap-3 rounded-md border border-amber-300/70 bg-amber-50 p-2.5 dark:border-amber-700/50 dark:bg-amber-900/20">
          {lotState.possibleDuplicate.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={lotState.possibleDuplicate.image_url}
              alt=""
              className="h-11 w-14 shrink-0 rounded object-cover"
            />
          ) : (
            <div className="flex h-11 w-14 shrink-0 items-center justify-center rounded bg-(--color-surface-3) text-(--color-ink-faint)">
              <Car size={16} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              Posible duplicado: {lotState.possibleDuplicate.name}
            </p>
            <p className="text-xs text-(--color-ink-soft)">
              Mismo VIN que el lote {lotState.possibleDuplicate.lot} — puede ser
              un relistado. Revisá antes de guardar.
            </p>
          </div>
          <button
            type="button"
            onClick={selectDuplicateInstead}
            className="btn btn-ghost btn-sm shrink-0"
          >
            Seleccionar en su lugar
          </button>
        </div>
      )}

      {/* Importado con éxito */}
      {importedData && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-green-300/70 bg-green-50 p-2.5 text-xs text-green-700 dark:border-green-700/50 dark:bg-green-900/20 dark:text-green-400">
          <Check size={14} className="shrink-0" />
          <span className="min-w-0 flex-1">
            Datos importados
            {lotState?.source === 'iaai'
              ? ' de IAAI'
              : lotState?.source === 'copart'
                ? ' de Copart'
                : ''}
            . Revísalos.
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
    </>
  )
}
