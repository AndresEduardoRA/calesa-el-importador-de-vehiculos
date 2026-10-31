import type { LotScrape } from '@/features/cotizaciones/stores/scraping-store'
import type { CopartInputErrorCode } from '@/features/cotizaciones/usa/utils/copart-input'
import { isAuctionOver } from '@/features/vehiculos/lib/auction-state'
import { UPDATE_BLOCK_NOTES } from '@/features/vehiculos/lib/update-failure'
import type { TrashedListing } from '@/features/vehiculos/lib/trash'
import type { VehicleUpdateBlock } from '@/features/vehiculos/types'

/**
 * Espejo de `MAX_ATTEMPTS` de `scraping-store.ts`, que es privado del módulo.
 * Mismo criterio que `scraping-store.test.ts` con `RETRY_DELAY_MS`: se copia
 * el número en vez de exportarlo, y si cambia allá cambia acá.
 */
const MAX_ATTEMPTS = 5

export type QuickFindAction =
  /** Importar por primera vez (respeta el cooldown del store). */
  | 'scrape'
  /** Volver a traer datos: SIEMPRE forzado, o el cooldown de 5s lo traga. */
  | 'rescrape'
  | 'select-existing'
  | 'select-duplicate'
  | 'create-manual'
  | 'cancel-retry'
  | 'confirm-import'
  /** Abrir el vehículo ya vinculado en el modal de edición a mano (sin scrape). */
  | 'edit-manual'
  /** Repetir la comprobación en la base (no gasta apibara). */
  | 'recheck'
  /** Abrir el modal de «Sacar de la papelera y reintentar» (P4). */
  | 'restore-trashed'
  | 'clear'

export type QuickFindTone =
  'progress' | 'neutral' | 'warn' | 'error' | 'success'

export type QuickFindKind =
  | 'none'
  | 'scraping'
  | 'retry-waiting'
  | 'scrape-crashed'
  | 'input-blocked'
  | 'checking'
  | 'lookup-failed'
  | 'scrape-error'
  | 'imported-incomplete'
  | 'imported-duplicate'
  | 'imported-partial'
  | 'imported-ok'
  | 'imported-blocked'
  | 'existing-linked'
  | 'existing-stale'
  | 'existing-ok'
  | 'not-found'
  | 'lot-ambiguous'
  | 'trashed-restorable'
  | 'trashed-locked'

export interface QuickFindButton {
  action: QuickFindAction
  label: string
}

export interface QuickFindSituation {
  kind: QuickFindKind
  tone: QuickFindTone
  /** La frase que dice qué pasó. Vacía solo en `kind: 'none'`. */
  title: string
  /** Segunda línea: el porqué o la salida. */
  detail?: string | undefined
  /** Aviso secundario que no merece robarle el lugar a la situación. */
  note?: string | undefined
  /** Miniatura del vehículo del que habla la situación. */
  thumb?: { name: string; imageUrl: string | null } | undefined
  /** Píldora de estado (reemplaza a una acción redundante). */
  badge?: string | undefined
  primary?: QuickFindButton | undefined
  secondary?: QuickFindButton | undefined
}

export interface QuickFindExisting {
  id: string
  lot: string
  name: string
  image_url: string | null
  auction_end_at?: string | null | undefined
  /**
   * La base no le va a dejar a esta persona actualizarlo (lo cargó otro asesor,
   * o su cuenta está bloqueada). El panel no ofrece «Actualizar» y dice por qué.
   */
  updateBlock?: VehicleUpdateBlock | undefined
  /** Sin plataforma registrada: el índice único (plataforma, lote) no la protege. */
  platformUnknown?: boolean | undefined
  /**
   * Cuántas filas vivas MÁS son del mismo listado: la lookup eligió una y lo
   * dice, porque callarlo es lo que deja crecer los duplicados.
   */
  extraMatches?: number | undefined
}

