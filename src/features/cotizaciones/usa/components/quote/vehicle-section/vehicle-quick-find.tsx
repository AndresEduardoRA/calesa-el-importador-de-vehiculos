'use client'

import { useEffect, useRef, useState } from 'react'
import { Download, Loader2, Plus, Search } from 'lucide-react'
import type { CopartScrapedData } from '@/features/vehiculos/actions/actions-copart'
import {
  lookupVehicleByLot,
  lookupVehicleBySourceUrl,
  type LookupVehicle,
} from '@/features/vehiculos/actions/vehicle-crud'
import { lookupTrashedListing } from '@/features/vehiculos/actions/trash-actions'
import type { TrashedListing } from '@/features/vehiculos/lib/trash'
import { auctionLotOf } from '@/features/vehiculos/lib/source-key'
import { detectPlatformFromUrl } from '@/features/vehiculos/lib/vehicle-auction/platform'
import type { AuctionPlatform } from '@/types/database'
import type { VehicleFormDefaults } from '@/features/vehiculos/components/vehicle-form/types'
import type { PhaseLock } from '@/lib/phase-lock'
import {
  lotCacheKey,
  secondsUntil,
  useScrapingStore,
} from '@/features/cotizaciones/stores/scraping-store'
import {
  normalizeCopartInput,
  type CopartInputErrorCode,
} from '@/features/cotizaciones/usa/utils/copart-input'
import { isAuctionUrl } from '@/features/cotizaciones/usa/utils/url'
import {
  resolveQuickFindSituation,
  type QuickFindAction,
  type QuickFindExisting,
} from '@/features/cotizaciones/usa/utils/quick-find-situation'
import { QuickFindStatusPanel } from './quick-find-status-panel'
import {
  TrashRestoreModal,
  type TrashRestoreTarget,
} from './trash-restore-modal'

const INPUT_DEBOUNCE_MS = 350

export type ExistingVehicle = QuickFindExisting

