import { describe, expect, it } from 'vitest'
import type { LotScrape } from '@/features/cotizaciones/stores/scraping-store'
import type { CopartScrapedData } from '@/features/vehiculos/lib/vehicle-auction/types'
import {
  resolveQuickFindSituation,
  type QuickFindExisting,
  type QuickFindInput,
  type QuickFindSituation,
} from './quick-find-situation'

const NOW = Date.parse('2026-09-01T12:00:00Z')

const DATA: CopartScrapedData = { lot: '12345678', name: 'Honda Civic 2025' }

const EXISTING: QuickFindExisting = {
  id: 'veh-1',
  lot: '12345678',
  name: 'Honda Civic 2025',
  image_url: null,
  auction_end_at: '2026-09-05T12:00:00Z',
}

function input(over: Partial<QuickFindInput> = {}): QuickFindInput {
  return {
    inputDirty: false,
    inputBlock: null,
    checking: false,
    lookupFailed: false,
    lotAmbiguous: false,
    scrapeCrashed: false,
    existing: null,
    notFound: false,
    hasSourceUrl: true,
    retrySecondsLeft: 0,
    forcedByUser: false,
    ...over,
  }
}

function loading(attempt = 1): LotScrape {
  return {
    status: 'loading',
    data: null,
    partial: false,
    imagesError: false,
    yearWarning: false,
    errorMessage: null,
    errorKind: null,
    attempt,
    cooldownUntil: 0,
  }
}

function waiting(attempt = 2): LotScrape {
  return {
    status: 'waiting',
    data: null,
    partial: false,
    imagesError: false,
    yearWarning: false,
    errorMessage: 'Error de conexión con el servicio de importación.',
    errorKind: 'provider_error',
    attempt,
    retryAt: NOW + 5000,
    cooldownUntil: 0,
  }
}

function errored(
  errorKind: LotScrape['errorKind'],
  over: Partial<LotScrape> = {},
): LotScrape {
  return {
    status: 'error',
    data: null,
    partial: false,
    imagesError: false,
    yearWarning: false,
    errorMessage: 'mensaje del servidor',
    errorKind,
    attempt: 1,
    cooldownUntil: 0,
    ...over,
  }
}

function done(over: Partial<LotScrape> = {}): LotScrape {
  return {
    status: 'done',
    data: DATA,
    source: 'copart',
    partial: false,
    imagesError: false,
    yearWarning: false,
    errorMessage: null,
    errorKind: null,
    cooldownUntil: 0,
    ...over,
  }
}

function resolve(over: Partial<QuickFindInput> = {}): QuickFindSituation {
  return resolveQuickFindSituation(input(over), NOW)
}

const actions = (s: QuickFindSituation) =>
  [s.primary?.action, s.secondary?.action].filter(Boolean)

describe('resolveQuickFindSituation — precedencia', () => {
  it('un scrape en curso gana sobre el texto que se está tecleando', () => {
    const s = resolve({ lotState: loading(2), inputDirty: true })
    expect(s.kind).toBe('scraping')
    expect(s.detail).toBe('Intento 2 de 5.')
    expect(s.note).toContain('Estás escribiendo otro lote')
  })

  it('la espera del reintento gana sobre el input sucio: el "Cancelar" nunca se esconde', () => {
    const s = resolve({
      lotState: waiting(),
      inputDirty: true,
      retrySecondsLeft: 3,
    })
    expect(s.kind).toBe('retry-waiting')
    expect(actions(s)).toContain('cancel-retry')
  })

  it('con input sucio no se muestra a medias la situación del lote anterior', () => {
    const s = resolve({
      inputDirty: true,
      existing: EXISTING,
      lotState: done(),
    })
    expect(s.kind).toBe('none')
  })

  it('el bloqueo de entrada gana sobre un resultado viejo en la caché', () => {
    const s = resolve({ inputBlock: 'unsupported_host', lotState: done() })
    expect(s.kind).toBe('input-blocked')
  })

  it('la entrada vacía no es un bloqueo que valga la pena mostrar', () => {
    expect(resolve({ inputBlock: 'empty' }).kind).toBe('none')
  })

  it('el chequeo en la base gana sobre el resultado cacheado del mismo lote', () => {
    const s = resolve({ checking: true, lotState: done() })
    expect(s.kind).toBe('checking')
    expect(actions(s)).toHaveLength(0)
  })

  it('sin nada que decir no muestra ninguna situación', () => {
    expect(resolve().kind).toBe('none')
  })
})