export interface QuickFindInput {
  /** Lo tecleado ya no corresponde al lote activo (se está escribiendo otro). */
  inputDirty: boolean
  /** Por qué lo tecleado no se puede importar. Estado, no derivado por render. */
  inputBlock: CopartInputErrorCode | null
  /** Comprobación en la base en curso (nunca apibara). */
  checking: boolean
  /** La comprobación en la base falló: no se sabe si existe o no. */
  lookupFailed: boolean
  /** Lote suelto con una fila de Copart y otra de IAAI: sin la URL no se elige. */
  lotAmbiguous: boolean
  /** `importLot` rechazó (server action caída): la entrada quedó en 'loading'. */
  scrapeCrashed: boolean
  existing: QuickFindExisting | null
  /**
   * No hay un vivo, pero lo pegado es un vehículo en la papelera (P4). Sin esto el panel
   * decía «No está en la base todavía» y el alta lo duplicaba.
   */
  trashed?: TrashedListing | null | undefined
  linkedVehicleId?: string | undefined
  notFound: boolean
  /** Hay URL pegada (si no, el lote es ambiguo entre Copart e IAAI). */
  hasSourceUrl: boolean
  lotState?: LotScrape | undefined
  retrySecondsLeft: number
  /** El asesor pidió explícitamente ESTE scrape (clave activa). */
  forcedByUser: boolean
}

const NONE: QuickFindSituation = { kind: 'none', tone: 'neutral', title: '' }

/** «Hay 1 más…» / «Hay 3 más…»: el aviso de que la base tiene el mismo listado repetido. */
function repeatedListingNote(extraMatches: number | undefined): string | null {
  if (!extraMatches || extraMatches < 1) {
    return null
  }
  return `Hay ${extraMatches} más guardado${extraMatches === 1 ? '' : 's'} con este mismo listado y se eligió uno. Conviene revisar los duplicados.`
}

/**
 * Normaliza una situación antes de devolverla. Hace estructuralmente
 * imposibles dos de los males que motivaron el rediseño:
 *
 * - dos botones que parecen lo mismo (misma acción o misma etiqueta),
 * - una secundaria suelta sin primaria (salvo cuando la píldora de estado
 *   ocupa el lugar de la principal).
 */
function situation(s: QuickFindSituation): QuickFindSituation {
  const dup =
    s.primary != null &&
    s.secondary != null &&
    (s.primary.action === s.secondary.action ||
      s.primary.label === s.secondary.label)
  const secondary = dup ? undefined : s.secondary
  if (s.primary == null && secondary != null) {
    return { ...s, primary: secondary, secondary: undefined }
  }
  return { ...s, secondary }
}

/** Etiqueta del proveedor que resolvió apibara, si lo dijo. */
function sourceSuffix(source: LotScrape['source']): string {
  if (source === 'iaai') {
    return ' de IAAI'
  }
  if (source === 'copart') {
    return ' de Copart'
  }
  return ''
}

/**
 * La salida "hacia adelante" cuando el camino automático no sirve.
 *
 * Con un vehículo ya en la base NUNCA es "crear manualmente": el alta chocaría
 * contra `idx_vehicles_platform_lot_active` y el asesor terminaría leyendo un
 * error de Postgres. Ahí la salida real es usar el que ya está (o, si ya está
 * vinculado, editarlo a mano).
 */
function escapeButton(input: QuickFindInput): QuickFindButton {
  const { existing } = input
  if (existing) {
    if (existing.id !== input.linkedVehicleId) {
      return { action: 'select-existing', label: 'Usar el que ya está' }
    }
    // Ya vinculado y el scrape no sirvió: volver a pedirlo («Actualizar
    // datos», el mismo `rescrape` que acaba de fallar) era un lazo sin salida.
    // La salida es editar a mano; si la base no le deja actualizarlo, no hay
    // nada que ofrecer salvo limpiar.
    return existing.updateBlock
      ? { action: 'clear', label: 'Limpiar' }
      : { action: 'edit-manual', label: 'Editar a mano' }
  }
  return { action: 'create-manual', label: 'Crear manualmente' }
}

function thumbOf(v: {
  name: string
  image_url: string | null
}): QuickFindSituation['thumb'] {
  return { name: v.name, imageUrl: v.image_url }
}

