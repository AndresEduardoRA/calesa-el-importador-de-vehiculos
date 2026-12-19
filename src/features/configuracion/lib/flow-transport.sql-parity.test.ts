import { describe, expect, it } from 'vitest'

import {
  flowTransportProbe,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
  tablePoliciesWithoutLock,
} from '../../../../test/sql-parity/catalog'
import { FLOW_WRITE_KEY } from './flow-access'
import { SHARE_CANDIDATES, shareBlockedReason } from './flow-transport'

/**
 * T1 de `docs/DECISIONES.md` › «Flujos por origen»: la oferta de transporte de un flujo. Lo que
 * ofrecen los selectores (`flow_transport_options`), entre quiénes se elige al
 * configurarla (`flow_transport_carrier_candidates`) y la única puerta de
 * escritura (`set_flow_transport_offer`) son SQL; la pantalla sólo los muestra.
 * Todo sale de la sonda (`test/sql-parity/flow-transport-probe.ts`, actores
 * reales dentro de un `BEGIN … ROLLBACK`). No necesita una base levantada.
 */

const probe = flowTransportProbe()
const out = probe.outcomes as Record<string, Record<string, unknown>>

interface Offered {
  origin: string[]
  destination: string[]
  carriers: string[]
  hasMarkedCategory: boolean
  keys: string[]
  fields: string[]
}
const offered = (k: string) => out[k] as unknown as Offered
const call = (k: string) =>
  out[k] as {
    sqlstate: string | null
    message: string | null
    hint: string | null
    read: Record<string, unknown> | null
  }

describe('sin oferta se ofrece todo lo de hoy, menos lo no disponible', () => {
  const counts = out.noOfferCounts as {
    portsAvailable: number
    portsTotal: number
    sharedCompanies: number
    rows: number
  }

  it('la prueba parte de «sin filas» y la semilla trae un puerto no disponible', () => {
    expect(counts.rows).toBe(0)
    expect(counts.portsTotal).toBeGreaterThan(counts.portsAvailable)
  })

  it.each(['noOfferUsa', 'noOfferParts'])(
    '%s: todos los puertos disponibles, en origen y en destino, y ninguno que no lo esté',
    (k) => {
      const o = offered(k)
      expect(o.origin).toHaveLength(counts.portsAvailable)
      expect(o.destination).toHaveLength(counts.portsAvailable)
      expect(o.origin).not.toContain('Puerto de San Antonio')
      expect(o.destination).not.toContain('Puerto de San Antonio')
    },
  )

  it('sin categoría «Naviera» marcada, todas las empresas compartidas (y nunca una privada)', () => {
    const o = offered('noOfferUsa')
    expect(o.hasMarkedCategory).toBe(false)
    expect(o.carriers).toHaveLength(counts.sharedCompanies)
    expect(o.carriers).toContain('!Sonda Otra')
    expect(o.carriers).not.toContain('!Sonda Privada')
  })

  it('con la categoría marcada, sólo las de la categoría: ni la de otra categoría ni la privada', () => {
    const o = offered('markedCategory')
    expect(o.hasMarkedCategory).toBe(true)
    expect(o.carriers).toContain('!Sonda Naviera A')
    expect(o.carriers).toContain('!Sonda Naviera B')
    expect(o.carriers).not.toContain('!Sonda Otra')
    expect(o.carriers).not.toContain('!Sonda Privada')
  })

  it('devuelve sólo id y nombre, sin ningún otro dato de la empresa o del puerto', () => {
    const o = offered('noOfferUsa')
    expect(o.keys).toEqual([
      'carriers',
      'destinationPorts',
      'hasMarkedCategory',
      'originPorts',
    ])
    expect(o.fields).toEqual(['id', 'name'])
  })
})