describe('resolveQuickFindSituation — bloqueos de entrada', () => {
  it('plataforma no soportada: lo dice y ofrece el alta manual', () => {
    const s = resolve({ inputBlock: 'unsupported_host' })
    expect(s.title).toContain('no es de Copart ni de IAAI')
    expect(s.primary).toEqual({
      action: 'create-manual',
      label: 'Crear manualmente',
    })
  })

  it('URL de búsqueda sin lote: lo distingue de una plataforma no soportada', () => {
    const s = resolve({ inputBlock: 'no_lot_in_url' })
    expect(s.title).toContain('no apunta a un lote')
    expect(s.primary?.action).toBe('create-manual')
  })

  it('texto que no es lote ni enlace: lo dice con el formato esperado', () => {
    const s = resolve({ inputBlock: 'not_a_lot' })
    expect(s.detail).toContain('6 a 9 dígitos')
  })
})

describe('resolveQuickFindSituation — errores del scrape', () => {
  it('not_found: la subasta no tiene ese lote', () => {
    const s = resolve({ lotState: errored('not_found') })
    expect(s.title).toBe('Esa subasta no tiene ese lote.')
    expect(actions(s)).toEqual(['create-manual', 'clear'])
  })

  it('bad_request: el enlace no es de un lote legible', () => {
    const s = resolve({ lotState: errored('bad_request') })
    expect(s.title).toContain('no es de un lote que se pueda leer')
  })

  it('los tres fracasos que antes compartían texto dicen cosas distintas', () => {
    const titles = new Set(
      (['not_found', 'bad_request', 'provider_error'] as const).map(
        (kind) => resolve({ lotState: errored(kind) }).title,
      ),
    )
    expect(titles.size).toBe(3)
  })

  it('provider_error con los reintentos agotados: alta manual primero, reintentar después', () => {
    const s = resolve({
      lotState: errored('provider_error', {
        retriesExhausted: true,
        attempt: 5,
      }),
    })
    expect(s.title).toContain('5 intentos')
    expect(actions(s)).toEqual(['create-manual', 'rescrape'])
  })

  it('provider_error sin agotar (cancelado, o drawer cerrado en la espera): reintentar es lo principal', () => {
    const s = resolve({ lotState: errored('provider_error', { attempt: 3 }) })
    expect(s.title).toBe('Búsqueda automática detenida.')
    expect(s.detail).toContain('intento 3 de 5')
    expect(s.primary?.action).toBe('rescrape')
  })

  it('el reintento SIEMPRE es forzado: nunca la acción que respeta el cooldown', () => {
    for (const kind of ['provider_error', null] as const) {
      const s = resolve({ lotState: errored(kind) })
      expect(actions(s)).not.toContain('scrape')
    }
  })

  it('unauthorized: es problema del servicio y hay que avisarle al admin', () => {
    const s = resolve({ lotState: errored('unauthorized') })
    expect(s.detail).toContain('admin')
    expect(actions(s)).not.toContain('rescrape')
  })

  it('quota_exceeded: mensaje accionable y sin reintentos', () => {
    const s = resolve({ lotState: errored('quota_exceeded') })
    expect(s.title).toContain('cuota')
    expect(s.detail).toContain('admin')
    expect(actions(s)).not.toContain('rescrape')
  })

  it('validation: es advertencia, no error, y deja seguir el flujo normal', () => {
    const s = resolve({
      lotState: errored('validation', {
        errorMessage: 'Título rechazado: "Junk Certificate".',
      }),
    })
    expect(s.tone).toBe('warn')
    expect(s.title).toBe('Título rechazado: "Junk Certificate".')
    expect(s.primary?.action).toBe('create-manual')
  })

  it('validation por lote sin datos (apibara sin name): misma advertencia, deja seguir', () => {
    const s = resolve({
      lotState: errored('validation', {
        errorMessage: 'El lote no devolvió información válida.',
      }),
    })
    expect(s.tone).toBe('warn')
    expect(s.title).toBe('El lote no devolvió información válida.')
    expect(s.primary?.action).toBe('create-manual')
  })

  it('errorKind nulo: cae al mensaje del servidor con reintento', () => {
    const s = resolve({
      lotState: errored(null, { errorMessage: 'Algo raro pasó.' }),
    })
    expect(s.title).toBe('Algo raro pasó.')
    expect(s.primary?.action).toBe('rescrape')
  })
})

