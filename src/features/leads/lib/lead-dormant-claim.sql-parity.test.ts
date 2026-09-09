import { describe, expect, it } from 'vitest'

import {
  functionsMentioning,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * La condición de «lead dormido» se escribe UNA sola vez, en
 * `is_lead_dormant()` (`20260909030000_claim_lead_by_phone.sql`), y
 * `check_lead_phone()` / `acquire_inactive_lead()` la delegan en vez de
 * recalcularla.
 *
 * POR QUÉ EXISTE ESTE ARCHIVO. Antes de esta migración la regla de 3 meses
 * vivía sólo inline dentro de `acquire_inactive_lead()`. Si
 * `check_lead_phone()` hubiera necesitado la misma condición (para el
 * booleano `reclaimable`) escribiéndola por su cuenta, las dos copias podrían
 * divergir con el tiempo: el asesor vería un CTA "reclamar" en el formulario
 * que `claim_lead_by_phone()` después rechaza. Este archivo prueba, contra el
 * catálogo real, que eso es estructuralmente imposible: sólo hay una función
 * que conoce el intervalo, y sólo dos que la llaman.
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json` — ver la cabecera de
 * `test/sql-parity/catalog.ts`.
 */

describe('is_lead_dormant() es la única fuente de la regla de 3 meses', () => {
  it('el cuerpo compara follow_ups.happened_at con fallback a leads.created_at', () => {
    const { src } = sqlFunction('is_lead_dormant')
    expect(src).toMatch(/follow_ups/)
    expect(src).toMatch(/happened_at/)
    expect(src).toMatch(/deleted_at\s+is\s+null/)
    expect(src).toMatch(/coalesce\(/)
    expect(src).toMatch(/created_at/)
    expect(src).toMatch(/interval\s+'3 months'/)
  })

  it("el literal interval '3 months' aparece en UNA sola función de public", () => {
    // Es la forma más directa de decir «la regla se escribe una vez». Una
    // segunda función con este intervalo en el cuerpo es, por definición, una
    // segunda copia de "dormido" — aunque coincida hoy.
    expect(functionsMentioning("interval '3 months'")).toEqual([
      'is_lead_dormant',
    ])
  })

  it('check_lead_phone() y acquire_inactive_lead() DELEGAN, y son las únicas que lo hacen', () => {
    // Exactamente las dos, ni más ni menos: un tercer llamante sería una
    // superficie nueva a auditar, y ausencia de alguna de las dos sería la
    // regresión que este archivo existe para cazar.
    expect(functionsMentioning('is_lead_dormant')).toEqual([
      'acquire_inactive_lead',
      'check_lead_phone',
    ])
  })
})

describe('check_lead_phone(): reclaimable no miente sobre lo que acquire_inactive_lead aceptaría', () => {
  it('la rama fuera de alcance calcula reclaimable con is_lead_dormant() y el chequeo de creador, no sólo dormancia', () => {
    // Si el llamante es el creador original pero perdió su acceso activo
    // (p. ej. se lo transfirieron y le revocaron la fila de lead_advisors),
    // can_access_lead() ya da false -- cae en esta rama -- pero
    // acquire_inactive_lead() lo rechaza igual por ser el creador. Sin este
    // chequeo acá también, reclaimable mentiría en ese caso puntual.
    const { src } = sqlFunction('check_lead_phone')
    const branch = src.match(
      /if not public\.can_access_lead\([\s\S]*?end if;/,
    )?.[0]
    if (branch == null) {
      throw new Error(
        'No se encontró la rama `if not public.can_access_lead(...)` en check_lead_phone. ¿Cambió la forma de la función?',
      )
    }
    expect(branch).toMatch(/'reclaimable'/)
    expect(branch).toMatch(/created_by\s*<>\s*v_caller_p\.id/)
    expect(branch).toMatch(/public\.is_lead_dormant\(/)
  })

  it('el techo de 5 por 24h NO entra en reclaimable — es estado del llamante, no del lead', () => {
    const { src } = sqlFunction('check_lead_phone')
    expect(src).not.toMatch(/acquisitions_last_24h|c_max_per_day|lead_advisors/)
  })
})

describe('claim_lead_by_phone(): resuelve el teléfono y delega, no reimplementa', () => {
  it('resuelve el id server-side (nunca recibe p_lead_id) y delega en acquire_inactive_lead()', () => {
    const { args, src } = sqlFunction('claim_lead_by_phone')
    expect(args).toBe('p_phone text')
    expect(src).toMatch(/primary_phone/)
    expect(src).toMatch(/deleted_at\s+is\s+null/)
    expect(src).toMatch(/public\.acquire_inactive_lead\(/)
  })

  it('no reimplementa ningún guardarraíl de acquire_inactive_lead (creador, acceso vigente, dormancia)', () => {
    const { src } = sqlFunction('claim_lead_by_phone')
    expect(src).not.toMatch(/lead_advisors/)
    expect(src).not.toMatch(/interval '3 months'/)
    expect(src).not.toMatch(/created_by/)
  })
})
