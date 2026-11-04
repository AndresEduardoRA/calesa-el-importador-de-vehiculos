import { describe, expect, it } from 'vitest'

import {
  sqlCheckConstraint,
  sqlFunction,
  storageColumns,
  trashForeignKeys,
  trashPurgeProbe,
} from './catalog'
import { STORAGE_REFERENCE_COLUMNS } from './manifest'

/**
 * La purga (docs/papelera-vehiculos.md §6, etapa 7), fijada contra el
 * comportamiento real de la base.
 *
 * Es el único test de `sql-parity` que afirma sobre un `DELETE`. Los cinco
 * casos que se prueban acá son los que NO son felices: un objeto compartido,
 * un lote restaurado justo antes de vencer, una cotización con comprobante
 * que no debería poder existir, fichas de chat que apuntan a lo purgado, y el
 * reparto de permisos del §10. El caso feliz —purgar un lote vencido— sale de
 * arriba: si la sonda no lo lograra, ninguna de estas mediciones diría nada.
 *
 * No necesita una base levantada: ver la cabecera de `catalog.ts`.
 */

const probe = trashPurgeProbe()

describe('Purga §6.2 — el refcount manda sobre un objeto compartido', () => {
  it('el objeto que comparte con una unidad VIVA no se borra, y la viva conserva su foto', () => {
    // `uploadImageByHash` nombra por hash de contenido: dos unidades que
    // subieron la misma foto comparten el objeto (§4). La purga lo ENCOLA
    // igual —es una de las rutas que su lote referenciaba—, y es la fase B la
    // que, al recontar, encuentra que sigue en uso y lo deja.
    expect(probe.sharedObject.sharedQueued).toBe(true)
    expect(
      probe.sharedObject.sharedRefcount,
      'Si esto cae a 0, trash-storage-gc borra el objeto y la unidad viva queda con la foto rota.',
    ).toBeGreaterThan(0)
    expect(probe.sharedObject.liveRowKept).toBe(true)
  })

  it('el objeto propio queda en cero y encolado: la fase B sí lo borra', () => {
    expect(probe.sharedObject.ownQueued).toBe(true)
    expect(probe.sharedObject.ownRefcount).toBe(0)
  })

  it('la fila purgada ya no existe y el lote sobrevive como constancia', () => {
    expect(probe.sharedObject.purgedRowGone).toBe(true)
    expect(probe.sharedObject.batchStatus).toBe('purged')
  })

  it('queda UNA fila de auditoría por raíz, con su lote (§6.5)', () => {
    expect(probe.sharedObject.auditRows).toBe(1)
    expect(probe.sharedObject.auditHasBatchId).toBe(true)
  })
})

describe('Purga §6.2 — el orden de borrado', () => {
  const body = sqlFunction('_trash_purge_one').src
  const at = (table: string) => body.indexOf(`delete from public.${table}`)

  it('las cotizaciones se borran ANTES que las tres raíces de vehículo', () => {
    // `quotes.vehicle_id` es NO ACTION: borrar el vehículo primero aborta con
    // un 23503. Y `quotes.{catalog,office}_vehicle_id` son SET NULL, que sobre
    // una final del lote reventaría `quotes_final_requires_vehicle`. El orden
    // es la regla, no una casualidad de cómo quedó escrito.
    expect(at('quotes')).toBeGreaterThan(-1)
    for (const root of ['vehicles', 'catalog_vehicles', 'office_vehicles']) {
      expect(at(root), `delete de ${root}`).toBeGreaterThan(at('quotes'))
    }
  })

  it('el encolado de storage va antes del primer DELETE', () => {
    // §4.1, capa 4 reubicada: «leer las URLs antes del DELETE» ahora es
    // «encolarlas antes del DELETE», y las dos cosas en la misma transacción.
    expect(body.indexOf('storage_gc_queue')).toBeLessThan(at('quotes'))
  })

  it('la auditoría también: las filas todavía existen cuando se la escribe', () => {
    expect(body.indexOf("'vehicle_purged'")).toBeLessThan(at('quotes'))
  })

  it('no selecciona hijos por deleted_at: los hijos se van por el CASCADE del padre', () => {
    // §6.2: una purga que barriera por `deleted_at < now() - 30 days` se
    // llevaría también los pagos, seguimientos y documentos borrados a mano,
    // que tienen su propio deleted_at y otra semántica. Sin los comentarios
    // de línea: nombrarla para explicar por qué NO se usa no es usarla, la
    // misma distinción que hace `mentionsDeletedAt` en la Red 2.
    expect(body.replaceAll(/--[^\n]*/g, '')).not.toContain('deleted_at')
  })
})

