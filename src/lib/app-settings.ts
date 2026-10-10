import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { AppSettings } from '@/types/database'

/**
 * La fila única `app_settings` (`id = 1`), leída UNA vez por request.
 *
 * Es el lector del que derivan todos los lectores de servidor del dominio
 * (tipo de cambio, política de demora, defaults de presentación, TTL de
 * «visto», ajustes del cotizador…): antes cada uno hacía su propio `select`
 * sobre la misma fila y una página llegaba a leerla cuatro veces. Vive en
 * `src/lib` y no en `configuracion` porque lo consume también
 * `@/lib/visited-queries`, y `lib` no depende de features.
 *
 * Devuelve el resultado crudo (`data`/`error`) y no decide qué hacer si
 * falla: cada derivado conserva el default o el error que tenía con su
 * lectura propia.
 *
 * `cache()` dura lo que dura el render del request: no es un caché entre
 * requests. **Una action que escribe `app_settings` y la relee después en la
 * misma llamada NO usa este lector** (vería la fila anterior a su escritura):
 * lee con su propio cliente.
 */
export const getAppSettingsRow = cache(async () => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('app_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle<AppSettings>()
  return { data, error }
})