describe('con oferta, sólo ella', () => {
  it('cada lista se ofrece como se eligió, y un puerto de la lista que no está disponible no se ofrece', () => {
    expect(offered('offerUsa')).toMatchObject({
      origin: ['Port of Houston'],
      destination: ['Port of Long Beach'], // San Antonio está en la lista, pero no disponible
      carriers: ['!Sonda Naviera A'],
    })
  })

  it('una lista vacía no restringe: las otras dos siguen ofreciendo todo', () => {
    const o = offered('offerUsaOnlyOrigin')
    const all = offered('noOfferUsa')
    expect(o.origin).toEqual(['Port of Houston'])
    expect(o.destination).toEqual(all.destination)
    // Con la categoría marcada, «todo» es la categoría.
    expect(o.carriers).toEqual(offered('markedCategory').carriers)
  })

  it('la oferta de un flujo no toca la de otro', () => {
    expect(offered('offerPartsUntouched').origin).toEqual(
      offered('noOfferUsa').origin,
    )
  })

  it('escribe la fila del flujo con las reglas de hoy, firma, reparte origen y destino y audita por nombre', () => {
    const read = call('setUsaOffer').read as {
      row: Record<string, unknown>
      updatedByIsActor: boolean
      ports: number
      origin: number
      destination: number
      carriers: number
      audits: number
      audit: Record<string, unknown>
    }
    expect(call('setUsaOffer').sqlstate).toBeNull()
    expect(read.row).toEqual({
      flow_key: 'usa',
      logistics: true,
      stale_alert: true,
      public_showcase: true,
      client_portal: true,
      transport_offer_from: null,
      client_arrival_state_id: null,
    })
    expect(read.updatedByIsActor).toBe(true)
    expect([read.ports, read.origin, read.destination, read.carriers]).toEqual([
      3, 1, 2, 1,
    ])
    expect(read.audits).toBe(1)
    expect(read.audit).toEqual({
      action: 'flow_transport_offer_updated',
      targetTable: 'flow_settings',
      old: {
        flow: 'usa',
        share_from: null,
        origin_ports: [],
        destination_ports: [],
        carriers: [],
      },
      new: {
        flow: 'usa',
        share_from: null,
        origin_ports: ['Port of Houston'],
        destination_ports: ['Port of Long Beach', 'Puerto de San Antonio'],
        carriers: ['!Sonda Naviera A'],
      },
    })
  })

  it('la primera fila de un flujo nace con las reglas de hoy; una regla no cambia la oferta', () => {
    expect(call('firstRowParts').read).toEqual({
      row: {
        flow_key: 'parts',
        logistics: false,
        stale_alert: false,
        public_showcase: false,
        client_portal: false,
        transport_offer_from: null,
        client_arrival_state_id: null,
      },
      rulesStillOff: true,
    })
    expect(call('ruleKeepsOffer').read).toEqual({
      origin: 2,
      carriers: 2,
      staleOff: true,
    })
  })
})

describe('compartida: «Repuestos usa la oferta de USA»', () => {
  it('se cumple de entrada y al cambiar la de USA, sin tocar la de Repuestos', () => {
    expect(offered('offerPartsShared')).toMatchObject({
      origin: ['Port of Houston'],
      carriers: ['!Sonda Naviera A'],
    })
    const follows = offered('offerPartsFollowsUsa')
    expect(follows.origin).toEqual(['Port of Houston', 'Port of Long Beach'])
    expect(follows.carriers).toEqual(['!Sonda Naviera A', '!Sonda Naviera B'])
  })

  it('audita con quién comparte, antes y después', () => {
    expect(call('partsShares').read).toMatchObject({
      row: { flow_key: 'parts', transport_offer_from: 'usa' },
      audit: {
        old: { flow: 'parts', share_from: null },
        new: { flow: 'parts', share_from: 'usa' },
      },
    })
  })

  it('las listas propias de quien comparte quedan guardadas, y no se leen mientras comparta', () => {
    expect(out.partsOwnListsStored).toEqual({ origin: 1, carriers: 1 })
    expect(offered('offerPartsKeepsOwnListsUnread').origin).toEqual(
      offered('offerPartsFollowsUsa').origin,
    )
  })

  it('dejar de compartir recupera las propias', () => {
    expect(call('partsUnshares').read).toEqual({ shareFrom: null })
    const own = offered('offerPartsOwnAgain')
    expect(own.origin).toEqual(['Port of Long Beach'])
    expect(own.carriers).toEqual(['!Sonda Naviera B'])
  })
})