describe('resolveQuickFindSituation — datos importados', () => {
  it('importado limpio: una sola primaria y dice de qué subasta vino', () => {
    const s = resolve({ lotState: done() })
    expect(s.kind).toBe('imported-ok')
    expect(s.title).toBe('Datos importados de Copart.')
    expect(s.primary).toEqual({
      action: 'confirm-import',
      label: 'Revisar y confirmar',
    })
  })

  it('importado de IAAI: lo dice, no asume Copart', () => {
    expect(resolve({ lotState: done({ source: 'iaai' }) }).title).toContain(
      'de IAAI',
    )
  })

  it('sin lote ni nombre: bloquea la confirmación y manda a completarlos', () => {
    const s = resolve({ lotState: done({ data: { lot: '12345678' } }) })
    expect(s.kind).toBe('imported-incomplete')
    expect(s.detail).toContain('el nombre')
    expect(s.primary).toEqual({
      action: 'confirm-import',
      label: 'Completar datos',
    })
  })

  it('faltando los dos campos, los nombra a los dos', () => {
    const s = resolve({ lotState: done({ data: {} }) })
    expect(s.detail).toContain('el lote y el nombre')
  })

  it('partial/imagesError: avisa qué faltó ANTES de confirmar, y deja confirmar', () => {
    const s = resolve({ lotState: done({ partial: true, imagesError: true }) })
    expect(s.kind).toBe('imported-partial')
    expect(s.title).toContain('sin fotos')
    expect(s.primary?.action).toBe('confirm-import')
  })

  it('sin fotos sobre un existente: se conservan las guardadas, no hay que cargarlas', () => {
    const s = resolve({
      forcedByUser: true,
      existing: EXISTING,
      lotState: done({ partial: true, imagesError: true }),
    })
    expect(s.kind).toBe('imported-partial')
    expect(s.title).toContain('sin fotos nuevas')
    expect(s.detail).toContain('fotos guardadas se conservan')
    expect(s.detail).not.toContain('a mano')
    expect(s.primary?.label).toBe('Revisar y actualizar')
  })

  it('sin fotos y sin existente sigue pidiendo cargarlas a mano', () => {
    const s = resolve({ lotState: done({ partial: true, imagesError: true }) })
    expect(s.title).toContain('sin fotos')
    expect(s.title).not.toContain('nuevas')
    expect(s.detail).toContain('a mano')
  })

  it('año viejo solo: advertencia que menciona el año, sin hablar de fotos', () => {
    const s = resolve({
      lotState: done({ data: { ...DATA, year: 2019 }, yearWarning: true }),
    })
    expect(s.kind).toBe('imported-partial')
    expect(s.title).toContain('2019')
    expect(s.title).not.toContain('sin fotos')
    expect(s.primary?.action).toBe('confirm-import')
  })

  it('año viejo + sin fotos: una sola tarjeta con las dos razones', () => {
    const s = resolve({
      lotState: done({
        data: { ...DATA, year: 2019 },
        partial: true,
        imagesError: true,
        yearWarning: true,
      }),
    })
    expect(s.kind).toBe('imported-partial')
    expect(s.title).toContain('sin fotos')
    expect(s.title).toContain('2019')
  })

  it('año viejo + duplicado real: gana el duplicado, el año no se cuela en la nota', () => {
    const s = resolve({
      lotState: done({
        data: { ...DATA, year: 2019 },
        yearWarning: true,
        possibleDuplicate: {
          id: 'otro',
          lot: '99999999',
          name: 'Honda Civic 2025',
          image_url: null,
        },
      }),
    })
    expect(s.kind).toBe('imported-duplicate')
    expect(s.note ?? '').not.toMatch(/año/i)
  })

  it('año viejo + datos incompletos: gana incompleto, el año no se cuela en la nota', () => {
    const s = resolve({
      lotState: done({ data: { year: 2019 }, yearWarning: true }),
    })
    expect(s.kind).toBe('imported-incomplete')
    expect(s.note ?? '').not.toMatch(/año/i)
  })

  it('posible duplicado: gana sobre "faltan fotos", que baja a nota', () => {
    const s = resolve({
      lotState: done({
        partial: true,
        imagesError: true,
        possibleDuplicate: {
          id: 'otro',
          lot: '99999999',
          name: 'Honda Civic 2025',
          image_url: null,
        },
      }),
    })
    expect(s.kind).toBe('imported-duplicate')
    expect(s.note).toContain('sin fotos')
    expect(actions(s)).toEqual(['confirm-import', 'select-duplicate'])
  })

  it('el duplicado sigue avisando aunque la situación sea la de datos incompletos', () => {
    const s = resolve({
      lotState: done({
        data: {},
        possibleDuplicate: {
          id: 'otro',
          lot: '99999999',
          name: 'Honda Civic 2025',
          image_url: null,
        },
      }),
    })
    expect(s.kind).toBe('imported-incomplete')
    expect(s.note).toContain('99999999')
  })

  it('el duplicado que es el propio vehículo que se está actualizando se ignora', () => {
    const s = resolve({
      forcedByUser: true,
      existing: EXISTING,
      lotState: done({
        possibleDuplicate: {
          id: EXISTING.id,
          lot: EXISTING.lot,
          name: EXISTING.name,
          image_url: null,
        },
      }),
    })
    expect(s.kind).toBe('imported-ok')
    expect(s.note).toBeUndefined()
  })

  it('el duplicado que es el vehículo ya vinculado se ignora', () => {
    const s = resolve({
      linkedVehicleId: 'otro',
      lotState: done({
        possibleDuplicate: {
          id: 'otro',
          lot: '99999999',
          name: 'Honda Civic 2025',
          image_url: null,
        },
      }),
    })
    expect(s.kind).toBe('imported-ok')
  })

  it('actualizar un existente: dice que actualiza, no que crea', () => {
    const s = resolve({
      forcedByUser: true,
      existing: EXISTING,
      lotState: done(),
    })
    expect(s.detail).toContain('actualizar el vehículo que ya está')
    expect(s.primary?.label).toBe('Revisar y actualizar')
  })

  it('un done cacheado sin haber pedido el scrape no le gana al vehículo ya vinculado', () => {
    const s = resolve({
      existing: EXISTING,
      linkedVehicleId: EXISTING.id,
      lotState: done(),
    })
    expect(s.kind).toBe('existing-linked')
  })
})

