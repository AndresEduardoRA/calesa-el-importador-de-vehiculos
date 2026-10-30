import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  AUTO_NOTE_SUFFIX,
  readFormulaParams,
  type FormulaParamsBySource,
} from '@/features/configuracion/lib/quote-formula'
import type { ImportSource } from '@/types/database'

/**
 * Una versión de la fórmula tal como la consume el cotizador: el id que se
 * persiste en `quotes.formula_version_id`, el número que se muestra, y los
 * params ya estrechados al tipo de su origen.
 */
export interface FormulaVersionOf<S extends ImportSource> {
  id: string
  version: number
  source: S
  params: FormulaParamsBySource[S]
}

/**
 * Unión DISCRIMINADA por `source`, no `FormulaVersionOf<ImportSource>`: así
 * `if (f.source === 'china')` estrecha `f.params` a `ChinaFormulaParams` sola,
 * y quien consume una versión suelta (la de una cotización que se está
 * editando) no necesita ningún `as`. Es la otra mitad del candado de la trampa
 * 1 — ver el docblock de `toPolizaInputs`.
 */
export type FormulaVersion =
  | FormulaVersionOf<'usa'>
  | FormulaVersionOf<'china'>
  | FormulaVersionOf<'office'>
  | FormulaVersionOf<'dealer'>

/**
 * Las versiones vigentes, una por origen. USA, China y Oficina son obligatorias
 * (sin ellas el cotizador no monta); Compra directa USA es OPCIONAL: si falta
 * su versión (un despliegue del código antes que la migración 20261030120000,
 * o una versión incompleta) la opción aparece deshabilitada y los otros tres
 * siguen funcionando — precedente del 2026-09-17, cuando faltó la v1 de
 * Oficina y se cayó el cotizador entero.
 */
export type PublishedFormulas = {
  [S in Exclude<ImportSource, 'dealer'>]: FormulaVersionOf<S>
} & { dealer: FormulaVersionOf<'dealer'> | null }

const SELECT = 'id, import_source, version, params'

interface Raw {
  id: string
  import_source: string
  version: number | null
  params: unknown
}

function toVersion<S extends ImportSource>(
  source: S,
  row: Raw | undefined,
): FormulaVersionOf<S> | null {
  if (!row || row.version == null) {
    return null
  }
  const params = readFormulaParams(
    source,
    row.params as Record<string, unknown> | null,
  )
  if (!params) {
    return null
  }
  return { id: row.id, version: row.version, source, params }
}

/**
 * Las versiones publicadas (una por origen), para alimentar los valores por
 * defecto del wizard.
 *
 * Devuelve `null` si falta la de USA, China u Oficina, o si a alguna le falta
 * una clave de su origen: las páginas del cotizador ya tienen la tarjeta «No
 * se encontró la configuración de costos» y se reusa. La de Compra directa USA
 * no tumba nada: si falta, `dealer` vuelve `null` (ver `PublishedFormulas`). **No** se completa desde `app_settings`
 * — eso sería volver a atar USA y China a la misma columna.
 */
export async function getPublishedFormulaVersions(): Promise<PublishedFormulas | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('quote_formula_versions')
    .select(SELECT)
    .eq('status', 'published')
    .returns<Raw[]>()

  if (error) {
    console.error('getPublishedFormulaVersions:', error.message)
    return null
  }

  const bySource = new Map((data ?? []).map((r) => [r.import_source, r]))
  const usa = toVersion('usa', bySource.get('usa'))
  const china = toVersion('china', bySource.get('china'))
  const office = toVersion('office', bySource.get('office'))
  const dealer = toVersion('dealer', bySource.get('dealer'))

  if (!usa || !china || !office) {
    console.error(
      'getPublishedFormulaVersions: falta o está incompleta la versión publicada de',
      [!usa && 'usa', !china && 'china', !office && 'office']
        .filter(Boolean)
        .join(', '),
    )
    return null
  }
  if (!dealer) {
    console.error(
      'getPublishedFormulaVersions: falta o está incompleta la versión publicada de dealer; la Compra directa USA queda deshabilitada',
    )
  }
  return { usa, china, office, dealer }
}

