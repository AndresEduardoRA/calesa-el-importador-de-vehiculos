import { describe, expect, it } from 'vitest'

import { sqlFunction, sqlTrigger, trashProbe } from './catalog'

/**
 * Papelera, §5: las columnas de la papelera son de mantenimiento, no de
 * contenido. Marcar o restaurar una cotización no pasa por el gate de rol de
 * las finales, no deja revisión, no pisa `updated_at`; marcar un vehículo no
 * deja `vehicle_updated`. Se ignora por QUÉ cambió, no por QUIÉN lo cambia.
 *
 * Por qué importa ya en la etapa 3a: la etapa 6 corre como migración, sin
 * `auth.uid()`, y marca cotizaciones finales. Sin esto aborta en la primera
 * (el mismo aborto que frenó el backfill de plantillas).
 *
 * Dos capas: el texto (cada cuerpo nombra las tres columnas, y cada trigger
 * sigue apuntando a su función) y el comportamiento (la sonda marca una final
 * sin `auth.uid()` y mide qué pasó).
 *
 * No necesita una base levantada: ver la cabecera de `catalog.ts`.
 */

const TRASH_COLUMNS = ['deleted_at', 'deleted_by', 'trash_batch_id'] as const

describe('§5 — los triggers ignoran la papelera', () => {
  it.each([
    'enforce_final_quote_edit',
    'log_quote_revision',
    'quotes_set_updated_at',
    'log_vehicle_changes',
  ])('%s nombra las tres columnas de la papelera como literal', (fn) => {
    // Como literal ('deleted_at'), no como palabra suelta: un CREATE OR
    // REPLACE que reescriba la lista v_ignored sin ellas —la trampa que
    // 20260917110000 documentó con web_article_categories— no se salva porque
    // un comentario siga nombrándolas.
    const { src } = sqlFunction(fn)
    const missing = TRASH_COLUMNS.filter((col) => !src.includes(`'${col}'`))
    expect(missing).toEqual([])
  })

  it('trg_quotes_upd usa quotes_set_updated_at, no la set_updated_at genérica', () => {
    expect(sqlTrigger('trg_quotes_upd')).toEqual({
      table: 'quotes',
      timing: 'BEFORE',
      events: ['UPDATE'],
      execFunction: 'quotes_set_updated_at',
      enabled: true,
    })
  })

  it.each([
    [
      'trg_quotes_enforce_final',
      'quotes',
      'BEFORE',
      'enforce_final_quote_edit',
    ],
    ['trg_quote_revisions', 'quotes', 'AFTER', 'log_quote_revision'],
    ['trg_log_vehicles', 'vehicles', 'AFTER', 'log_vehicle_changes'],
  ])(
    '%s sigue disparando la función que sabe ignorar la papelera',
    (name, table, timing, execFunction) => {
      expect(sqlTrigger(name)).toMatchObject({
        table,
        timing,
        execFunction,
        enabled: true,
      })
      expect(sqlTrigger(name).events).toContain('UPDATE')
    },
  )

  it('marcar una final sin auth.uid() pasa el gate, sin revisión, sin tocar updated_at ni dejar vehicle_updated (sonda)', () => {
    expect(trashProbe().triggers).toEqual({
      finalQuoteTrashedWithoutUser: true,
      quoteRevisionWritten: false,
      quoteUpdatedAtTouched: false,
      vehicleUpdatedLogged: false,
    })
  })
})

describe('§1.2 — la revalidación del sitio se sigue disparando al mandar a la papelera', () => {
  // Mandar a la papelera es un UPDATE. Este trigger es lo que hace que el
  // sitio tire su caché y vuelva a consultar web.vehiculos — y la Red 1 es la
  // que garantiza que esa consulta devuelva la ausencia.
  it.each([
    ['trg_vehicles_revalidate', 'vehicles'],
    ['trg_catalog_vehicles_revalidate', 'catalog_vehicles'],
    ['trg_office_vehicles_revalidate', 'office_vehicles'],
  ])('%s: AFTER UPDATE, habilitado', (name, table) => {
    expect(sqlTrigger(name)).toMatchObject({
      table,
      timing: 'AFTER',
      execFunction: 'notify_web_content_revalidate',
      enabled: true,
    })
    expect(sqlTrigger(name).events).toContain('UPDATE')
  })
})
