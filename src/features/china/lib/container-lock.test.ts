import { describe, expect, it } from 'vitest'
import type { ChinaState, ContainerLockedUnit } from '../types'
import {
  containerLockNotice,
  describeLockedUnits,
  lockedContainerUnits,
  unitContainerWindow,
} from './container-lock'

/**
 * H9 (docs/auditoria-coherencia.md): lo que las pantallas de China anticipan de la marca de fase
 * «Se puede asignar contenedor». La regla la hace cumplir la base; acá se fija que la pantalla la
 * lee de la FILA DE LA FASE y que nombra lo mismo que el mensaje de `set_china_container_transport`.
 */

function state(
  id: string,
  name: string,
  over: Partial<ChinaState> = {},
): ChinaState {
  return {
    id,
    name,
    color: '#888888',
    isInitial: false,
    isFinal: false,
    isActive: true,
    sortOrder: 0,
    allowsContainerAssignment: true,
    ...over,
  }
}

const PAGADO = state('s-pag', 'Pagado', {
  isInitial: true,
  allowsContainerAssignment: false,
})
const EMBARCADO = state('s-emb', 'Embarcado')
const ENTREGADO = state('s-ent', 'Entregado', {
  isFinal: true,
  allowsContainerAssignment: false,
})
const STATES = [PAGADO, EMBARCADO, ENTREGADO]
/** Una fase como la arma quien no pide la marca (el bloque de la cotización): sin `allowsContainerAssignment`. */
const SIN_MARCA: ChinaState = {
  id: 's-x',
  name: 'Sin marca',
  color: '#888888',
  isInitial: false,
  isFinal: false,
  isActive: true,
  sortOrder: 0,
}
const BY_ID = new Map(STATES.map((s) => [s.id, s]))

describe('unitContainerWindow', () => {
  it('con la marca apagada devuelve la ventana cerrada con el nombre de la fase', () => {
    expect(unitContainerWindow('s-pag', STATES)).toEqual({
      phaseName: 'Pagado',
      allowed: false,
    })
  })

  it('con la marca encendida, la ventana abierta', () => {
    expect(unitContainerWindow('s-emb', STATES)).toEqual({
      phaseName: 'Embarcado',
      allowed: true,
    })
  })

  it('una fase que no está entre las recibidas no inventa nada', () => {
    expect(unitContainerWindow('s-otra', STATES)).toBeNull()
  })

  it('si quien leyó las fases no trajo la marca, no se sabe: no se anticipa nada', () => {
    expect(unitContainerWindow('s-x', [SIN_MARCA])).toBeNull()
  })
})

describe('lockedContainerUnits', () => {
  const unit = (id: string, stateId: string, vin: string | null = null) => ({
    id,
    modelLabel: 'BYD Han',
    vin,
    stateId,
  })

  it('cuenta las unidades en curso cuya fase tiene la marca apagada, con el nombre de la fase', () => {
    expect(
      lockedContainerUnits(
        [unit('u1', 's-pag', 'LGX1'), unit('u2', 's-emb')],
        BY_ID,
      ),
    ).toEqual([
      { id: 'u1', modelLabel: 'BYD Han', vin: 'LGX1', phaseName: 'Pagado' },
    ])
  })

  it('una unidad en fase FINAL no cuenta aunque su fase tenga la marca apagada (la base no la mira)', () => {
    expect(
      lockedContainerUnits([unit('u1', 's-ent'), unit('u2', 's-emb')], BY_ID),
    ).toEqual([])
  })

  it('ninguna trabada si todas las fases dejan asignar', () => {
    expect(
      lockedContainerUnits([unit('u1', 's-emb'), unit('u2', 's-emb')], BY_ID),
    ).toEqual([])
  })

  it('una fase desconocida o sin la marca leída no traba (no se sabe)', () => {
    expect(
      lockedContainerUnits(
        [unit('u1', 's-x'), unit('u2', 's-desconocida')],
        new Map([['s-x', SIN_MARCA]]),
      ),
    ).toEqual([])
  })

  it('las ordena por id, como la base (de ahí salen las tres que nombra)', () => {
    const ids = [
      'bbbbbbbb-0000-4000-8000-000000000000',
      'aaaaaaaa-0000-4000-8000-000000000000',
      '11111111-0000-4000-8000-000000000000',
    ]
    expect(
      lockedContainerUnits(
        ids.map((id) => unit(id, 's-pag')),
        BY_ID,
      ).map((u) => u.id),
    ).toEqual([ids[2], ids[1], ids[0]])
  })
})

function locked(n: number): ContainerLockedUnit[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `u${i + 1}`,
    modelLabel: `Modelo ${i + 1}`,
    vin: i === 0 ? 'LGX0001' : null,
    phaseName: 'Pagado',
  }))
}

describe('describeLockedUnits', () => {
  it('una unidad: «Modelo» (VIN …) en «Fase»', () => {
    expect(describeLockedUnits(locked(1))).toBe(
      '«Modelo 1» (VIN LGX0001) en «Pagado»',
    )
  })

  it('sin VIN no inventa el paréntesis', () => {
    expect(describeLockedUnits(locked(2))).toBe(
      '«Modelo 1» (VIN LGX0001) en «Pagado», «Modelo 2» en «Pagado»',
    )
  })

  it('hasta tres, completas', () => {
    expect(describeLockedUnits(locked(3))).toBe(
      '«Modelo 1» (VIN LGX0001) en «Pagado», «Modelo 2» en «Pagado», «Modelo 3» en «Pagado»',
    )
  })

  it('con más de tres nombra tres y dice «y N más», como la base', () => {
    expect(describeLockedUnits(locked(4))).toBe(
      '«Modelo 1» (VIN LGX0001) en «Pagado», «Modelo 2» en «Pagado», «Modelo 3» en «Pagado» y 1 más',
    )
    expect(describeLockedUnits(locked(7))).toContain(' y 4 más')
  })
})

describe('containerLockNotice', () => {
  it('sin unidades trabadas no hay aviso', () => {
    expect(containerLockNotice([])).toBeNull()
  })

  it('una unidad: en singular, nombrada con su fase, y dice qué hacer', () => {
    const notice = containerLockNotice(locked(1))
    expect(notice).toContain(
      'hay 1 unidad en una fase donde no se asigna contenedor',
    )
    expect(notice).toContain('«Modelo 1» (VIN LGX0001) en «Pagado»')
    expect(notice).toContain('Pasá esa unidad a otra fase')
    expect(notice).toContain('«Se puede asignar contenedor»')
  })

  it('varias: en plural y con la cuenta total aunque nombre sólo tres', () => {
    const notice = containerLockNotice(locked(5)) ?? ''
    expect(notice).toContain('hay 5 unidades en una fase')
    expect(notice).toContain(' y 2 más)')
    expect(notice).toContain('Pasá esas unidades a otra fase')
  })
})