/**
 * La versión PUBLICADA de un solo origen, o `null` si no hay una o está
 * incompleta.
 *
 * A diferencia de `getPublishedFormulaVersions()` (las tres a la vez), esta NO
 * falla si a otro origen le falta la suya — la usa el recálculo de precio
 * público (`public-price-actions.ts`), donde justamente uno de los tres casos
 * a soportar es "no hay versión publicada para ESTE origen" sin que eso tumbe
 * a los otros dos (docs/precio-publico.md §6: en producción `office` no tiene
 * ninguna, y eso no puede dejar a USA/China sin precio).
 */
export async function getPublishedFormulaVersion<S extends ImportSource>(
  source: S,
): Promise<FormulaVersionOf<S> | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('quote_formula_versions')
    .select(SELECT)
    .eq('import_source', source)
    .eq('status', 'published')
    .maybeSingle<Raw>()

  return toVersion(source, data ?? undefined)
}

/**
 * Una versión por id, para editar una cotización con **su** fórmula y no con la
 * vigente.
 *
 * A propósito **no filtra por `status`**: la versión con la que se creó una
 * cotización vieja normalmente está `archived`, y ése es justo el caso que hay
 * que poder recuperar. Tampoco filtra por origen: la FK compuesta
 * `quotes_formula_version_fk` ya garantiza que el id guardado en una cotización
 * es de su mismo `import_source`; quien necesite comprobarlo igual (las
 * actions, para dar un mensaje en español) mira el `source` que vuelve acá.
 */
export async function getFormulaVersionById(
  id: string,
): Promise<FormulaVersion | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('quote_formula_versions')
    .select(SELECT)
    .eq('id', id)
    .maybeSingle<Raw>()

  if (!data) {
    return null
  }
  // El `switch` sobre literales y no `toVersion(source, data)` con `source:
  // ImportSource`: sólo así cada rama devuelve el miembro concreto de la unión
  // discriminada, y quien la consume estrecha `params` sin un `as`.
  switch (data.import_source) {
    case 'usa':
      return toVersion('usa', data)
    case 'china':
      return toVersion('china', data)
    case 'office':
      return toVersion('office', data)
    case 'dealer':
      return toVersion('dealer', data)
    default:
      return null
  }
}

/**
 * Valida el `formula_version_id` que mandó el cliente: que exista y que sea de
 * ESTE origen. Devuelve el mensaje de error, o `null` si está bien (o si no
 * viene, que es el caso legítimo de una cotización anterior al versionado).
 *
 * Por qué existe, si la FK compuesta `quotes_formula_version_fk` ya lo impide:
 * para dar un mensaje en español en vez de un error de constraint crudo. El
 * candado real y atómico sigue siendo la base — mismo criterio que el resto del
 * repo, donde TypeScript es UX y Postgres es el candado.
 *
 * Lo que NO hace es caer en silencio a la versión vigente cuando el id no
 * cuadra: eso guardaría una cotización afirmando que salió de una fórmula que
 * no es la que el cliente usó para el preview.
 *
 * NO es una superficie de ataque que valga la pena endurecer más: cualquier
 * asesor ya puede sobrescribir cualquier constante para una sola cotización con
 * el ⚙ del `XCell`, así que aceptar una versión vieja pero real no habilita
 * nada que no se pueda hacer por la puerta de adelante.
 */
// ── Historial completo, para la sección Fórmulas de /configuracion ─────────

export interface FormulaVersionActor {
  id: string
  fullName: string
}

/**
 * Una fila del historial de un origen: borrador, publicada o archivada. A
 * diferencia de `FormulaVersion`, acá `params` NO se estrecha con
 * `readFormulaParams` — una fila legacy/incompleta tiene que poder mostrarse
 * igual en el historial, no desaparecer en silencio como sí es correcto para
 * lo que alimenta el cálculo del wizard.
 */