export interface ImportedPayload {
  lot: string
  data: CopartScrapedData
  sourceUrl?: string | undefined
  /** Id del vehículo ya existente que este scrape debe actualizar (en vez de
   * crear uno nuevo), resuelto por `checkExisting()`. */
  vehicleId?: string | undefined
  /**
   * La subasta que resolvió el scrape. Sin URL pegada (lote suelto) es la única
   * evidencia de la plataforma: sin ella el vehículo queda sin `platform` y el
   * índice único (plataforma, lote) no lo protege.
   */
  platform?: AuctionPlatform | undefined
  /**
   * Lo guardado en `vehicleId`, que `handleOpenImported` lee antes de abrir el modal: el
   * scrape se mezcla sobre eso en vez de pisarlo. Lo agrega ese hook, no el panel.
   */
  stored?: VehicleFormDefaults | undefined
  /** Lo que la fase actual de ese vehículo pide como bloqueante (aviso de cambio de VIN). */
  phaseLock?: PhaseLock | null | undefined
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
 * Copart/IAAI. El modo se decide por el formato de lo tecleado/pegado
 * (`looksLikeImportInput`):
 *
 * - Texto libre → busca en BD (con debounce, vía `onSearchQueryChange`, que
 *   filtra `VehiclePickerList` en el componente padre).
 * - Link/lote de subasta → comprueba PRIMERO en BD (por clave de origen y por
 *   lote, obligatorio antes de scrapear, la API es cara).
 *
 * Este componente es el **dueño del estado**: la decisión de qué mostrar vive
 * entera en `resolveQuickFindSituation` (pura y testeada) y el dibujo en
 * `QuickFindStatusPanel`. Acá quedan el estado, los handlers y el mapeo de
 * cada acción de la situación a su handler — por eso el panel muestra
 * siempre UNA situación y no la pila de bloques condicionales que había
 * antes.
 *
 * Conserva 1:1 las protecciones del importador: `useScrapingStore` (dedup en
 * vuelo, caché por lote, cooldown, resiliencia al cierre del modal) y el
 * chequeo en BD antes de gastar una llamada al proveedor.
 */
export function VehicleQuickFind({
  linkedVehicleId,
  onImported,
  onSelectExisting,
  onSearchQueryChange,
  onOpenCreate,
  onEditLinked,
}: {
  /** Id del vehículo ya vinculado a la cotización, si hay uno. */
  linkedVehicleId?: string | undefined
  onImported: (payload: ImportedPayload) => void
  onSelectExisting: (vehicle: ExistingVehicle) => void
  onSearchQueryChange: (query: string) => void
  onOpenCreate: (raw: string) => void
  /** Abre el vehículo vinculado en el modal de edición a mano (sin scrape). */
  onEditLinked: () => void
}) {
  const byLot = useScrapingStore((s) => s.byLot)
  const setCurrentLot = useScrapingStore((s) => s.setCurrentLot)
  const setCurrentSourceUrl = useScrapingStore((s) => s.setCurrentSourceUrl)
  const importLot = useScrapingStore((s) => s.importLot)
  const cancelRetry = useScrapingStore((s) => s.cancelRetry)

  // Texto con el que se reabre el modal: el store recuerda el lote/URL en
  // curso, y sin sembrarlo acá el campo queda vacío y las acciones que
  // re-parsean el input ("Reintentar", "Crear manualmente") arrancan rotas.
  const [seed] = useState(() => {
    const s = useScrapingStore.getState()
    return s.currentSourceUrl ?? s.currentLot ?? ''
  })
  const [activeLot, setActiveLot] = useState<string | null>(
    () => useScrapingStore.getState().currentLot,
  )
  // Texto original pegado (URL), asociado a activeLot — lo que se persiste
  // como source_url, no una URL reconstruida del lote.
  const [activeSourceUrl, setActiveSourceUrl] = useState<string | undefined>(
    () => useScrapingStore.getState().currentSourceUrl ?? undefined,
  )
  // Texto crudo que produjo `activeLot`: comparar contra él (y no re-parsear)
  // es lo que dice si el asesor está tecleando OTRA cosa.
  const [activeRaw, setActiveRaw] = useState<string | null>(seed || null)
  const [importInput, setImportInput] = useState(seed)
  const [inputBlock, setInputBlock] = useState<CopartInputErrorCode | null>(
    null,
  )
  const [checking, setChecking] = useState(false)
  const [existing, setExisting] = useState<ExistingVehicle | null>(null)
  // No está vivo pero sí en la papelera (P4): sin esto, «No está en la base» y el
  // alta lo duplicaba.
  const [trashed, setTrashed] = useState<TrashedListing | null>(null)
  const [restoreTarget, setRestoreTarget] = useState<TrashRestoreTarget | null>(
    null,
  )
  const [notFound, setNotFound] = useState(false)
  const [lookupFailed, setLookupFailed] = useState(false)
  const [lotAmbiguous, setLotAmbiguous] = useState(false)
  const [scrapeCrashed, setScrapeCrashed] = useState(false)
  // Clave que el asesor pidió scrapear explícitamente. Guardar la CLAVE y no
  // un booleano hace que se auto-invalide al cambiar de lote: un `done`
  // cacheado de otro lote nunca puede hacerse pasar por un scrape pedido.
  const [scrapeRequestedKey, setScrapeRequestedKey] = useState<string | null>(
    null,
  )
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Secuencia de comprobaciones en BD: dos búsquedas encabalgadas no pueden
  // pintar el vehículo de la primera bajo el lote de la segunda.
  const seq = useRef(0)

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

  // Al reabrir el modal con un lote en curso, `existing` se perdió con el
  // desmontaje. Sin re-comprobarlo, confirmar un `done` restaurado mandaría
  // `vehicleId: undefined` y crearía una fila nueva para un lote que YA está
  // en la base. Es una lectura de Supabase, nunca del proveedor.
  const remounted = useRef(false)
  useEffect(() => {
    if (remounted.current) {
      return
    }
    remounted.current = true
    if (activeLot) {
      checkExisting(activeLot, activeSourceUrl, seed)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Comprobación PRIMERO en la BD: si el listado ya existe, no scrapear.
  //
  // Con una URL, el listado se identifica por su clave de origen (plataforma + id
  // de la URL): `lookupVehicleBySourceUrl`, igualdad exacta sobre una columna
  // indexada. El número de la URL solo es un LOTE en Copart; en IAAI es el itemID
  // del listado, distinto del `lot_number` que se guarda en `vehicles.lot`
  // (`auctionLotOf`), y buscarlo como lote encuentra otro vehículo o ninguno. Por
  // lote se busca cuando el número ES un lote —lote suelto o Copart—: eso cubre
  // las filas viejas sin URL, que la clave no ve, y desambigua un lote suelto que
  // existe en las dos subastas (la URL es justamente lo que lo resuelve).
  async function checkExisting(lot: string, original?: string, raw?: string) {
    const mine = ++seq.current
    setActiveLot(lot)
    setActiveSourceUrl(original)
    setActiveRaw((raw ?? original ?? lot).trim())
    setCurrentLot(lot)
    setCurrentSourceUrl(original ?? null)
    setChecking(true)
    setLookupFailed(false)
    setLotAmbiguous(false)
    const platform = original ? detectPlatformFromUrl(original) : null
    const auctionLot = auctionLotOf({ lot, original })
    let vehicle: LookupVehicle | null = null
    let error: string | undefined
    let ambiguous: true | undefined
    let inTrash: TrashedListing | null = null
    if (original) {
      const byUrl = await lookupVehicleBySourceUrl(original)
      vehicle = byUrl.vehicle
      error = byUrl.error
    }
    if (!vehicle && auctionLot) {
      const byLot = await lookupVehicleByLot(auctionLot, platform ?? undefined)
      if (byLot.vehicle) {
        // Existe: el fallo de la otra comprobación ya no importa.
        vehicle = byLot.vehicle
        error = undefined
      } else {
        error = error ?? byLot.error
        ambiguous = byLot.ambiguous
      }
    }
    // Sin un vivo (ni dudas sobre si lo hay), ¿está en la papelera? Un error acá es
    // «no se pudo comprobar», no «no está»: tomarlo por ausencia es lo que duplica.
    if (!vehicle && !error && !ambiguous) {
      const res = await lookupTrashedListing(lot, original)
      if ('error' in res) {
        error = res.error
      } else {
        inTrash = res.trashed
      }
    }
    if (mine !== seq.current) {
      return
    }
    setChecking(false)
    setTrashed(null)
    if (ambiguous) {
      // No es un fallo de la base: hay dos candidatos y sin la URL no se sabe
      // cuál. Distinto de `lookupFailed`, que ofrecía «Comprobar de nuevo»
      // (que daba lo mismo) y «Crear manualmente» (que duplicaba uno de los dos).
      setExisting(null)
      setNotFound(false)
      setLotAmbiguous(true)
      return
    }
    if (error) {
      // No se sabe si existe: afirmar "no está en la base" acá es lo que
      // termina creando el duplicado.
      setExisting(null)
      setNotFound(false)
      setLookupFailed(true)
      return
    }
    if (vehicle?.id) {
      setExisting({ ...vehicle, id: vehicle.id })
      setNotFound(false)
      // También lo refleja como búsqueda: aparece en la lista si está "en subasta".
      // Con su lote, no con el número pegado (en IAAI es el itemID de la URL).
      onSearchQueryChange(vehicle.lot)
    } else {
      setExisting(null)
      setTrashed(inTrash)
      setNotFound(inTrash == null)
    }
  }

  /** Todo lo que invalida la situación actual al cambiar lo tecleado. */
  function resetResolvedState() {
    seq.current++
    setInputBlock(null)
    setExisting(null)
    setTrashed(null)
    setNotFound(false)
    setLookupFailed(false)
    setLotAmbiguous(false)
    setScrapeCrashed(false)
    setScrapeRequestedKey(null)
  }

  function handleInputChange(value: string) {
    setImportInput(value)
    resetResolvedState()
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
      // Un lote a medio teclear es un prefijo plausible, no un error: sin
      // esto el bloqueo más ruidoso del panel parpadea en cada tecla.
      if (/^\d{1,5}$/.test(value.trim())) {
        return
      }
      const parsed = normalizeCopartInput(value)
      if ('error' in parsed) {
        setInputBlock(parsed.code)
        return
      }
      checkExisting(parsed.lot, parsed.original, value)
    }, INPUT_DEBOUNCE_MS)
  }

  /** Texto con el que trabajar cuando el campo se restauró vacío. */
  function rawForActions(): string {
    return importInput.trim() || activeSourceUrl || activeLot || ''
  }

  async function handleScrape(force: boolean) {
    const parsed = normalizeCopartInput(rawForActions())
    if ('error' in parsed) {
      setInputBlock(parsed.code)
      return
    }
    setInputBlock(null)
    setNotFound(false)
    setScrapeCrashed(false)
    const targetLot = parsed.lot
    setActiveLot(targetLot)
    setActiveSourceUrl(parsed.original)
    setActiveRaw(rawForActions())
    setCurrentLot(targetLot)
    setCurrentSourceUrl(parsed.original ?? null)
    setScrapeRequestedKey(
      lotCacheKey({ lot: targetLot, original: parsed.original }),
    )
    // Sin este catch, una server action caída deja la entrada en 'loading'
    // para siempre y el panel en un spinner sin salida.
    await importLot(
      { lot: targetLot, original: parsed.original },
      { force },
    ).catch(() => setScrapeCrashed(true))
  }

  function clearImport() {
    setActiveLot(null)
    setActiveSourceUrl(undefined)
    setActiveRaw(null)
    setCurrentLot(null)
    setCurrentSourceUrl(null)
    setImportInput('')
    resetResolvedState()
    onSearchQueryChange('')
  }

  function confirmImported() {
    if (!activeLot || !importedData) {
      return
    }
    onImported({
      // Sin lote en lo importado, el número de la URL solo vale si es un lote
      // (no el itemID de IAAI); si no, queda vacío y el formulario lo pide.
      lot:
        importedData.lot ??
        auctionLotOf({ lot: activeLot, original: activeSourceUrl }) ??
        '',
      data: importedData,
      sourceUrl: activeSourceUrl,
      vehicleId: existing?.id,
      ...(lotState?.source ? { platform: lotState.source } : {}),
    })
  }

  /** El wizard solo quiere la ficha mínima: la columna de subasta que el
   * lookup trae para avisar de un remate vencido no viaja a su estado. */
  function selectVehicle(v: ExistingVehicle) {
    onSelectExisting({
      id: v.id,
      lot: v.lot,
      name: v.name,
      image_url: v.image_url,
    })
  }

  function openCreateManual() {
    // Salir al alta manual no debe dejar la cadena de reintentos gastando
    // llamadas detrás del modal (que es hermano del drawer, no lo reemplaza).
    if (waiting && cacheKey) {
      cancelRetry(cacheKey)
    }
    onOpenCreate(rawForActions())
  }

  const situation = resolveQuickFindSituation(
    {
      inputDirty: activeLot != null && importInput.trim() !== (activeRaw ?? ''),
      inputBlock,
      checking,
      lookupFailed,
      lotAmbiguous,
      scrapeCrashed,
      existing,
      trashed,
      linkedVehicleId,
      notFound,
      hasSourceUrl: activeSourceUrl != null,
      lotState,
      retrySecondsLeft,
      forcedByUser:
        scrapeRequestedKey != null && scrapeRequestedKey === cacheKey,
    },
    nowTick,
  )

  /** Vuelve a buscar lo pegado en la base (no gasta apibara). */
  function recheck() {
    const parsed = normalizeCopartInput(rawForActions())
    if ('error' in parsed) {
      setInputBlock(parsed.code)
      return
    }
    checkExisting(parsed.lot, parsed.original, rawForActions())
  }

  function runAction(action: QuickFindAction) {
    switch (action) {
      case 'scrape':
        handleScrape(false)
        return
      case 'rescrape':
        // Siempre forzado: un `importLot` normal se lo traga el cooldown de
        // 5s y el botón queda muerto sin decir nada.
        handleScrape(true)
        return
      case 'select-existing':
        if (existing) {
          selectVehicle(existing)
        }
        return
      case 'select-duplicate':
        if (lotState?.possibleDuplicate) {
          selectVehicle(lotState.possibleDuplicate)
          clearImport()
        }
        return
      case 'create-manual':
        openCreateManual()
        return
      case 'cancel-retry':
        if (cacheKey) {
          cancelRetry(cacheKey)
        }
        return
      case 'confirm-import':
        confirmImported()
        return
      case 'edit-manual':
        onEditLinked()
        return
      case 'recheck':
        recheck()
        return
      case 'restore-trashed':
        if (trashed?.canRestore) {
          setRestoreTarget({
            batchId: trashed.batchId,
            vehicleId: trashed.vehicleId,
          })
        }
        return
      case 'clear':
        clearImport()
        return
    }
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
                setInputBlock(parsed.code)
                return
              }
              // Enter ejecuta la acción principal de la situación a la vista,
              // menos las destructivas: un Enter de más no debe borrar el
              // estado ni cancelar una búsqueda en curso.
              const primary = situation.primary?.action
              if (
                primary &&
                primary !== 'clear' &&
                primary !== 'cancel-retry'
              ) {
                runAction(primary)
                return
              }
              checkExisting(parsed.lot, parsed.original, importInput)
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
          onClick={openCreateManual}
          title="Crear vehículo manualmente"
          aria-label="Crear vehículo manualmente"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-(--color-line) bg-(--color-surface) text-(--color-ink-soft) transition-colors hover:border-(--color-copper) hover:text-(--color-copper)"
        >
          <Plus size={16} />
        </button>
      </div>

      <QuickFindStatusPanel
        situation={situation}
        busy={checking || scraping}
        onAction={runAction}
      />

      {restoreTarget && (
        <TrashRestoreModal
          target={restoreTarget}
          onClose={() => setRestoreTarget(null)}
          onDone={() => {
            setRestoreTarget(null)
            // Restaurado (o ya no se puede): el lote se busca solo de nuevo y el panel
            // pasa a «Ya existe» con sus botones de siempre.
            recheck()
          }}
        />
      )}
    </>
  )
}