describe('compartir es de un solo nivel', () => {
  it('no se puede usar la oferta de un flujo que a su vez comparte (23514, nombrándolo)', () => {
    expect(call('chainUsaToParts')).toMatchObject({
      sqlstate: '23514',
      message:
        'No se puede usar la oferta del flujo de Repuestos: él ya usa la de otro.',
    })
  })

  it('un flujo del que otro toma la oferta no puede pasar a usar la de otro', () => {
    expect(call('chainSourceToOther')).toMatchObject({
      sqlstate: '23514',
      message:
        'El flujo de USA no puede usar la oferta de otro: otro flujo ya usa la suya.',
    })
  })

  it('el trigger lo hace cumplir también escribiendo directo (insert y update), las dos mitades', () => {
    for (const k of [
      'triggerChainDirect',
      'triggerChainInsert',
      'triggerSourceDirect',
    ]) {
      expect(call(k).sqlstate, k).toBe('23514')
    }
    expect(sqlTrigger('trg_flow_settings_offer_no_chain')).toMatchObject({
      table: 'flow_settings',
      timing: 'BEFORE',
      events: ['INSERT', 'UPDATE'],
      execFunction: 'enforce_flow_offer_no_chain',
      enabled: true,
    })
  })

  it('el espejo de la pantalla (shareBlockedReason) rechaza lo mismo que la base', () => {
    // USA→Repuestos mientras Repuestos comparte con USA…
    expect(
      shareBlockedReason('usa', 'parts', {
        usa: null,
        china: null,
        parts: 'usa',
      }),
    ).not.toBeNull()
    // …y la oferta que la pantalla ofrece compartir es siempre la de otro flujo.
    for (const [kind, sources] of Object.entries(SHARE_CANDIDATES)) {
      expect(sources).not.toContain(kind)
    }
  })
})

describe('la puerta', () => {
  it('sin la clave de configurar ESE flujo no se escribe (42501), también China: un asesor sin flows.china.write', () => {
    expect(call('setAdvisor')).toMatchObject({
      sqlstate: '42501',
      message: 'No tenés permiso para configurar el flujo de USA.',
    })
    expect(call('setChinaAdvisor')).toMatchObject({
      sqlstate: '42501',
      message: 'No tenés permiso para configurar el flujo de China.',
    })
  })

  it('desde C1 el dueño y el admin cruzan la puerta de China y la RPC escribe su fila (es la misma configuración que la pantalla de C3 va a escribir)', () => {
    for (const who of ['setChinaOwner', 'setChinaAdmin']) {
      expect(call(who), who).toMatchObject({
        sqlstate: null,
        message: null,
        read: { rows: 1, ports: 1 },
      })
    }
  })

  it('leer lo que ofrece un flujo pide la clave de editar su transporte (42501), también China', () => {
    expect(call('optionsAdvisor')).toMatchObject({
      sqlstate: '42501',
      message: 'No tenés permiso para editar el transporte del flujo de USA.',
    })
    expect(call('optionsChinaAdvisor')).toMatchObject({
      sqlstate: '42501',
      message: 'No tenés permiso para editar el transporte del flujo de China.',
    })
  })

  it('desde C2 el dueño y el admin cruzan la puerta de las opciones de China: china.unit.write nace en los dos', () => {
    for (const who of ['optionsChinaOwner', 'optionsChinaAdmin']) {
      expect(call(who), who).toMatchObject({ sqlstate: null, message: null })
    }
  })

  it('entre quiénes se elige: dueño y admin o quien configura el flujo; un asesor no', () => {
    expect(call('candidatesAdvisor')).toMatchObject({ sqlstate: '42501' })
    expect(out.candidatesOwner).toEqual({
      carriers: ['!Sonda Naviera A', '!Sonda Naviera B'],
      hasMarkedCategory: true,
    })
  })

  it('un flujo inexistente, o nulo, o compartido consigo mismo, es 22023', () => {
    for (const k of [
      'optionsUnknownFlow',
      'optionsNullFlow',
      'setUnknownFlow',
      'setNullFlow',
      'setSelfShare',
      'setUnknownShare',
      'candidatesUnknownFlow',
    ]) {
      expect(call(k).sqlstate, k).toBe('22023')
    }
  })

  it('un puerto o una naviera que no existe, o una naviera privada, se rechaza (22023) y no escribe', () => {
    expect(call('setUnknownPort').sqlstate).toBe('22023')
    expect(call('setUnknownCarrier').sqlstate).toBe('22023')
    expect(call('setPrivateCarrier').sqlstate).toBe('22023')
    // Ninguno de los rechazos (ni los de permiso) escribió la fila del flujo ni las listas.
    expect(out.afterRejections).toEqual({ rows: 0, ports: 0, carriers: 0 })
  })

  it('la cuenta bloqueada no escribe ni lee', () => {
    expect(call('blockedSet').sqlstate).toBe('42501')
    expect(call('blockedOptions').sqlstate).toBe('42501')
  })

  it('cada RPC de configurar pide la MISMA clave que la pestaña del flujo en la pantalla', () => {
    for (const fn of [
      'set_flow_transport_offer',
      'flow_transport_carrier_candidates',
    ]) {
      const src = sqlFunction(fn).src
      for (const [flow, key] of Object.entries(FLOW_WRITE_KEY)) {
        if (flow === 'china') {
          // China es la rama `else` de la cuenta de la clave (el flujo que no es USA ni Repuestos):
          // no hay `when 'china'`, pero la rama tiene que nombrar SU clave, no cualquier otra.
          expect(src, `${fn}: ${flow}`).toMatch(
            new RegExp(`else\\s+'${key.replaceAll('.', '\\.')}'`),
          )
        } else {
          expect(src, `${fn}: ${flow}`).toContain(`when '${flow}'`)
        }
        expect(src, `${fn}: ${key}`).toContain(`'${key}'`)
      }
    }
  })

  it('las tres RPC son DEFINER (las empresas son de admin y dueño por RLS) y fijan el search_path', () => {
    for (const fn of [
      'flow_transport_options',
      'flow_transport_carrier_candidates',
      'set_flow_transport_offer',
    ]) {
      expect(sqlFunction(fn).securityDefiner, fn).toBe(true)
      expect(sqlFunction(fn).config, fn).toContain('search_path=public')
    }
  })
})