const BLOCK_COPY: Record<
  CopartInputErrorCode,
  { title: string; detail: string }
> = {
  empty: {
    title: 'Pegá un enlace de Copart/IAAI o un número de lote.',
    detail: 'Sin eso no hay nada que importar.',
  },
  unsupported_host: {
    title: 'Ese enlace no es de Copart ni de IAAI.',
    detail:
      'Solo se pueden importar lotes de esas dos subastas. Para cualquier otra, cargá el vehículo a mano.',
  },
  no_lot_in_url: {
    title: 'Ese enlace no apunta a un lote.',
    detail:
      'Parece una búsqueda o un listado. Abrí el lote en la subasta y pegá esa URL, o cargalo a mano.',
  },
  not_a_lot: {
    title: 'Eso no es un lote ni un enlace de subasta.',
    detail: 'Un número de lote son 6 a 9 dígitos.',
  },
}

/**
 * Resuelve TODO el estado del importador (entrada del asesor + caché del
 * `scraping-store` + resultado del chequeo en la base) en **una sola**
 * situación: una frase de qué pasó y como mucho dos acciones.
 *
 * Es pura a propósito: sin React, sin I/O y con las acciones como IDs en vez
 * de handlers, para poder testear cada caso de la política (y las invariantes
 * entre casos) sin renderizar nada — el repo no tiene jsdom.
 *
 * El orden de abajo ES la política. Lo único que se salta la fila es el
 * trabajo en vuelo: `loading`/`waiting` van por encima de "estás tecleando
 * otra cosa" porque si no, empezar a escribir otro lote esconde el botón
 * "Cancelar" mientras la cadena de reintentos sigue gastando llamadas pagas.
 */
