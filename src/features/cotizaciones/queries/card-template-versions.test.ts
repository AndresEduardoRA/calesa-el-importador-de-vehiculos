import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import {
  getPublishedCardTemplateVersionId,
  resolveCardTemplate,
} from './card-template-versions'
import { OFFICE_CARD_TEMPLATE_V1 } from '@/features/cotizaciones/lib/card-templates/seed/office'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'

/**
 * `resolveCardTemplate`/`getPublishedCardTemplateVersionId` no tocan
 * `@/lib/supabase/server` ni `@/lib/supabase/client` (por eso son
 * bundleables de los dos lados — ver el docstring del archivo), así que un
 * cliente falso mínimo alcanza: no hace falta Supabase local ni docker.
 */

interface FakeRow {
  id: string
  import_source: string
  version: number | null
  status: string
  definition: unknown
}

function fakeSupabase(
  rows: FakeRow[],
  opts?: { errorMessage?: string },
): SupabaseClient<Database> {
  const from = (_table: string) => ({
    select: (_cols: string) => {
      const filters: Record<string, unknown> = {}
      const builder = {
        eq(col: string, val: unknown) {
          filters[col] = val
          return builder
        },
        async maybeSingle() {
          if (opts?.errorMessage) {
            return { data: null, error: { message: opts.errorMessage } }
          }
          const match = rows.find((r) =>
            Object.entries(filters).every(
              ([k, v]) => (r as unknown as Record<string, unknown>)[k] === v,
            ),
          )
          return { data: match ?? null, error: null }
        },
      }
      return builder
    },
  })
  return { from } as unknown as SupabaseClient<Database>
}

/** v1, sola en su tabla — el caso "no hay más versiones todavía". */
const V1_PUBLISHED_ALONE: FakeRow = {
  id: 'v1-office',
  import_source: 'office',
  version: 1,
  status: 'published',
  definition: OFFICE_CARD_TEMPLATE_V1,
}

/**
 * v1 archivada + v2 publicada — sólo una fila `published` por origen a la
 * vez (constraint real `qctv_one_published_uq`), como quedaría la tabla justo
 * después de publicar una v2.
 */
const V1_ARCHIVED: FakeRow = {
  id: 'v1-office',
  import_source: 'office',
  version: 1,
  status: 'archived',
  definition: OFFICE_CARD_TEMPLATE_V1,
}

const V2_PUBLISHED: FakeRow = {
  id: 'v2-office',
  import_source: 'office',
  version: 2,
  status: 'published',
  definition: {
    ...OFFICE_CARD_TEMPLATE_V1,
    header: [], // definición distinta, sigue siendo válida (header vacío no rompe la simulación de grilla: no hay filas)
  } satisfies QuoteCardDefinition,
}

describe('resolveCardTemplate', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    errorSpy.mockRestore()
  })

  it('card_template_version_id nulo resuelve a la v1 del origen, no a la publicada', async () => {
    // Publicada hoy es v2 — si el fallback cayera ahí, una cotización vieja
    // cambiaría de aspecto el día que se publica una v2 (§6.3, el punto
    // entero de "fallback en lectura, no la publicada de hoy"). La v1 vive
    // ARCHIVADA (así queda tras publicar v2) y el fallback la tiene que
    // encontrar igual: no filtra por status, filtra por `version = 1`.
    const supabase = fakeSupabase([V1_ARCHIVED, V2_PUBLISHED])
    const resolved = await resolveCardTemplate(supabase, {
      import_source: 'office',
      card_template_version_id: null,
    })
    expect(resolved).toEqual(OFFICE_CARD_TEMPLATE_V1)
    expect(resolved).not.toEqual(V2_PUBLISHED.definition)
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('una plantilla ARCHIVADA sigue renderizando con ESA, no con la publicada vigente', async () => {
    // Caso no feliz explícito del enunciado: la cotización apunta a una
    // versión que ya fue archivada (superada por V2_PUBLISHED). El fallback
    // no filtra por status — tiene que devolver la archivada tal cual.
    const supabase = fakeSupabase([V1_ARCHIVED, V2_PUBLISHED])
    const resolved = await resolveCardTemplate(supabase, {
      import_source: 'office',
      card_template_version_id: 'v1-office',
    })
    expect(resolved).toEqual(OFFICE_CARD_TEMPLATE_V1)
    expect(resolved).not.toEqual(V2_PUBLISHED.definition)
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('id inexistente cae al fallback (null) y loguea', async () => {
    const supabase = fakeSupabase([V1_PUBLISHED_ALONE])
    const resolved = await resolveCardTemplate(supabase, {
      import_source: 'office',
      card_template_version_id: 'no-existe',
    })
    expect(resolved).toBeNull()
    expect(errorSpy).toHaveBeenCalled()
  })

  it('tabla vacía/inalcanzable (error de Postgres) cae al fallback y loguea', async () => {
    const supabase = fakeSupabase([], { errorMessage: 'conexión rota' })
    const resolved = await resolveCardTemplate(supabase, {
      import_source: 'china',
      card_template_version_id: null,
    })
    expect(resolved).toBeNull()
    expect(errorSpy).toHaveBeenCalled()
  })

  it('definición que no valida cae al fallback y loguea', async () => {
    const invalid: FakeRow = {
      id: 'bad',
      import_source: 'office',
      version: 1,
      status: 'published',
      definition: { ...OFFICE_CARD_TEMPLATE_V1, schema: 2 },
    }
    const supabase = fakeSupabase([invalid])
    const resolved = await resolveCardTemplate(supabase, {
      import_source: 'office',
      card_template_version_id: 'bad',
    })
    expect(resolved).toBeNull()
    expect(errorSpy).toHaveBeenCalled()
  })

  it('origen de la fila distinto del esperado cae al fallback y loguea', async () => {
    const wrongSource: FakeRow = { ...V1_PUBLISHED_ALONE, id: 'mismatch' }
    const supabase = fakeSupabase([wrongSource])
    const resolved = await resolveCardTemplate(supabase, {
      import_source: 'usa',
      card_template_version_id: 'mismatch',
    })
    expect(resolved).toBeNull()
    expect(errorSpy).toHaveBeenCalled()
  })
})

describe('getPublishedCardTemplateVersionId', () => {
  it('devuelve el id de la publicada del origen', async () => {
    const supabase = fakeSupabase([V1_ARCHIVED, V2_PUBLISHED])
    const id = await getPublishedCardTemplateVersionId(supabase, 'office')
    expect(id).toBe('v2-office')
  })

  it('sin publicada (tabla vacía) devuelve null sin lanzar', async () => {
    const supabase = fakeSupabase([])
    const id = await getPublishedCardTemplateVersionId(supabase, 'china')
    expect(id).toBeNull()
  })

  it('error de Postgres devuelve null sin lanzar — guardar la cotización no puede depender de esto', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const supabase = fakeSupabase([], { errorMessage: 'inalcanzable' })
    const id = await getPublishedCardTemplateVersionId(supabase, 'usa')
    expect(id).toBeNull()
    errorSpy.mockRestore()
  })
})
