import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { restrictiveTrashChildren } from './manifest'

/**
 * `scripts/papelera-etapa0-medicion.sql` sólo medía seis de los diez hijos
 * con RESTRICTIVE propia (docs/DECISIONES.md, entrada del 2026-09-18: el
 * primer intento de aplicar `20260918130000_papelera_lectores_hijos.sql`
 * abortó en producción por dos de los cuatro que faltaban). No corre contra
 * una base — es un script de Studio, no una migración — así que la única red
 * posible es de texto: que la consulta siga nombrando cada hijo que
 * `TRASH_FOREIGN_KEYS` clasifica como `restrictiva`. Agregar un hijo nuevo ahí
 * sin sumarlo acá es exactamente el agujero que causó el aborto.
 */

const SCRIPT_PATH = path.resolve(
  import.meta.dirname,
  '../../scripts/papelera-etapa0-medicion.sql',
)

describe('scripts/papelera-etapa0-medicion.sql mide los once hijos de la papelera', () => {
  const sql = fs.readFileSync(SCRIPT_PATH, 'utf8').toLowerCase()

  it.each(restrictiveTrashChildren())(
    '$table (RESTRICTIVE "$policy") aparece en la medición',
    ({ table }) => {
      expect(
        sql.includes(`public.${table}`),
        `scripts/papelera-etapa0-medicion.sql no menciona public.${table}. Sumale una columna de conteo (ver las demás en la misma consulta) — si no, la próxima vez que la 3b (o una etapa parecida) se vuelva a medir contra producción, este hijo queda afuera otra vez.`,
      ).toBe(true)
    },
  )
})