export function resolveQuickFindSituation(
  input: QuickFindInput,
  now: number,
): QuickFindSituation {
  const { lotState, existing } = input
  const dirtyNote = input.inputDirty
    ? 'Estás escribiendo otro lote; esto es lo anterior.'
    : undefined

  // 1. Scrape en vuelo.
  if (lotState?.status === 'loading') {
    return situation({
      kind: 'scraping',
      tone: 'progress',
      title: existing
        ? 'Actualizando los datos del lote…'
        : 'Trayendo los datos de la subasta…',
      detail:
        lotState.attempt != null
          ? `Intento ${lotState.attempt} de ${MAX_ATTEMPTS}.`
          : undefined,
      note: dirtyNote,
    })
  }

  // 2. Reintento agendado.
  if (lotState?.status === 'waiting') {
    const alreadyLinked =
      existing != null && existing.id === input.linkedVehicleId
    return situation({
      kind: 'retry-waiting',
      tone: 'warn',
      title: `La subasta no respondió (intento ${lotState.attempt ?? 1} de ${MAX_ATTEMPTS}).`,
      detail: `Vuelve a intentar en ${input.retrySecondsLeft}s.`,
      note: dirtyNote,
      primary: alreadyLinked ? undefined : escapeButton(input),
      secondary: { action: 'cancel-retry', label: 'Cancelar' },
    })
  }

  // 3. La llamada se cayó del todo: sin esto la entrada queda en 'loading'
  //    para siempre y el panel en un spinner eterno.
  if (input.scrapeCrashed) {
    return situation({
      kind: 'scrape-crashed',
      tone: 'error',
      title: 'Se cortó la conexión con el servicio de importación.',
      detail: 'No llegó a completarse la búsqueda del lote.',
      primary: { action: 'rescrape', label: 'Reintentar' },
      secondary: escapeButton(input),
    })
  }

  // 4. Se está tecleando otra cosa: la situación anterior no se muestra a
  //    medias (el resultado sigue en la caché del store, intacto).
  if (input.inputDirty) {
    return NONE
  }

  // 5. Bloqueos de entrada: se dicen ANTES de gastar una llamada a apibara.
  if (input.inputBlock) {
    if (input.inputBlock === 'empty') {
      return NONE
    }
    const copy = BLOCK_COPY[input.inputBlock]
    return situation({
      kind: 'input-blocked',
      tone: 'error',
      title: copy.title,
      detail: copy.detail,
      primary: escapeButton(input),
      secondary: { action: 'clear', label: 'Limpiar' },
    })
  }

  // 6. Chequeo en la base (obligatorio antes de scrapear).
  if (input.checking) {
    return situation({
      kind: 'checking',
      tone: 'progress',
      title: 'Buscando el lote en la base…',
    })
  }

  // 6b. Lote suelto que existe en Copart y en IAAI: no es un fallo de la base,
  //     es que sin la URL no hay forma de saber de cuál se habla. Crear a mano
  //     sólo duplicaría uno de los dos, así que la única salida es la URL.
  if (input.lotAmbiguous) {
    return situation({
      kind: 'lot-ambiguous',
      tone: 'warn',
      title: 'Ese lote existe en Copart y en IAAI.',
      detail: 'Pegá el enlace del lote para elegir cuál.',
      primary: { action: 'clear', label: 'Limpiar' },
    })
  }

  // 7. El chequeo falló: no se puede afirmar que no existe.
  if (input.lookupFailed) {
    return situation({
      kind: 'lookup-failed',
      tone: 'warn',
      title: 'No se pudo comprobar si el lote ya está en la base.',
      detail:
        'Importarlo ahora podría duplicar un vehículo que ya existe. Probá la comprobación de nuevo.',
      primary: { action: 'recheck', label: 'Comprobar de nuevo' },
      secondary: { action: 'create-manual', label: 'Crear manualmente' },
    })
  }

  // El resultado del scrape solo manda si el asesor pidió ESTE scrape, o si no
  // hay un vehículo existente que contar. Es lo que hace que pegar un lote ya
  // importado y confirmado muestre "Ya seleccionado" y no el `done` cacheado.
  // Lo mismo con uno en la papelera: un `done` cacheado de otra vuelta ofrecería
  // «Revisar y confirmar», que crearía el duplicado.
  const scrapeWins =
    input.forcedByUser || (existing == null && input.trashed == null)

  // 8. Errores del scrape: una frase por `errorKind`, sin refritos genéricos.
  if (scrapeWins && lotState?.status === 'error') {
    return resolveErrorSituation(input, lotState)
  }

  // 9. Datos traídos.
  if (scrapeWins && lotState?.status === 'done' && lotState.data) {
    return resolveImportedSituation(input, lotState)
  }

  // 10. El lote ya está en la base.
  if (existing) {
    return resolveExistingSituation(input, existing, now)
  }

  // 10b. No está vivo, pero está en la papelera: importarlo lo duplicaría y el de la
  //      papelera ya no se podría restaurar (papelera-vehiculos.md §8.1). Ni «Importar
  //      datos» ni «Crear manualmente»: o se restaura, o se pide a quien puede.
  if (input.trashed) {
    return resolveTrashedSituation(input.trashed)
  }

  // 11. No está en la base.
  if (input.notFound) {
    return situation({
      kind: 'not-found',
      tone: 'neutral',
      title: 'No está en la base todavía.',
      detail: input.hasSourceUrl
        ? undefined
        : 'Es un lote suelto: no hay forma de saber si es de Copart o de IAAI. Pegá el enlace del lote para no traer el vehículo equivocado.',
      primary: { action: 'scrape', label: 'Importar datos' },
      secondary: { action: 'create-manual', label: 'Crear manualmente' },
    })
  }

  return NONE
}