describe('resolveQuickFindSituation — vehículo existente', () => {
  it('existente sano: seleccionar es lo principal, actualizar la salida secundaria', () => {
    const s = resolve({ existing: EXISTING })
    expect(s.kind).toBe('existing-ok')
    expect(actions(s)).toEqual(['select-existing', 'rescrape'])
  })

  it('ya vinculado: píldora "Ya seleccionado" y ninguna acción redundante', () => {
    const s = resolve({ existing: EXISTING, linkedVehicleId: EXISTING.id })
    expect(s.badge).toBe('Ya seleccionado')
    expect(actions(s)).toEqual(['rescrape'])
  })

  it('con el remate ya pasado: avisa e invierte la primaria', () => {
    const s = resolve({
      existing: { ...EXISTING, auction_end_at: '2026-08-30T12:00:00Z' },
    })
    expect(s.kind).toBe('existing-stale')
    expect(s.detail).toContain('remate ya pasó')
    expect(actions(s)).toEqual(['rescrape', 'select-existing'])
  })

  it('sin fecha de remate no se inventa que está vencido', () => {
    const s = resolve({ existing: { ...EXISTING, auction_end_at: null } })
    expect(s.kind).toBe('existing-ok')
  })
})

describe('resolveQuickFindSituation — no encontrado y espera', () => {
  it('lote suelto sin URL: avisa de la ambigüedad de plataforma pero deja importar', () => {
    const s = resolve({ notFound: true, hasSourceUrl: false })
    expect(s.detail).toContain('Copart o de IAAI')
    expect(actions(s)).toEqual(['scrape', 'create-manual'])
  })

  it('con la URL pegada no hay ambigüedad que avisar', () => {
    const s = resolve({ notFound: true, hasSourceUrl: true })
    expect(s.detail).toBeUndefined()
  })

  it('la comprobación fallida nunca afirma que el lote no está en la base', () => {
    const s = resolve({ lookupFailed: true, notFound: true })
    expect(s.kind).toBe('lookup-failed')
    expect(s.primary?.action).toBe('recheck')
  })

  it('durante la espera hay salida manual además de cancelar', () => {
    const s = resolve({ lotState: waiting(), retrySecondsLeft: 4 })
    expect(s.detail).toContain('4s')
    expect(actions(s)).toEqual(['create-manual', 'cancel-retry'])
  })

  it('durante la espera de un vehículo ya vinculado, cancelar es lo único que queda', () => {
    const s = resolve({
      lotState: waiting(),
      existing: EXISTING,
      linkedVehicleId: EXISTING.id,
    })
    expect(actions(s)).toEqual(['cancel-retry'])
  })

  it('la llamada caída no deja el panel en un spinner sin salida', () => {
    const s = resolve({ scrapeCrashed: true })
    expect(s.kind).toBe('scrape-crashed')
    expect(actions(s)).toEqual(['rescrape', 'create-manual'])
  })
})