describe('Purga §6.4 — el chat sobrevive a la purga', () => {
  it('los mensajes de ficha siguen ahí, con la referencia en NULL', () => {
    expect(probe.chat.vehicleMessageKept).toBe(true)
    expect(probe.chat.quoteMessageKept).toBe(true)
    expect(probe.chat.vehicleRefNull).toBe(true)
    expect(probe.chat.quoteRefNull).toBe(true)
  })

  it('el kind no se reescribe: la ficha queda huérfana, no se convierte en otra cosa', () => {
    expect(probe.chat.vehicleKind).toBe('vehicle')
    expect(probe.chat.quoteKind).toBe('quote')
  })

  it('la conversación queda completa (el mensaje de texto vecino incluido)', () => {
    expect(probe.chat.messagesInConversation).toBe(3)
  })

  it('crear una ficha NUEVA sin referencia sigue prohibido', () => {
    // El CHECK ya no puede exigirlo (tiene que admitir el NULL del SET NULL);
    // lo exige `trg_chat_messages_require_ficha_ref`. Sin esto, la policy de
    // INSERT (`vehicle_id IS NULL OR can_see_vehicle_directly(...)`) dejaría
    // postear una ficha vacía a mano.
    expect(probe.chat.insertWithoutRefRejected).toBe(true)
  })

  it('el CHECK se relajó para vehicle/quote y para nadie más', () => {
    const def = sqlCheckConstraint('chat_messages_payload_chk').definition
    // Las tres ramas que NO se tocan siguen exigiendo su referencia.
    expect(def).toContain('event_id IS NOT NULL')
    expect(def).toContain('task_id IS NOT NULL')
    expect(def).toContain('lead_id IS NOT NULL')
    // Las dos que sí: ya no la exigen (la purga tiene que poder dejarla NULL).
    expect(def).not.toContain('vehicle_id IS NOT NULL')
    expect(def).not.toContain('quote_id IS NOT NULL')
  })

  it('los dos FK de chat son SET NULL, no RESTRICT', () => {
    // Con RESTRICT, un vehículo que alguna vez pasó por el chat no se podría
    // purgar jamás: el FK mira TODAS las filas, también las borradas suave.
    const fks = trashForeignKeys()
    expect(fks['chat_messages.vehicle_id']?.onDelete).toBe('SET NULL')
    expect(fks['chat_messages.quote_id']?.onDelete).toBe('SET NULL')
  })
})

describe('Purga §6.3 — un lote restaurado no se purga', () => {
  it('llegó a purge_after, pero se restauró antes: el job no lo toca', () => {
    expect(probe.restored.batchStatus).toBe('restored')
    expect(probe.restored.purgedByJob).toBe(0)
    expect(probe.restored.rowAlive).toBe(true)
    expect(probe.restored.queuedObjects).toBe(0)
  })
})

describe('Purga §6.4 — una cotización con comprobante frena el lote entero', () => {
  it('la purga se niega y lo dice', () => {
    expect(probe.blocked.raised).toBe(true)
    expect(probe.blocked.mentionsComprobante).toBe(true)
  })

  it('el lote queda entero: ni filas borradas ni rutas encoladas', () => {
    expect(probe.blocked.batchStatus).toBe('trashed')
    expect(probe.blocked.rowsKept).toBeGreaterThan(0)
    expect(probe.blocked.queuedObjects).toBe(0)
  })

  it('el job no se cae: anota el error, cuenta el intento y sigue', () => {
    expect(probe.blocked.jobFailed).toBe(1)
    expect(probe.blocked.jobErrorStored).toBe(true)
  })

  it('al tercer intento fallido, el dueño se entera', () => {
    expect(probe.blocked.jobAttempts).toBe(3)
    expect(probe.blocked.ownerNotifiedAtThird).toBeGreaterThan(0)
  })
})

