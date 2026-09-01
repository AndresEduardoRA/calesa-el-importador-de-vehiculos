import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  CATALOG_BODY_STYLE_LABEL,
  CATALOG_DRIVETRAIN_LABEL,
  CATALOG_TRANSMISSION_LABEL,
} from './catalog-vehicle-options'

/**
 * `web.vehiculos_china` (supabase/migrations/20260901070000_web_vehiculos_china_specs.sql)
 * traduce sus enums a español con tres funciones SQL que son, a mano, la
 * misma tabla que los `Record<...,string>` de acá al lado. Postgres no puede
 * importar TypeScript, así que esa duplicación no se puede evitar — lo que
 * este archivo evita es que diverjan en silencio: si un label cambia de un
 * lado y no del otro, o si se agrega/saca una clave de un solo lado, un test
 * cae en rojo señalando exactamente qué clave y en qué lado.
 *
 * No necesita una base de datos levantada: lee los .sql de las migraciones
 * del disco como texto.
 */

const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '../../../../../supabase/migrations',
)

/**
 * Escanea TODAS las migraciones (no solo 20260901070000): si mañana se
 * agrega un valor de enum, lo más probable es que la función de label se
 * actualice en una migración NUEVA (20260901070000 ya corrió; el repo no
 * reescribe migraciones históricas — ver CLAUDE.md). Un test que leyera un
 * único archivo fijo quedaría leyendo una versión vieja de la función y
 * dejaría de detectar el drift justo en el caso que importa. Por eso se toma
 * el cuerpo de la ÚLTIMA aparición, en orden de archivo (= orden cronológico,
 * mismo criterio de nombres que usa todo `supabase/migrations/`), que es la
 * que Postgres deja vigente después de aplicar todo en orden.
 */
function extractSqlLabelFunction(functionName: string): Record<string, string> {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()

  const bodyPattern = new RegExp(
    `CREATE OR REPLACE FUNCTION "public"\\."${functionName}"[\\s\\S]*?AS \\$\\$([\\s\\S]*?)\\$\\$;`,
    'g',
  )

  let lastBody: string | null = null
  for (const file of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    for (const match of sql.matchAll(bodyPattern)) {
      lastBody = match[1] ?? null
    }
  }

  if (lastBody == null) {
    throw new Error(
      `No se encontró "CREATE OR REPLACE FUNCTION public.${functionName}" en ninguna migración de ${MIGRATIONS_DIR}. ¿Se renombró la función o el archivo que la define?`,
    )
  }

  const labels: Record<string, string> = {}
  for (const match of lastBody.matchAll(
    /WHEN\s+'([^']*)'\s+THEN\s+'([^']*)'/g,
  )) {
    const key = match[1]
    const label = match[2]
    if (key != null && label != null) {
      labels[key] = label
    }
  }
  return labels
}

/**
 * Compara 1:1, sin intersección: cada función SQL declara en su propio
 * `COMMENT ON FUNCTION` que su fuente de verdad es un `Record` específico de
 * `catalog-vehicle-options.ts` — no "el enum completo" ni la lista recortada
 * que use algún formulario de otra feature (`vehiculos/lib/form-fields.ts` y
 * `office-vehicle-modal.tsx` recortan `transmission_type` para su propia UI a
 * propósito y no son la fuente de verdad que estas funciones siguen).
 * Ninguna clave de más ni de menos de ningún lado, mismo texto de label para
 * toda clave presente en ambos.
 */
function diffLabelMaps(
  functionName: string,
  sqlLabels: Record<string, string>,
  tsLabels: Record<string, string>,
): string[] {
  const problems: string[] = []
  const allKeys = new Set([...Object.keys(sqlLabels), ...Object.keys(tsLabels)])

  for (const key of allKeys) {
    const sqlLabel = sqlLabels[key]
    const tsLabel = tsLabels[key]
    if (sqlLabel === undefined) {
      problems.push(
        `${functionName}: "${key}" está en catalog-vehicle-options.ts pero falta en el CASE de SQL`,
      )
    } else if (tsLabel === undefined) {
      problems.push(
        `${functionName}: "${key}" está en el CASE de SQL pero falta en catalog-vehicle-options.ts`,
      )
    } else if (sqlLabel !== tsLabel) {
      problems.push(
        `${functionName}: "${key}" tiene labels distintos — SQL: "${sqlLabel}" vs TS: "${tsLabel}"`,
      )
    }
  }

  return problems.sort()
}

describe('labels SQL de web.vehiculos_china en sync con catalog-vehicle-options.ts', () => {
  it('transmission_type_label refleja CATALOG_TRANSMISSION_LABEL', () => {
    const sqlLabels = extractSqlLabelFunction('transmission_type_label')
    expect(
      diffLabelMaps(
        'transmission_type_label',
        sqlLabels,
        CATALOG_TRANSMISSION_LABEL,
      ),
    ).toEqual([])
  })

  it('catalog_drivetrain_label refleja CATALOG_DRIVETRAIN_LABEL', () => {
    const sqlLabels = extractSqlLabelFunction('catalog_drivetrain_label')
    expect(
      diffLabelMaps(
        'catalog_drivetrain_label',
        sqlLabels,
        CATALOG_DRIVETRAIN_LABEL,
      ),
    ).toEqual([])
  })

  it('catalog_body_style_label refleja CATALOG_BODY_STYLE_LABEL', () => {
    const sqlLabels = extractSqlLabelFunction('catalog_body_style_label')
    expect(
      diffLabelMaps(
        'catalog_body_style_label',
        sqlLabels,
        CATALOG_BODY_STYLE_LABEL,
      ),
    ).toEqual([])
  })
})