function resolveErrorSituation(
  input: QuickFindInput,
  lotState: LotScrape,
): QuickFindSituation {
  const escape = escapeButton(input)
  const clear: QuickFindButton = { action: 'clear', label: 'Limpiar' }
  const retry: QuickFindButton = { action: 'rescrape', label: 'Reintentar' }
  const base = { kind: 'scrape-error', tone: 'error' } as const

  switch (lotState.errorKind) {
    case 'not_found':
      return situation({
        ...base,
        title: 'Esa subasta no tiene ese lote.',
        detail:
          'El lote no existe o ya no está publicado. Revisá el número, o cargalo a mano.',
        primary: escape,
        secondary: clear,
      })

    case 'bad_request':
      return situation({
        ...base,
        title: 'El enlace no es de un lote que se pueda leer.',
        detail: 'La subasta no reconoció esa URL ni ese número de lote.',
        primary: escape,
        secondary: clear,
      })

    case 'provider_error':
      return lotState.retriesExhausted
        ? situation({
            ...base,
            title: `El proveedor no respondió en ${MAX_ATTEMPTS} intentos.`,
            detail: 'No es el lote: es el servicio. Cargalo a mano por ahora.',
            primary: escape,
            secondary: retry,
          })
        : situation({
            ...base,
            tone: 'warn',
            // Cubre tanto el "Cancelar" explícito como cerrar el drawer en
            // mitad de la espera: el store no los distingue, y no hace falta.
            title: 'Búsqueda automática detenida.',
            detail: `Quedó en el intento ${lotState.attempt ?? 1} de ${MAX_ATTEMPTS}.`,
            primary: retry,
            secondary: escape,
          })

    case 'unauthorized':
      return situation({
        ...base,
        title: 'El servicio de importación no está disponible.',
        detail:
          'La clave de apibara.tech no es válida o falta. Avisale al admin; reintentar no lo arregla.',
        primary: escape,
        secondary: clear,
      })

    case 'quota_exceeded':
      return situation({
        ...base,
        title: 'Se agotó la cuota mensual del servicio de importación.',
        detail:
          'No se van a poder importar más lotes hasta que se renueve. Avisale al admin y cargá este a mano.',
        primary: escape,
        secondary: clear,
      })

    case 'validation':
      // No es un fallo técnico: es una regla de negocio (título rechazado o
      // año fuera de rango). Se avisa y se deja seguir el flujo normal.
      return situation({
        ...base,
        tone: 'warn',
        title: lotState.errorMessage ?? 'Ese vehículo no cumple las reglas.',
        detail: 'Podés cargarlo a mano igual si corresponde.',
        primary: escape,
        secondary: clear,
      })

    default:
      return situation({
        ...base,
        title: lotState.errorMessage ?? 'No se pudo importar el vehículo.',
        primary: retry,
        secondary: escape,
      })
  }
}