describe('Purga §10 — vaciar antes de tiempo es sólo del dueño', () => {
  it('el admin, que puede mandar a la papelera y restaurar, no puede vaciarla', () => {
    expect(probe.permissions.adminRejected).toBe(true)
    expect(probe.permissions.adminMessageMentionsDueno).toBe(true)
  })

  it('el dueño sí, sin esperar los 30 días', () => {
    expect(probe.permissions.ownerPurged).toBe(true)
  })

  it('el job es del service_role: ni authenticated ni anon lo pueden llamar', () => {
    // El GRANT no está en el snapshot, pero sí el reparto que lo hace posible:
    // trash_purge_due es SECURITY DEFINER con search_path fijo, igual que
    // web_purge_old_events, su precedente.
    const fn = sqlFunction('trash_purge_due')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
  })
})

describe('Purga §6.3 — idempotencia', () => {
  it('la primera corrida purga los lotes vencidos', () => {
    expect(probe.idempotence.firstRunPurged).toBeGreaterThan(0)
  })

  it('correrla de nuevo no purga nada', () => {
    expect(probe.idempotence.secondRunPurged).toBe(0)
    // El `failed` de la segunda no es cero, y está bien: es el lote con
    // comprobante del caso de arriba, que vuelve a negarse cada vez.
    expect(probe.idempotence.secondRunFailed).toBe(1)
  })
})

describe('Purga — los dos jobs de pg_cron nacen APAGADOS (§11 etapa 7)', () => {
  it('existen los dos', () => {
    expect(Object.keys(probe.cronJobs).sort()).toEqual([
      'papelera-purgar',
      'papelera-storage-gc',
    ])
  })

  it('ninguno está activo', () => {
    // Prenderlos es una decisión del dueño (la cabecera de 20260918160000 trae
    // la consulta de lotes vencidos y el `cron.alter_job(…, active := true)`),
    // no un efecto del deploy. Si este test se pone rojo porque alguien los
    // prendió en la base local, la pregunta es qué se iba a purgar.
    expect(Object.values(probe.cronJobs)).toEqual([false, false])
  })
})

describe('§4.2 — el mapa de referencias de storage no envejece solo', () => {
  const columns = storageColumns()

  it('toda columna de public que guarda un path o una URL está clasificada', () => {
    const unclassified = columns.filter(
      (c) => !(c in STORAGE_REFERENCE_COLUMNS),
    )
    expect(
      unclassified,
      'Clasificalas en STORAGE_REFERENCE_COLUMNS (test/sql-parity/manifest.ts): ¿las cuenta storage_object_refcount, son el espejo de otra columna, o viven en otro bucket? Una columna nueva sin decidir es un objeto huérfano (o una foto borrada de más) en seis meses.',
    ).toEqual([])
  })

  it('toda clasificación apunta a una columna que todavía existe', () => {
    const stale = Object.keys(STORAGE_REFERENCE_COLUMNS).filter(
      (c) => !columns.includes(c),
    )
    expect(stale, 'Sacalas de STORAGE_REFERENCE_COLUMNS.').toEqual([])
  })

  it('storage_object_refcount nombra cada tabla que dice contar', () => {
    const body = sqlFunction('storage_object_refcount').src
    const missing = Object.entries(STORAGE_REFERENCE_COLUMNS)
      .filter(([, d]) => d.kind === 'en-el-mapa')
      .map(([column]) => column.split('.')[0] ?? '')
      .filter((table) => !body.includes(table))
    expect(
      [...new Set(missing)],
      'Una columna clasificada `en-el-mapa` cuya tabla el refcount no nombra: o el mapa se quedó corto, o la clasificación miente.',
    ).toEqual([])
  })

  it('cada bucket declarado en el mapa aparece en el cuerpo del refcount', () => {
    const body = sqlFunction('storage_object_refcount').src
    const buckets = [
      ...new Set(
        Object.values(STORAGE_REFERENCE_COLUMNS).flatMap((d) =>
          d.kind === 'en-el-mapa' ? [d.bucket] : [],
        ),
      ),
    ].sort()
    expect(buckets).toEqual([
      'catalog',
      'catalog-files',
      'dealer',
      'office',
      'quote-files',
      'vehicle-files',
    ])
    expect(buckets.filter((b) => !body.includes(`'${b}'`))).toEqual([])
  })
})