describe('resolveQuickFindSituation — lo que la base no le deja actualizar', () => {
  const OTHER_OWNER: QuickFindExisting = {
    ...EXISTING,
    updateBlock: 'not_owner',
  }
  const BLOCKED: QuickFindExisting = { ...EXISTING, updateBlock: 'blocked' }

  it('existente de otro asesor: se puede seleccionar, no actualizar, y dice por qué', () => {
    const s = resolve({ existing: OTHER_OWNER })
    expect(s.kind).toBe('existing-ok')
    expect(actions(s)).toEqual(['select-existing'])
    expect(s.detail).toContain('Lo cargó otro asesor')
  })

  it('cuenta bloqueada: lo mismo, con su propio motivo', () => {
    const s = resolve({ existing: BLOCKED })
    expect(actions(s)).toEqual(['select-existing'])
    expect(s.detail).toContain('Tu cuenta está bloqueada')
    expect(s.detail).not.toContain('otro asesor')
  })

  it('ya vinculado y no actualizable: píldora "Ya seleccionado" sin ninguna acción', () => {
    const s = resolve({ existing: OTHER_OWNER, linkedVehicleId: EXISTING.id })
    expect(s.kind).toBe('existing-linked')
    expect(s.badge).toBe('Ya seleccionado')
    expect(actions(s)).toEqual([])
    expect(s.detail).toContain('Lo cargó otro asesor')
  })

  it('remate vencido y no actualizable: queda "Seleccionar igual" como única salida', () => {
    const s = resolve({
      existing: { ...OTHER_OWNER, auction_end_at: '2026-08-30T12:00:00Z' },
    })
    expect(s.kind).toBe('existing-stale')
    expect(actions(s)).toEqual(['select-existing'])
    expect(s.primary?.label).toBe('Seleccionar igual')
  })

  it('un done cacheado sobre un existente no actualizable no ofrece "Revisar y actualizar"', () => {
    const s = resolve({
      existing: OTHER_OWNER,
      lotState: done(),
      forcedByUser: true,
    })
    expect(s.kind).toBe('imported-blocked')
    expect(actions(s)).toEqual(['select-existing', 'clear'])
    expect(s.title).toContain('no podés actualizar')
    expect(s.detail).toContain('Lo cargó otro asesor')
  })

  it('con el vinculado y el scrape caído, la salida es editar a mano (no el mismo reintento)', () => {
    const s = resolve({
      lotState: errored('not_found'),
      existing: EXISTING,
      linkedVehicleId: EXISTING.id,
      forcedByUser: true,
    })
    expect(s.primary?.action).toBe('edit-manual')
    expect(s.primary?.label).toBe('Editar a mano')
    expect(actions(s)).not.toContain('rescrape')
  })

  it('con el vinculado no actualizable y el scrape caído, no queda nada que editar: solo limpiar', () => {
    const s = resolve({
      lotState: errored('not_found'),
      existing: OTHER_OWNER,
      linkedVehicleId: EXISTING.id,
      forcedByUser: true,
    })
    expect(actions(s)).toEqual(['clear'])
  })

  it('sin vincular, la salida sigue siendo usar el que ya está', () => {
    const s = resolve({
      lotState: errored('not_found'),
      existing: EXISTING,
      forcedByUser: true,
    })
    expect(s.primary?.action).toBe('select-existing')
  })

  it('un existente sin plataforma lo avisa en una nota', () => {
    const s = resolve({ existing: { ...EXISTING, platformUnknown: true } })
    expect(s.note).toContain('plataforma')
  })
})