export interface FormulaVersionHistoryRow {
  id: string
  source: ImportSource
  version: number | null
  status: 'draft' | 'published' | 'archived'
  params: Record<string, number>
  label: string | null
  note: string | null
  sourceVersionId: string | null
  /** Número de la versión de la que salió ésta (borrador o revert), resuelta
   * en memoria contra el resto de filas ya traídas — no hace falta una query
   * aparte porque el historial siempre se trae completo por origen. */
  sourceVersion: number | null
  createdBy: FormulaVersionActor | null
  createdAt: string
  publishedBy: FormulaVersionActor | null
  publishedAt: string | null
  supersededAt: string | null
  /** `note` termina en el sufijo de `autoNote()`: la publicó el ⚙ del
   * cotizador, no un admin escribiendo en la sección Fórmulas de
   * `/configuracion`. */
  isAutoNote: boolean
}

interface HistoryRaw {
  id: string
  import_source: string
  version: number | null
  status: string
  params: unknown
  label: string | null
  note: string | null
  source_version_id: string | null
  created_by: string | null
  created_at: string
  published_by: string | null
  published_at: string | null
  superseded_at: string | null
}

/**
 * Todas las versiones de un origen —borrador, publicada, archivadas—, para
 * el historial de la sección Fórmulas de `/configuracion`. Nada se borra
 * nunca, así que esto crece con el tiempo pero despacio: una fila por
 * publicación o revert.
 *
 * `created_by`/`published_by` NO tienen foreign key a `profiles` (a
 * propósito: ver el comentario de la migración
 * `20260827000000_quote_formula_versions.sql`, mismo motivo que el catálogo
 * RBAC — sobrevivir el `TRUNCATE ... profiles CASCADE` del seed local). Por
 * eso acá no se puede pedir el embed de PostgREST que sí usa
 * `actividad/page.tsx` (`actor:profiles!actor_id(...)`, que depende de esa
 * FK): se resuelve con una segunda query aparte sobre los ids únicos.
 */
export async function getFormulaVersionHistory(
  source: ImportSource,
): Promise<FormulaVersionHistoryRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('quote_formula_versions')
    .select(
      'id, import_source, version, status, params, label, note, source_version_id, created_by, created_at, published_by, published_at, superseded_at',
    )
    .eq('import_source', source)
    .order('version', { ascending: false, nullsFirst: true })
    .order('created_at', { ascending: false })
    .returns<HistoryRaw[]>()

  if (error) {
    console.error('getFormulaVersionHistory:', error.message)
    return []
  }
  const rows = data ?? []

  const versionById = new Map(rows.map((r) => [r.id, r.version]))

  const actorIds = new Set<string>()
  for (const r of rows) {
    if (r.created_by) {
      actorIds.add(r.created_by)
    }
    if (r.published_by) {
      actorIds.add(r.published_by)
    }
  }
  const actorById = new Map<string, string>()
  if (actorIds.size > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', [...actorIds])
      .returns<{ id: string; full_name: string }[]>()
    for (const p of profiles ?? []) {
      actorById.set(p.id, p.full_name)
    }
  }
  const actor = (id: string | null): FormulaVersionActor | null =>
    id ? { id, fullName: actorById.get(id) ?? 'Usuario eliminado' } : null

  return rows.map((r) => ({
    id: r.id,
    source: r.import_source as ImportSource,
    version: r.version,
    status: r.status as FormulaVersionHistoryRow['status'],
    params: (r.params ?? {}) as Record<string, number>,
    label: r.label,
    note: r.note,
    sourceVersionId: r.source_version_id,
    sourceVersion: r.source_version_id
      ? (versionById.get(r.source_version_id) ?? null)
      : null,
    createdBy: actor(r.created_by),
    createdAt: r.created_at,
    publishedBy: actor(r.published_by),
    publishedAt: r.published_at,
    supersededAt: r.superseded_at,
    isAutoNote: r.note?.endsWith(AUTO_NOTE_SUFFIX) ?? false,
  }))
}

export async function checkFormulaVersion(
  id: string | null | undefined,
  source: ImportSource,
): Promise<string | null> {
  if (id == null) {
    return null
  }
  const version = await getFormulaVersionById(id)
  if (!version) {
    return 'La versión de la fórmula con la que se calculó ya no existe. Recargá el cotizador.'
  }
  if (version.source !== source) {
    return `La versión de la fórmula es de ${version.source} y esta cotización es de ${source}.`
  }
  return null
}
