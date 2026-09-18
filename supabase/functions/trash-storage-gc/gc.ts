/**
 * El barrido de objetos de la purga — fase B (docs/papelera-vehiculos.md
 * §6.1), sin nada de Deno adentro.
 *
 * POR QUÉ ESTÁ SEPARADO DE `index.ts`. `index.ts` es el envoltorio: lee las
 * variables de entorno, arma el cliente de Supabase y sirve el HTTP. Todo eso
 * sólo corre en Deno y no se puede ejercitar desde `pnpm test`. Lo que sí hay
 * que poder probar —y probar en los casos que NO son felices— es la decisión
 * de qué se borra y qué no, y la tolerancia a una corrida que se muere por la
 * mitad. Eso vive acá, detrás de una interfaz de puertos
 * (`StorageGcPorts`), y `test/storage-gc/trash-storage-gc.test.ts` lo corre
 * contra puertos falsos.
 *
 * LAS DOS REGLAS QUE NO SE NEGOCIAN
 *
 * 1. **El refcount manda.** Antes de borrar un objeto se vuelve a contar
 *    cuántas filas lo referencian (`storage_object_refcount`, el mapa único
 *    del §4.2). Si alguna lo referencia todavía —otro vehículo vivo que subió
 *    la misma foto, un lote de la papelera que puede restaurarse, una subida
 *    de hace un rato—, la entrada se saca de la cola SIN tocar el archivo. Es
 *    la consecuencia directa de `uploadImageByHash`, que nombra los objetos
 *    por hash de contenido: dos registros pueden compartir un objeto, y
 *    borrarlo rompe la ficha del otro.
 * 2. **Todo paso es idempotente.** Borrar un objeto que ya no existe es un
 *    no-op en la API de Storage; sacar una entrada que ya no está tampoco
 *    hace nada. Por eso una corrida que muere después de borrar la mitad de
 *    los objetos se arregla sola: la siguiente termina el trabajo y las
 *    entradas ya procesadas simplemente no están.
 *
 * LA GRACIA DE UNA HORA (§4.2, «riesgo residual»). Entre que se cuenta 0 y se
 * borra, una subida del mismo contenido puede recibir el 409 («ya existe») y
 * la fila que la referencia llegar después del borrado. Es la misma carrera
 * que `cleanupOrphan*` tiene desde siempre. Procesar sólo entradas con más de
 * una hora en la cola la achica; cerrarla exige tocar `uploadImageByHash` y
 * queda fuera (§13).
 *
 * DE A UNA ENTRADA POR VEZ, no en lote: así una caída deja a lo sumo UNA
 * entrada en el estado ambiguo «objeto borrado, entrada todavía en la cola» —
 * y ese estado también es inofensivo, porque el borrado repetido es un no-op.
 */

/** Una hora, §4.2: margen para una subida concurrente del mismo contenido. */
export const STORAGE_GC_GRACE_MS = 60 * 60 * 1000

/** Cuántas entradas procesa una corrida. Cota, no plazo: lo que sobra espera. */
export const STORAGE_GC_DEFAULT_LIMIT = 500

export interface StorageGcEntry {
  id: string
  bucket: string
  path: string
}

/**
 * Lo que el barrido necesita del mundo. `index.ts` los implementa contra
 * Supabase; el test, contra objetos en memoria.
 */
export interface StorageGcPorts {
  /** Entradas de `storage_gc_queue` creadas antes de `cutoffIso`, más viejas primero. */
  due(cutoffIso: string, limit: number): Promise<StorageGcEntry[]>
  /** `public.storage_object_refcount(bucket, path)`. */
  refcount(bucket: string, path: string): Promise<number>
  /** Borra el objeto por la API de Storage. Borrar lo que no existe es un no-op. */
  remove(bucket: string, path: string): Promise<void>
  /** Saca la entrada de la cola. */
  dequeue(id: string): Promise<void>
  /** `attempts + 1` y `last_error`: la entrada queda para la próxima corrida. */
  fail(id: string, message: string): Promise<void>
}

export interface StorageGcResult {
  /** Entradas que la corrida miró (las que pasaron la gracia, hasta `limit`). */
  considered: number
  /** Objetos borrados de verdad. */
  deleted: number
  /** Entradas sacadas de la cola SIN borrar: alguien más referencia el objeto. */
  kept: number
  /** Entradas que quedaron en la cola con un error. */
  failed: number
  errors: string[]
}

export interface StorageGcOptions {
  /** Ahora, en ms. Parametrizado para poder probar la gracia sin esperar. */
  now?: number
  limit?: number
  graceMs?: number
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Procesa la cola. Nunca levanta por una entrada: un objeto que la API se
 * niega a borrar deja `attempts + 1` y `last_error` en su fila y no frena a
 * las demás.
 */
export async function runStorageGc(
  ports: StorageGcPorts,
  options: StorageGcOptions = {},
): Promise<StorageGcResult> {
  const now = options.now ?? Date.now()
  const graceMs = options.graceMs ?? STORAGE_GC_GRACE_MS
  const limit = options.limit ?? STORAGE_GC_DEFAULT_LIMIT
  const cutoffIso = new Date(now - graceMs).toISOString()

  const entries = await ports.due(cutoffIso, limit)
  const result: StorageGcResult = {
    considered: entries.length,
    deleted: 0,
    kept: 0,
    failed: 0,
    errors: [],
  }

  for (const entry of entries) {
    try {
      // El recuento va JUSTO antes del borrado, no cuando se encoló: entre el
      // encolado y ahora alguien pudo restaurar un lote o subir la misma foto.
      const refs = await ports.refcount(entry.bucket, entry.path)
      if (refs > 0) {
        await ports.dequeue(entry.id)
        result.kept += 1
        continue
      }
      await ports.remove(entry.bucket, entry.path)
      await ports.dequeue(entry.id)
      result.deleted += 1
    } catch (error) {
      const message = errorMessage(error)
      result.failed += 1
      result.errors.push(`${entry.bucket}/${entry.path}: ${message}`)
      try {
        await ports.fail(entry.id, message)
      } catch {
        // Si ni siquiera se puede anotar el error, la entrada queda igual en
        // la cola: la próxima corrida la vuelve a intentar. No hay nada que
        // reparar y no hay por qué tumbar el resto del barrido.
      }
    }
  }

  return result
}
