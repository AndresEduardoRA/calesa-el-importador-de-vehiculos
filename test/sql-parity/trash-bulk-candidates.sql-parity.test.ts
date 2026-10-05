import { describe, expect, it } from 'vitest'

import { trashBulkCandidatesProbe } from './catalog'

/**
 * Candidatos de borrado por lotes (docs/papelera-vehiculos.md §9, etapa 8),
 * fijados contra el comportamiento real de `trash_bulk_candidates`.
 *
 * El caso que importa es el de la consigna: un vehículo que cumple TODOS los
 * criterios de su origen MENOS UNO no es candidato. Un `OR` mal puesto en
 * cualquiera de estos `AND` propondría inventario vivo para el borrado — así
 * que hay un test por cada criterio numerado de cada origen (U1..U8, C1..C6,
 * O1..O6), apagándolo de a uno (ver la cabecera de `trash-bulk-candidates-probe.ts`
 * para cómo se fabrica cada caso).
 *
 * No necesita una base levantada: ver la cabecera de `catalog.ts`.
 */

const probe = trashBulkCandidatesProbe()

describe('§9.1 USA — cumplir todos los criterios menos uno excluye', () => {
  it('el candidato que cumple los ocho aparece', () => {
    expect(probe.usa.baselineIncluded).toBe(true)
  })

  const CASES: Record<string, string> = {
    u1: 'U1 — subasta no terminada hace más de 45 días',
    u2: 'U2 — cargado hace menos de 60 días',
    u3: 'U3 — ya entró a una fase de logística',
    u4: 'U4 — tiene un cliente vinculado',
    u5: 'U5 — tiene un pago vivo',
    u6: 'U6 — tiene una cotización final',
    u7: 'U7 — tiene huella logística (referencia de embarque, en curso)',
    u8b: 'U8 — tiene un seguimiento reciente',
  }
  for (const [code, label] of Object.entries(CASES)) {
    it(`${label} → NO es candidato`, () => {
      expect(probe.usa.criteria[code], code).toBe(true)
    })
  }

  it('U7 cuenta la referencia de vehicle_transport con el vehículo en curso, no la tabla congelada de embarques (20261005190000)', () => {
    // Lo que NO es huella y por eso SIGUE siendo candidato: una fila activa de la tabla
    // congelada sin referencia, una referencia en blanco y una referencia con el vehículo
    // en una fase final.
    expect(probe.usa.u7Controls).toEqual({
      frozenOnlyStillCandidate: true,
      blankReferenceStillCandidate: true,
      finalPhaseStillCandidate: true,
    })
  })

  it('auction_end_at NULL nunca es candidato, aunque todo lo demás encaje (el miedo concreto del diseño)', () => {
    expect(probe.nullAuctionExcluded).toBe(true)
  })
})

describe('§9.2 China — cumplir todos los criterios menos uno excluye', () => {
  it('el modelo que cumple los seis aparece', () => {
    expect(probe.china.baselineIncluded).toBe(true)
  })

  const CASES: Record<string, string> = {
    c1: 'C1 — is_active = true (un modelo activo nunca es candidato)',
    c2: 'C2 — is_public = true',
    c3: 'C3 — tiene una cotización final',
    c4: 'C4 — tiene una cotización creada hace menos de 180 días',
    c5: 'C5 — tiene un contacto web reciente',
    c6: 'C6 — cargado hace menos de 180 días',
  }
  for (const [code, label] of Object.entries(CASES)) {
    it(`${label} → NO es candidato`, () => {
      expect(probe.china.criteria[code], code).toBe(true)
    })
  }
})

describe('§9.3 Oficina — cumplir todos los criterios menos uno excluye', () => {
  it('la unidad que cumple los seis aparece', () => {
    expect(probe.oficina.baselineIncluded).toBe(true)
  })

  const CASES: Record<string, string> = {
    o1: 'O1 — status distinto de withdrawn (available/reserved/sold nunca)',
    o2: 'O2 — is_active = true',
    o3: 'O3 — tiene reserved_for_lead_id',
    o4: 'O4 — tiene una cotización final',
    o5: 'O5 — updated_at hace menos de 90 días',
    o6: 'O6 — tiene un contacto web reciente',
  }
  for (const [code, label] of Object.entries(CASES)) {
    it(`${label} → NO es candidato`, () => {
      expect(probe.oficina.criteria[code], code).toBe(true)
    })
  }
})

describe('Reglas generales de §9, más fuertes que cualquier criterio individual', () => {
  it('lo restaurado hace menos de 90 días no se vuelve a proponer', () => {
    expect(probe.recentlyRestoredExcluded).toBe(true)
  })

  it('más de 200 candidatos se corta en 200 y lo dice', () => {
    expect(probe.truncation.totalMatched).toBeGreaterThan(200)
    expect(probe.truncation.truncated).toBe(true)
    expect(probe.truncation.candidatesLength).toBe(200)
  })

  it('un candidato que otro usuario mandó a la papelera entre armar la lista y confirmar no rompe el lote', () => {
    expect(probe.concurrentTrash.confirmed).toBe(true)
    expect(probe.concurrentTrash.rootsInNewBatch).toBe(2)
    expect(probe.concurrentTrash.otherBatchUntouched).toBe(true)
  })

  it('un asesor no puede pedir candidatos de borrado por lotes (§10)', () => {
    expect(probe.roleRejected).toBe(true)
  })

  it('sin fabricar nada, los tres orígenes devuelven una lista vacía contra el seed', () => {
    expect(probe.emptyOnFreshSeed.usa).toBe(true)
    expect(probe.emptyOnFreshSeed.china).toBe(true)
    expect(probe.emptyOnFreshSeed.oficina).toBe(true)
  })
})
