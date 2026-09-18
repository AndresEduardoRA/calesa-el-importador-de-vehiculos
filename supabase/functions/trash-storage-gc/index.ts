import { createClient } from 'jsr:@supabase/supabase-js@2'
import {
  runStorageGc,
  STORAGE_GC_DEFAULT_LIMIT,
  type StorageGcEntry,
  type StorageGcPorts,
} from './gc.ts'

/**
 * `trash-storage-gc` — fase B de la purga de la papelera
 * (docs/papelera-vehiculos.md §6.1). Hermana de `avatar-gc`: la verdad está
 * en las filas (la fase A ya las borró y dejó las rutas en
 * `storage_gc_queue`), y el barrido de objetos es posterior, idempotente y
 * tolerante.
 *
 * Este archivo es SÓLO el envoltorio de Deno: entorno, cliente y HTTP. La
 * decisión de qué se borra —y la garantía de que un objeto compartido no se
 * borra— vive en `gc.ts`, que `pnpm test` ejercita.
 *
 * La dispara `public.trash_storage_gc_dispatch()` desde el job de pg_cron
 * `papelera-storage-gc`, CREADO INACTIVO en `20260918160000`.
 */

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)

const ports: StorageGcPorts = {
  async due(cutoffIso, limit) {
    const { data, error } = await supabase
      .from('storage_gc_queue')
      .select('id, bucket, path')
      .lte('created_at', cutoffIso)
      .order('created_at', { ascending: true })
      .limit(limit)
    if (error) {
      throw new Error(error.message)
    }
    return (data ?? []) as StorageGcEntry[]
  },

  async refcount(bucket, path) {
    const { data, error } = await supabase.rpc('storage_object_refcount', {
      p_bucket: bucket,
      p_path: path,
    })
    if (error) {
      throw new Error(error.message)
    }
    // Sin `?? 0`: un refcount que no vuelve es un desconocido, y desconocido
    // no puede significar «no lo referencia nadie».
    if (typeof data !== 'number') {
      throw new Error(
        `storage_object_refcount devolvió ${JSON.stringify(data)}`,
      )
    }
    return data
  },

  async remove(bucket, path) {
    // Borrar un objeto que ya no existe NO es error en la API de Storage: la
    // idempotencia de la que depende «volver a correrla termina el trabajo».
    const { error } = await supabase.storage.from(bucket).remove([path])
    if (error) {
      throw new Error(error.message)
    }
  },

  async dequeue(id) {
    const { error } = await supabase
      .from('storage_gc_queue')
      .delete()
      .eq('id', id)
    if (error) {
      throw new Error(error.message)
    }
  },

  async fail(id, message) {
    const { data } = await supabase
      .from('storage_gc_queue')
      .select('attempts')
      .eq('id', id)
      .maybeSingle()
    await supabase
      .from('storage_gc_queue')
      .update({
        attempts: ((data?.attempts as number | undefined) ?? 0) + 1,
        last_error: message.slice(0, 500),
      })
      .eq('id', id)
  },
}

Deno.serve(async (req: Request) => {
  let limit = STORAGE_GC_DEFAULT_LIMIT
  try {
    const body = await req.json()
    if (typeof body?.limit === 'number' && body.limit > 0) {
      limit = Math.floor(body.limit)
    }
  } catch {
    // Sin cuerpo (el cron manda `{}`): los valores por defecto.
  }

  try {
    const result = await runStorageGc(ports, { limit })
    return json(result, result.failed > 0 ? 207 : 200)
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : String(error) },
      500,
    )
  }
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}