function resolveImportedSituation(
  input: QuickFindInput,
  lotState: LotScrape,
): QuickFindSituation {
  const { existing } = input
  const data = lotState.data!
  const from = sourceSuffix(lotState.source)

  // La base no le va a dejar actualizar este vehículo: «Revisar y actualizar»
  // terminaría en un rechazo. Lo único que se puede hacer es usarlo tal cual.
  if (existing?.updateBlock) {
    return situation({
      kind: 'imported-blocked',
      tone: 'warn',
      title: `Datos importados${from}, pero no podés actualizar este vehículo.`,
      detail: `${UPDATE_BLOCK_NOTES[existing.updateBlock]} Podés usarlo tal cual.`,
      note: repeatedListingNote(existing.extraMatches) ?? undefined,
      thumb: thumbOf(existing),
      primary: { action: 'select-existing', label: 'Usar el que ya está' },
      secondary: { action: 'clear', label: 'Limpiar' },
    })
  }

  const updating = existing != null
  const confirm: QuickFindButton = {
    action: 'confirm-import',
    label: updating ? 'Revisar y actualizar' : 'Revisar y confirmar',
  }
  const clear: QuickFindButton = { action: 'clear', label: 'Limpiar' }

  const dup = lotState.possibleDuplicate
  // El "duplicado" que es el propio vehículo que se está actualizando no es un
  // duplicado: apibara devuelve el VIN y la capa 2 encuentra su propia fila.
  const dupIsSelf =
    dup != null && (dup.id === existing?.id || dup.id === input.linkedVehicleId)
  const realDup = dup != null && !dupIsSelf ? dup : null
  const noPhotos = lotState.partial || lotState.imagesError
  // A diferencia de `noPhotos`, esto NUNCA se empuja al array `notes`
  // compartido: el aviso de año no debe taparse ni apilarse sobre el
  // duplicado ni sobre "datos incompletos" — solo interviene más abajo, en
  // el tier que hoy es solo de `noPhotos`.
  const yearOld = lotState.yearWarning ?? false

  const notes: string[] = []
  if (noPhotos) {
    notes.push(
      updating
        ? 'Vino sin fotos: se conservan las del vehículo.'
        : 'Vino sin fotos: hay que agregarlas a mano.',
    )
  }
  const repeatedNote = repeatedListingNote(existing?.extraMatches)
  if (repeatedNote) {
    notes.push(repeatedNote)
  }
  const checkFailedNote = lotState.duplicateCheckFailed
    ? 'No se pudo comprobar si el VIN ya está en la base.'
    : null
  if (checkFailedNote) {
    notes.push(checkFailedNote)
  }
  const vinMore =
    realDup?.extraMatches && realDup.extraMatches > 0
      ? ` (y ${realDup.extraMatches} más con ese VIN)`
      : ''
  const dupNote = realDup
    ? `Ojo: mismo VIN que el lote ${realDup.lot} (${realDup.name})${vinMore} — puede ser un relistado.`
    : null

  // Sin lote o sin nombre no se puede confirmar. El scrape NO se descarta: se
  // abre el formulario con esos campos marcados para completarlos.
  if (!data.lot || !data.name) {
    if (dupNote) {
      notes.push(dupNote)
    }
    return situation({
      kind: 'imported-incomplete',
      tone: 'error',
      title: `Los datos llegaron incompletos${from}.`,
      detail: `Falta ${!data.lot && !data.name ? 'el lote y el nombre' : !data.lot ? 'el lote' : 'el nombre'}. Completá lo que falte en el formulario para poder confirmar.`,
      note: notes.join(' ') || undefined,
      primary: { action: 'confirm-import', label: 'Completar datos' },
      secondary: clear,
    })
  }

  // El duplicado lleva una decisión (otro vehículo, con su id): va por encima
  // de "faltan fotos", que es informativo y cabe en una nota. Con un existente
  // a la vista se degrada a nota igual, para no ofrecer dos acciones de
  // selección de vehículos distintos en el mismo panel.
  if (realDup && !updating) {
    return situation({
      kind: 'imported-duplicate',
      tone: 'warn',
      title: `Datos importados${from}, pero puede ser un duplicado.`,
      detail: `Mismo VIN que el lote ${realDup.lot}${vinMore}, ya en la base. Revisalo antes de guardar.`,
      note: notes.join(' ') || undefined,
      thumb: thumbOf(realDup),
      primary: confirm,
      secondary: { action: 'select-duplicate', label: 'Usar el existente' },
    })
  }
  if (dupNote) {
    notes.push(dupNote)
  }

  if (noPhotos || yearOld) {
    const reasons: string[] = []
    if (noPhotos) {
      reasons.push(updating ? 'sin fotos nuevas' : 'sin fotos')
    }
    if (yearOld) {
      reasons.push(`es del ${data.year}, un año anterior al mínimo permitido`)
    }
    const detailParts: string[] = []
    if (noPhotos) {
      detailParts.push(
        updating
          ? 'Se va a actualizar el vehículo que ya está en la base; sus fotos guardadas se conservan.'
          : 'El resto de los datos llegaron bien. Las fotos hay que cargarlas a mano.',
      )
    }
    if (yearOld) {
      detailParts.push(
        'Se puede confirmar igual — revisá que el año sea correcto.',
      )
    }
    return situation({
      kind: 'imported-partial',
      tone: 'warn',
      title: `Datos importados${from}, pero ${reasons.join(' y ')}.`,
      detail: detailParts.join(' '),
      // «Sin fotos» ya está en el título y en el detalle: la nota lleva solo los avisos de duplicados.
      note:
        [repeatedNote, checkFailedNote, dupNote]
          .filter((n) => n != null)
          .join(' ') || undefined,
      primary: confirm,
      secondary: clear,
    })
  }

  return situation({
    kind: 'imported-ok',
    tone: 'success',
    title: `Datos importados${from}.`,
    detail: updating
      ? 'Se va a actualizar el vehículo que ya está en la base, no a crear otro.'
      : undefined,
    note: notes.join(' ') || undefined,
    primary: confirm,
    secondary: clear,
  })
}

