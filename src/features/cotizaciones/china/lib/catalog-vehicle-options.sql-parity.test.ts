import { describe, expect, it } from 'vitest'

import { sqlFunction } from '../../../../../test/sql-parity/catalog'

import {
  CATALOG_BODY_STYLE_LABEL,
  CATALOG_DRIVETRAIN_LABEL,
  CATALOG_TRANSMISSION_LABEL,
} from './catalog-vehicle-options'

/**
 * `web.vehiculos_china` (supabase/migrations/20260901070000_web_vehiculos_china_specs.sql,
 * hoy dentro del squash) traduce sus enums a español con tres funciones SQL que
 * son, a mano, la misma tabla que los `Record<...,string>` de acá al lado.
 * Postgres no puede importar TypeScript, así que esa duplicación no se puede
 * evitar — lo que este archivo evita es que diverjan en silencio: si un label
 * cambia de un lado y no del otro, o si se agrega/saca una clave de un solo
 * lado, un test cae en rojo señalando exactamente qué clave y en qué lado.
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json`. El cuerpo que se parsea acá es
 * `pg_proc.prosrc`, o sea el `CASE` tal como Postgres lo tiene vigente —
 * antes se leía el `.sql` del disco y se tomaba la última aparición en orden
 * de archivo, que era una reconstrucción a mano de lo mismo. Ver la cabecera
 * de `test/sql-parity/catalog.ts`.
 */

function extractSqlLabelFunction(functionName: string): Record<string, string> {
  const { src } = sqlFunction(functionName)
  const labels: Record<string, string> = {}
  for (const match of src.matchAll(/WHEN\s+'([^']*)'\s+THEN\s+'([^']*)'/g)) {
    const key = match[1]
    const label = match[2]
    if (key != null && label != null) {
      labels[key] = label
    }
  }
  if (Object.keys(labels).length === 0) {
    throw new Error(
      `El cuerpo de public.${functionName} no tiene ningún \`WHEN '...' THEN '...'\`. ¿Dejó de ser un CASE de labels?`,
    )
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
