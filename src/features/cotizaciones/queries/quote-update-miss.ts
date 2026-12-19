import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

/**
 * Por qué un UPDATE de `quotes` volvió con CERO filas y sin error. PostgREST
 * no distingue los dos casos, y el mensaje de siempre («no tenés permiso»)
 * pasó a mentir en uno de ellos:
 *
 *   - La fila se ve pero la policy «quotes: editar» no la deja escribir (un
 *     asesor que no es el autor) → falta de permiso.
 *   - La fila ya no se ve: la borraron, o se fue a la papelera con su vehículo
 *     mientras el editor estaba abierto (la RESTRICTIVE «quotes: fuera de la
 *     papelera» la esconde, `docs/DECISIONES.md` › «Vehículos, catálogo y papelera»).
 *
 * La lectura sólo corre en el camino de error: el guardado normal no paga
 * nada.
 */
export async function quoteUpdateMissReason(
  supabase: SupabaseClient<Database>,
  id: string,
): Promise<string> {
  const { data } = await supabase
    .from('quotes')
    .select('id')
    .eq('id', id)
    .maybeSingle()
  return data != null
    ? 'No tenés permiso para editar esta cotización.'
    : 'La cotización ya no existe o está en la papelera.'
}
