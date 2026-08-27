import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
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

/** Las tres versiones vigentes, una por origen. */
export type PublishedFormulas = {
  [S in ImportSource]: FormulaVersionOf<S>
}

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
 * Las tres versiones publicadas (una por origen), para alimentar los valores
 * por defecto del wizard.
 *
 * Devuelve `null` si falta alguna o si a alguna le falta una clave de su
 * origen: las páginas del cotizador ya tienen la tarjeta «No se encontró la
 * configuración de costos» y se reusa. **No** se completa desde `app_settings`
 * — eso sería el mirror que docs/formulas-versionadas.md §5.5 descarta, y
 * volvería a atar USA y China a la misma columna.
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

  if (!usa || !china || !office) {
    console.error(
      'getPublishedFormulaVersions: falta o está incompleta la versión publicada de',
      [!usa && 'usa', !china && 'china', !office && 'office']
        .filter(Boolean)
        .join(', '),
    )
    return null
  }
  return { usa, china, office }
}

/**
 * Una versión por id, para editar una cotización con **su** fórmula y no con la
 * vigente (docs/formulas-versionadas.md §4.2).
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
