import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { parseDoc } from '../lib/doc'
import type { ShareTemplate } from '../types'

/**
 * Trae lo que RLS deja ver (propias + compartidas), sin acotar visibilidad en
 * TypeScript — mismo criterio que `contactos/queries/empresas.ts`, esa acotación
 * es responsabilidad de la policy, no de la query.
 *
 * `doc` vuelve de Supabase como objeto (columna `jsonb`), pero `parseDoc`
 * espera un string — se reusa tal cual via `JSON.stringify` en vez de
 * reescribir esa validación para un input ya parseado. Una fila cuyo `doc` no
 * pasa `parseDoc` (versión vieja/corrupta) se descarta en silencio en vez de
 * romper el listado entero.
 */
export async function listTemplates(): Promise<ShareTemplate[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('share_templates')
    .select('*')
    .order('updated_at', { ascending: false })
  if (error) {
    throw error
  }

  const templates: ShareTemplate[] = []
  for (const row of data ?? []) {
    const doc = parseDoc(JSON.stringify(row.doc))
    if (!doc) {
      continue
    }
    templates.push({
      id: row.id,
      name: row.name,
      doc,
      thumbnail: row.thumbnail,
      visibility: row.visibility as ShareTemplate['visibility'],
      ownerId: row.owner_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })
  }
  return templates
}