describe('conflicto de edición e idempotencia', () => {
  it('un updated_at viejo es PT409, nunca 40001; uno al día, no', () => {
    expect(call('conflict').sqlstate).toBe('PT409')
    expect(call('noConflict')).toMatchObject({ sqlstate: null })
  })

  it('esperar un updated_at sobre un flujo sin fila también es un conflicto, y no crea la fila', () => {
    expect(call('conflictNoRow').sqlstate).toBe('PT409')
  })

  it('la misma oferta no escribe ni audita (también con otro orden y repetidos)', () => {
    expect(call('idempotent')).toMatchObject({
      sqlstate: null,
      read: { audits: 0, updatedAtUnchanged: true },
    })
    expect(call('idempotentDuplicates')).toMatchObject({
      sqlstate: null,
      read: { audits: 0 },
    })
  })
})

describe('las dos tablas de la oferta', () => {
  it('no se escriben directo, ni el dueño: INSERT, UPDATE y DELETE dan 42501', () => {
    for (const k of [
      'directInsertPorts',
      'directUpdatePorts',
      'directDeletePorts',
      'directInsertCarriers',
      'directDeleteCarriers',
    ]) {
      expect(call(k).sqlstate, k).toBe('42501')
    }
  })

  it('se leen abiertas: un asesor ve las filas (la pantalla las necesita para mostrarlas)', () => {
    const read = out.advisorCanRead as Record<string, number>
    expect(read.ports).toBeGreaterThan(0)
    expect(read.carriers).toBeGreaterThan(0)
  })

  it('la única política de cada una es la de lectura a authenticated', () => {
    for (const table of ['flow_transport_ports', 'flow_transport_carriers']) {
      expect(tablePoliciesWithoutLock(table)).toEqual([
        { name: `${table}: leer`, command: 'SELECT', permissive: 'PERMISSIVE' },
      ])
      expect(sqlPolicy(`${table}: leer`)).toMatchObject({
        roles: ['authenticated'],
        using: 'true',
      })
    }
  })

  it('borrar un puerto o una empresa la saca de toda oferta, sin dejar huérfanas', () => {
    expect(out.cascade).toEqual({
      origin: 1,
      carriers: 1,
      portsOrphans: 0,
      carriersOrphans: 0,
    })
  })
})

describe('ACL', () => {
  it('anon no ejecuta ninguna función nueva', () => {
    expect(probe.acl.anonExecute).toEqual([])
  })

  it('authenticated ejecuta las tres RPC y no el trigger', () => {
    expect(probe.acl.authenticatedExecute).toEqual([
      'public.flow_transport_carrier_candidates(text)',
      'public.flow_transport_options(text)',
      'public.set_flow_transport_offer(text, uuid[], uuid[], uuid[], text, timestamp with time zone)',
    ])
  })
})