describe('resolveQuickFindSituation — el mismo listado guardado más de una vez', () => {
  it('un existente con otros del mismo listado lo dice en una nota, sin esconder la acción', () => {
    const s = resolve({ existing: { ...EXISTING, extraMatches: 1 } })
    expect(s.kind).toBe('existing-ok')
    expect(s.note).toContain('Hay 1 más guardado con este mismo listado')
    expect(s.note).toContain('duplicados')
    expect(s.primary?.action).toBe('select-existing')
  })

  it('en plural concuerda', () => {
    const s = resolve({ existing: { ...EXISTING, extraMatches: 3 } })
    expect(s.note).toContain('Hay 3 más guardados')
  })

  it('sin otros no hay nota; 0 tampoco', () => {
    expect(resolve({ existing: EXISTING }).note).toBeUndefined()
    expect(
      resolve({ existing: { ...EXISTING, extraMatches: 0 } }).note,
    ).toBeUndefined()
  })

  it('se suma a la nota de plataforma desconocida en vez de pisarla', () => {
    const s = resolve({
      existing: { ...EXISTING, platformUnknown: true, extraMatches: 2 },
    })
    expect(s.note).toContain('plataforma')
    expect(s.note).toContain('Hay 2 más guardados')
  })

  it('también con el remate vencido y con el vehículo ya vinculado', () => {
    const stale = resolve({
      existing: {
        ...EXISTING,
        auction_end_at: '2026-08-01T12:00:00Z',
        extraMatches: 1,
      },
    })
    expect(stale.kind).toBe('existing-stale')
    expect(stale.note).toContain('Hay 1 más')
    const linked = resolve({
      existing: { ...EXISTING, extraMatches: 1 },
      linkedVehicleId: EXISTING.id,
    })
    expect(linked.kind).toBe('existing-linked')
    expect(linked.note).toContain('Hay 1 más')
  })

  it('con datos importados que actualizan una de las repetidas, la nota viaja', () => {
    const s = resolve({
      existing: { ...EXISTING, extraMatches: 1 },
      lotState: done(),
      forcedByUser: true,
    })
    expect(s.kind).toBe('imported-ok')
    expect(s.note).toContain('Hay 1 más guardado')
  })

  it('si no se puede actualizar el elegido, también lo dice', () => {
    const s = resolve({
      existing: { ...EXISTING, extraMatches: 1, updateBlock: 'not_owner' },
      lotState: done(),
      forcedByUser: true,
    })
    expect(s.kind).toBe('imported-blocked')
    expect(s.note).toContain('Hay 1 más guardado')
  })

  it('el aviso de VIN dice cuántas filas más lo tienen', () => {
    const s = resolve({
      lotState: done({
        possibleDuplicate: {
          id: 'otro',
          lot: '87654321',
          name: 'Honda Civic 2025',
          image_url: null,
          extraMatches: 2,
        },
      }),
    })
    expect(s.kind).toBe('imported-duplicate')
    expect(s.detail).toContain('(y 2 más con ese VIN)')
  })

  it('una comprobación de VIN que falló se dice (no se calla ni se toma por «no hay»)', () => {
    const s = resolve({ lotState: done({ duplicateCheckFailed: true }) })
    expect(s.kind).toBe('imported-ok')
    expect(s.note).toContain('No se pudo comprobar si el VIN')
  })

  it('con fotos incompletas la comprobación fallida sigue a la vista', () => {
    const s = resolve({
      lotState: done({ partial: true, duplicateCheckFailed: true }),
    })
    expect(s.kind).toBe('imported-partial')
    expect(s.note).toContain('No se pudo comprobar si el VIN')
    expect(s.note).not.toContain('Vino sin fotos')
  })
})

describe('resolveQuickFindSituation — lote en las dos subastas', () => {
  it('no es un fallo de la base: pide la URL y no ofrece crear a mano', () => {
    const s = resolve({ lotAmbiguous: true, hasSourceUrl: false })
    expect(s.kind).toBe('lot-ambiguous')
    expect(s.title).toContain('Copart y en IAAI')
    expect(s.detail).toContain('Pegá el enlace')
    expect(actions(s)).toEqual(['clear'])
  })

  it('gana sobre un done cacheado, pero no sobre el chequeo en curso', () => {
    expect(resolve({ lotAmbiguous: true, lotState: done() }).kind).toBe(
      'lot-ambiguous',
    )
    expect(resolve({ lotAmbiguous: true, checking: true }).kind).toBe(
      'checking',
    )
  })
})