function resolveExistingSituation(
  input: QuickFindInput,
  existing: QuickFindExisting,
  now: number,
): QuickFindSituation {
  const thumb = thumbOf(existing)
  const block = existing.updateBlock
  // Sin «Actualizar» cuando la base lo va a rechazar: se dice por qué en el
  // detalle en vez de dejar que la persona lo descubra al guardar.
  const update: QuickFindButton | undefined = block
    ? undefined
    : { action: 'rescrape', label: 'Actualizar' }
  const blockNote = block ? ` · ${UPDATE_BLOCK_NOTES[block]}` : ''
  const note =
    [
      existing.platformUnknown
        ? 'No tiene plataforma registrada; se completa al actualizar desde el enlace del lote.'
        : null,
      repeatedListingNote(existing.extraMatches),
    ]
      .filter((n) => n != null)
      .join(' ') || undefined

  if (existing.id === input.linkedVehicleId) {
    return situation({
      kind: 'existing-linked',
      tone: 'success',
      title: existing.name,
      detail: `Lote ${existing.lot}${blockNote}`,
      note,
      thumb,
      badge: 'Ya seleccionado',
      primary: update,
    })
  }

  // Solo el remate vencido, derivado de `auction_end_at`. NO se avisa de
  // "vendido": apibara no devuelve el desenlace de la subasta, y el único
  // campo de estado que sí manda (`auction.state`) responde otra pregunta —
  // `open`/`finished`, ciclo de vida, no desenlace —, así que `finished` no
  // distingue vendido de no vendido ni de cancelado, y "terminó" ya lo dice
  // esta misma fecha. Qué evidencia reabriría la rama: ver el bloque de
  // campos sin mapear en `vehiculos/lib/vehicle-auction/parse.ts`.
  if (isAuctionOver(existing.auction_end_at, now)) {
    return situation({
      kind: 'existing-stale',
      tone: 'warn',
      title: existing.name,
      detail: `Lote ${existing.lot} · su remate ya pasó — seleccionarlo casi siempre es un error.${blockNote}`,
      note,
      thumb,
      primary: update
        ? { action: 'rescrape', label: 'Actualizar datos' }
        : { action: 'select-existing', label: 'Seleccionar igual' },
      secondary: update
        ? { action: 'select-existing', label: 'Seleccionar igual' }
        : undefined,
    })
  }

  return situation({
    kind: 'existing-ok',
    tone: 'neutral',
    title: existing.name,
    detail: `Ya existe · Lote ${existing.lot}${blockNote}`,
    note,
    thumb,
    primary: { action: 'select-existing', label: 'Seleccionar' },
    secondary: update,
  })
}

function resolveTrashedSituation(trashed: TrashedListing): QuickFindSituation {
  const clear: QuickFindButton = { action: 'clear', label: 'Limpiar' }
  if (!trashed.canRestore) {
    // A quien no puede restaurarlo, sólo que existe: ni el nombre, ni la foto, ni quién
    // lo borró (la RPC tampoco se los manda).
    return situation({
      kind: 'trashed-locked',
      tone: 'warn',
      title: 'Este lote está en la papelera.',
      detail: 'Pedile a un admin que lo restaure.',
      primary: clear,
    })
  }
  const extra = trashed.extraMatches ?? 0
  return situation({
    kind: 'trashed-restorable',
    tone: 'warn',
    title: 'Este lote está en la papelera.',
    detail: `${trashed.name} · Lote ${trashed.lot}. Importarlo de nuevo crearía un duplicado y el de la papelera ya no se podría restaurar.`,
    note:
      extra > 0
        ? `Hay ${extra} más en la papelera con este lote o enlace; se eligió uno.`
        : undefined,
    thumb: { name: trashed.name, imageUrl: trashed.imageUrl },
    primary: {
      action: 'restore-trashed',
      label: 'Sacar de la papelera y reintentar',
    },
    secondary: clear,
  })
}
