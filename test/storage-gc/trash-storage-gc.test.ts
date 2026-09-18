import { describe, expect, it } from 'vitest'

import {
  runStorageGc,
  STORAGE_GC_GRACE_MS,
  type StorageGcEntry,
  type StorageGcPorts,
} from '../../supabase/functions/trash-storage-gc/gc'

/**
 * Fase B de la purga (docs/papelera-vehiculos.md §6.1), en sus casos NO
 * felices. La fase A (SQL) la prueba `test/sql-parity/trash-purge.sql-parity.test.ts`
 * contra la base; acá se prueba lo que sólo se ve desde el barrido:
 *
 *   · un objeto COMPARTIDO por un registro purgado y otro vivo no se borra;
 *   · una corrida que se muere después de borrar la mitad de los objetos se
 *     arregla sola: volver a correrla termina el trabajo, sin errores por los
 *     que ya no están;
 *   · un fallo de la API de Storage deja la entrada en la cola con su error, y
 *     no frena a las demás.
 */

interface FakeWorld {
  /** Objetos que existen hoy en el bucket: `bucket/path`. */
  objects: Set<string>
  /** Filas que todavía referencian cada objeto: `bucket/path` → cuántas. */
  refs: Map<string, number>
  /** La cola, en orden de encolado. */
  queue: (StorageGcEntry & {
    created: number
    attempts: number
    lastError?: string
  })[]
  /** Paths cuyo `remove` revienta, para simular a la API caída. */
  brokenRemove: Set<string>
  /** Qué `remove` se llamó, en orden — incluidos los que no borraron nada. */
  removeCalls: string[]
}

function world(partial: Partial<FakeWorld> = {}): FakeWorld {
  return {
    objects: new Set(),
    refs: new Map(),
    queue: [],
    brokenRemove: new Set(),
    removeCalls: [],
    ...partial,
  }
}

function portsFor(w: FakeWorld): StorageGcPorts {
  const key = (bucket: string, path: string) => `${bucket}/${path}`
  return {
    due: async (cutoffIso, limit) => {
      const cutoff = new Date(cutoffIso).getTime()
      return w.queue
        .filter((e) => e.created <= cutoff)
        .sort((a, b) => a.created - b.created)
        .slice(0, limit)
        .map(({ id, bucket, path }) => ({ id, bucket, path }))
    },
    refcount: async (bucket, path) => w.refs.get(key(bucket, path)) ?? 0,
    remove: async (bucket, path) => {
      w.removeCalls.push(key(bucket, path))
      if (w.brokenRemove.has(key(bucket, path))) {
        throw new Error('Storage 503')
      }
      // Borrar lo que ya no está es un no-op, igual que en la API real.
      w.objects.delete(key(bucket, path))
    },
    dequeue: async (id) => {
      w.queue = w.queue.filter((e) => e.id !== id)
    },
    fail: async (id, message) => {
      const entry = w.queue.find((e) => e.id === id)
      if (entry) {
        entry.attempts += 1
        entry.lastError = message
      }
    },
  }
}

/** Hace una hora y media: pasa la gracia de una hora del §4.2. */
const VIEJA = Date.now() - STORAGE_GC_GRACE_MS - 30 * 60 * 1000
const AHORA = Date.now()

function enqueue(
  w: FakeWorld,
  id: string,
  bucket: string,
  path: string,
  opts: { refs?: number; created?: number; exists?: boolean } = {},
) {
  w.queue.push({
    id,
    bucket,
    path,
    created: opts.created ?? VIEJA,
    attempts: 0,
  })
  if (opts.exists !== false) {
    w.objects.add(`${bucket}/${path}`)
  }
  if (opts.refs) {
    w.refs.set(`${bucket}/${path}`, opts.refs)
  }
}