const TRASHED_RESTORABLE = {
  canRestore: true as const,
  batchId: 'lote-1',
  vehicleId: 'veh-papelera',
  name: 'Toyota RAV4 2024',
  lot: '12345678',
  imageUrl: null,
}

describe('resolveQuickFindSituation — en la papelera (P4)', () => {
  it('quien puede restaurar: lo dice, con su ficha, y ofrece sacarlo y reintentar', () => {
    const s = resolve({ trashed: TRASHED_RESTORABLE })
    expect(s.kind).toBe('trashed-restorable')
    expect(s.title).toBe('Este lote está en la papelera.')
    expect(s.detail).toContain('Toyota RAV4 2024 · Lote 12345678')
    expect(s.thumb).toEqual({ name: 'Toyota RAV4 2024', imageUrl: null })
    expect(s.primary).toEqual({
      action: 'restore-trashed',
      label: 'Sacar de la papelera y reintentar',
    })
    expect(s.secondary?.action).toBe('clear')
  })

  it('varios en la papelera: lo dice en una nota', () => {
    expect(
      resolve({ trashed: { ...TRASHED_RESTORABLE, extraMatches: 2 } }).note,
    ).toBe('Hay 2 más en la papelera con este lote o enlace; se eligió uno.')
  })

  it('quien no puede: sólo que existe y a quién pedírselo, sin ficha ni botón', () => {
    const s = resolve({ trashed: { canRestore: false } })
    expect(s.kind).toBe('trashed-locked')
    expect(s.title).toBe('Este lote está en la papelera.')
    expect(s.detail).toBe('Pedile a un admin que lo restaure.')
    expect(s.thumb).toBeUndefined()
    expect(actions(s)).toEqual(['clear'])
  })

  it('nunca ofrece importar ni crear a mano (sería el duplicado)', () => {
    for (const trashed of [
      TRASHED_RESTORABLE,
      { canRestore: false } as const,
    ]) {
      const s = resolve({ trashed, notFound: true })
      expect(actions(s)).not.toContain('scrape')
      expect(actions(s)).not.toContain('create-manual')
    }
  })

  it('un scrape terminado de otra vuelta no le gana: no ofrece «Revisar y confirmar»', () => {
    const s = resolve({ trashed: TRASHED_RESTORABLE, lotState: done() })
    expect(s.kind).toBe('trashed-restorable')
    expect(actions(s)).not.toContain('confirm-import')
  })

  it('un vivo le gana a la papelera', () => {
    expect(
      resolve({ trashed: TRASHED_RESTORABLE, existing: EXISTING }).kind,
    ).toBe('existing-ok')
  })
})