describe('trash-storage-gc — el refcount manda', () => {
  it('un objeto compartido por un vehículo purgado y otro VIVO no se borra', async () => {
    const w = world()
    // `uploadImageByHash` nombra por hash de contenido: las dos unidades de
    // Oficina subieron la misma foto y comparten el objeto. La purga encoló
    // el path porque la unidad purgada lo referenciaba; la fila de la unidad
    // VIVA sigue ahí.
    enqueue(w, 'compartida', 'office', 'ab12.webp', { refs: 1 })
    enqueue(w, 'propia', 'office', 'cd34.webp', { refs: 0 })

    const result = await runStorageGc(portsFor(w), { now: AHORA })

    expect(result).toMatchObject({
      considered: 2,
      deleted: 1,
      kept: 1,
      failed: 0,
    })
    expect(w.objects.has('office/ab12.webp')).toBe(true)
    expect(w.objects.has('office/cd34.webp')).toBe(false)
    // Ni siquiera se intentó borrar la compartida.
    expect(w.removeCalls).toEqual(['office/cd34.webp'])
    // Y la entrada igual sale de la cola: no hay nada más que hacer con ella.
    expect(w.queue).toHaveLength(0)
  })

  it('no toca una entrada que todavía no cumplió la gracia de una hora', async () => {
    const w = world()
    enqueue(w, 'recien', 'catalog', 'ef56.webp', {
      created: AHORA - 5 * 60 * 1000,
    })

    const result = await runStorageGc(portsFor(w), { now: AHORA })

    expect(result.considered).toBe(0)
    expect(w.objects.has('catalog/ef56.webp')).toBe(true)
    expect(w.queue).toHaveLength(1)
  })
})

describe('trash-storage-gc — idempotencia y caídas', () => {
  it('muerta después de borrar la mitad, la corrida siguiente termina el trabajo', async () => {
    const w = world()
    for (const n of ['a', 'b', 'c', 'd']) {
      enqueue(w, n, 'vehicle-files', `${n}.pdf`)
    }

    // Primera corrida: se muere después de dos objetos. Se simula con la cota
    // de la corrida, que es exactamente lo que ve el mundo si el proceso
    // desaparece ahí: dos objetos borrados y sus entradas fuera de la cola.
    const primera = await runStorageGc(portsFor(w), { now: AHORA, limit: 2 })
    expect(primera).toMatchObject({ considered: 2, deleted: 2, failed: 0 })
    expect(w.queue.map((e) => e.id)).toEqual(['c', 'd'])

    const segunda = await runStorageGc(portsFor(w), { now: AHORA })

    expect(segunda).toMatchObject({
      considered: 2,
      deleted: 2,
      kept: 0,
      failed: 0,
    })
    expect(segunda.errors).toEqual([])
    expect(w.queue).toHaveLength(0)
    expect([...w.objects]).toEqual([])
  })

  it('una entrada cuyo objeto ya se borró (murió entre el remove y el dequeue) no da error', async () => {
    const w = world()
    // El objeto no existe: la corrida anterior alcanzó a borrarlo y se murió
    // antes de sacar la entrada de la cola.
    enqueue(w, 'huerfana', 'quote-files', 'lead/1700-factura.pdf', {
      exists: false,
    })
    enqueue(w, 'normal', 'quote-files', 'lead/1701-anexo.pdf')

    const result = await runStorageGc(portsFor(w), { now: AHORA })

    expect(result).toMatchObject({
      considered: 2,
      deleted: 2,
      kept: 0,
      failed: 0,
    })
    expect(result.errors).toEqual([])
    expect(w.queue).toHaveLength(0)
  })

  it('correrla de nuevo con la cola vacía no hace nada', async () => {
    const w = world()
    const result = await runStorageGc(portsFor(w), { now: AHORA })
    expect(result).toEqual({
      considered: 0,
      deleted: 0,
      kept: 0,
      failed: 0,
      errors: [],
    })
    expect(w.removeCalls).toEqual([])
  })

  it('un fallo de la API deja la entrada con su error y no frena a las demás', async () => {
    const w = world()
    enqueue(w, 'rota', 'catalog', 'rota.webp')
    enqueue(w, 'sana', 'catalog', 'sana.webp')
    w.brokenRemove.add('catalog/rota.webp')

    const result = await runStorageGc(portsFor(w), { now: AHORA })

    expect(result).toMatchObject({
      considered: 2,
      deleted: 1,
      kept: 0,
      failed: 1,
    })
    expect(result.errors).toEqual(['catalog/rota.webp: Storage 503'])
    expect(w.objects.has('catalog/sana.webp')).toBe(false)
    // La entrada que falló sigue en la cola, con la cuenta de intentos.
    expect(w.queue.map((e) => ({ id: e.id, attempts: e.attempts }))).toEqual([
      { id: 'rota', attempts: 1 },
    ])
    expect(w.queue[0]?.lastError).toBe('Storage 503')

    // Y la corrida siguiente la vuelve a intentar: cuando la API se recupera,
    // termina sola.
    w.brokenRemove.clear()
    const segunda = await runStorageGc(portsFor(w), { now: AHORA })
    expect(segunda).toMatchObject({ deleted: 1, failed: 0 })
    expect(w.queue).toHaveLength(0)
  })
})