describe('resolveQuickFindSituation — invariantes', () => {
  // Todas las situaciones alcanzables, para comprobarlas de una sola pasada.
  const ALL: QuickFindInput[] = [
    input({ lotState: loading() }),
    input({ lotState: waiting() }),
    input({ lotState: waiting(), existing: EXISTING }),
    input({
      lotState: waiting(),
      existing: EXISTING,
      linkedVehicleId: EXISTING.id,
    }),
    input({ scrapeCrashed: true }),
    input({ scrapeCrashed: true, existing: EXISTING }),
    input({ checking: true }),
    input({ lookupFailed: true }),
    ...(['unsupported_host', 'no_lot_in_url', 'not_a_lot'] as const).map((c) =>
      input({ inputBlock: c }),
    ),
    ...(
      [
        'not_found',
        'bad_request',
        'provider_error',
        'unauthorized',
        'quota_exceeded',
        'validation',
        null,
      ] as const
    ).flatMap((kind) => [
      input({ lotState: errored(kind) }),
      input({
        lotState: errored(kind),
        existing: EXISTING,
        forcedByUser: true,
      }),
      input({
        lotState: errored(kind, { retriesExhausted: true }),
        existing: EXISTING,
        linkedVehicleId: EXISTING.id,
        forcedByUser: true,
      }),
    ]),
    input({ lotState: done() }),
    input({ lotState: done({ partial: true, imagesError: true }) }),
    input({ lotState: done({ data: {} }) }),
    input({
      lotState: done({
        possibleDuplicate: {
          id: 'otro',
          lot: '99999999',
          name: 'Otro',
          image_url: null,
        },
      }),
    }),
    input({
      lotState: done({ data: { ...DATA, year: 2019 }, yearWarning: true }),
    }),
    input({
      lotState: done({
        data: { ...DATA, year: 2019 },
        partial: true,
        imagesError: true,
        yearWarning: true,
      }),
    }),
    input({
      lotState: done({
        data: { ...DATA, year: 2019 },
        yearWarning: true,
        possibleDuplicate: {
          id: 'otro',
          lot: '99999999',
          name: 'Otro',
          image_url: null,
        },
      }),
    }),
    input({ lotState: done({ data: { year: 2019 }, yearWarning: true }) }),
    input({ lotState: done(), existing: EXISTING, forcedByUser: true }),
    input({ existing: EXISTING }),
    input({ existing: EXISTING, linkedVehicleId: EXISTING.id }),
    input({ notFound: true }),
    input({ notFound: true, hasSourceUrl: false }),
    input({ lotAmbiguous: true, hasSourceUrl: false }),
    input({ trashed: TRASHED_RESTORABLE }),
    input({ trashed: { ...TRASHED_RESTORABLE, extraMatches: 1 } }),
    input({ trashed: { canRestore: false } }),
    input({ existing: { ...EXISTING, updateBlock: 'not_owner' } }),
    input({ existing: { ...EXISTING, updateBlock: 'blocked' } }),
    input({
      existing: { ...EXISTING, updateBlock: 'not_owner' },
      linkedVehicleId: EXISTING.id,
    }),
    input({
      existing: { ...EXISTING, updateBlock: 'not_owner' },
      lotState: done(),
      forcedByUser: true,
    }),
  ]

  const resolved = ALL.map((i) => resolveQuickFindSituation(i, NOW))

  it('ninguna situación tiene dos acciones que parezcan la misma', () => {
    for (const s of resolved) {
      if (s.primary && s.secondary) {
        expect(s.primary.action).not.toBe(s.secondary.action)
        expect(s.primary.label).not.toBe(s.secondary.label)
      }
    }
  })

  it('nunca hay una secundaria suelta sin primaria', () => {
    for (const s of resolved) {
      if (s.secondary) {
        expect(s.primary).toBeDefined()
      }
    }
  })

  it('nunca más de dos acciones, y toda situación visible tiene título', () => {
    for (const s of resolved) {
      expect(s.title).not.toBe('')
      expect(
        [s.primary, s.secondary].filter(Boolean).length,
      ).toBeLessThanOrEqual(2)
    }
  })

  it('con un vehículo ya en la base, ninguna acción es crear uno nuevo a mano', () => {
    for (const [i, s] of resolved.entries()) {
      if (ALL[i]!.existing) {
        expect(
          [s.primary?.action, s.secondary?.action].includes('create-manual'),
        ).toBe(false)
      }
    }
  })

  it('nunca ofrece a la vez seleccionar dos vehículos distintos', () => {
    for (const s of resolved) {
      const picks = [s.primary?.action, s.secondary?.action].filter(
        (a) => a === 'select-existing' || a === 'select-duplicate',
      )
      expect(picks.length).toBeLessThanOrEqual(1)
    }
  })

  it('a quien la base no le deja actualizar nunca se le ofrece actualizar', () => {
    for (const [i, s] of resolved.entries()) {
      const block = ALL[i]!.existing?.updateBlock
      if (block && !ALL[i]!.lotState?.status?.match(/error|waiting/)) {
        expect(actions(s)).not.toContain('rescrape')
        expect(actions(s)).not.toContain('confirm-import')
        expect(actions(s)).not.toContain('edit-manual')
      }
    }
  })

  // Guarda contra la regresión que este archivo acompaña: el panel decía "ya
  // figura vendido" leyendo `vehicles.sale_status`, una columna que ningún
  // scrape llena (apibara manda el ciclo de vida del remate, no su
  // desenlace). Si alguien quiere reponer esa frase, este test le va a pedir
  // primero la evidencia que documenta `vehicle-auction/parse.ts`.
  it('ninguna situación afirma que el vehículo se vendió', () => {
    for (const s of resolved) {
      for (const text of [s.title, s.detail, s.note, s.badge]) {
        expect(text ?? '').not.toMatch(/vendid/i)
      }
    }
  })
})
