import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { readMigration, trashPartsProbe } from './catalog'

/**
 * B11 de `docs/DECISIONES.md` › «Repuestos» y
 * `docs/DECISIONES.md` › «Vehículos, catálogo y papelera»: el aviso «repuestos en curso» en la papelera.
 *
 * Lee la sonda congelada en `schema-snapshot.json` (`trash-parts-probe.ts`): no
 * necesita la base levantada. Dos mitades, a propósito:
 *
 *   1. LO NUEVO. Con un ítem en una fase no final y fuera de stock hay aviso; con todos
 *      en fases finales o en stock, no. El asesor recibe un mensaje que nombra los
 *      repuestos; owner y admin confirman el aviso; el lote excluye al vehículo y lo dice.
 *
 *   2. LO QUE NO TIENE QUE CAMBIAR. `_trash_preview` y `trash_vehicles` se reemplazaron
 *      enteros (están en producción) y hasta B11 nada medía sus advertencias. El golden
 *      `trash-parts.pre-b11.json` es lo que hacían los cuerpos de 20260918140000, capturado
 *      con esta misma sonda ANTES de la migración. Se compara con lo de hoy salvo en lo
 *      que B11 agrega a propósito: la advertencia nueva y la clave `excluded` del
 *      resultado. No se regenera: si algo de esto se pone rojo, o cambió una advertencia
 *      vieja (y hay que decidir si está bien) o se rompió el reemplazo.
 */

const probe = trashPartsProbe()

const BEFORE = JSON.parse(
  readFileSync(
    path.resolve(import.meta.dirname, 'trash-parts.pre-b11.json'),
    'utf8',
  ),
) as {
  preview: Record<
    string,
    { warnings: { code: string }[] } & Record<string, unknown>
  >
  unchanged: Record<string, unknown>
}

/** Lo único que cambia de forma en un resultado de `trash_vehicles`. */
function withoutNewKey<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(withoutNewKey) as T
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => key !== 'hasExcludedKey')
        .map(([key, v]) => [key, withoutNewKey(v)]),
    ) as T
  }
  return value
}

const ADVISOR_TAIL =
  'Un asesor no puede mandarlo a la papelera: pedile a un administrador o al dueño que lo haga.'
const OWNER_TAIL =
  'Su proyecto de repuestos no se esconde: mientras el vehículo esté en la papelera se ve como «Vehículo no disponible», y si se purga queda como vehículo externo.'

describe('B11 — lo que no cambió', () => {
  it('la vista previa de cada vehículo, sin el aviso nuevo, es la de antes', () => {
    const now = Object.fromEntries(
      Object.entries(probe.preview).map(([key, row]) => [
        key,
        {
          ...row,
          warnings: row.warnings.filter(
            (w) => w['code'] !== 'repuestos_en_curso',
          ),
        },
      ]),
    )
    expect(now).toEqual(BEFORE.preview)
  })

  it('las advertencias y bloqueos de siempre conservan su texto exacto', () => {
    const codes = Object.fromEntries(
      Object.entries(probe.preview)
        .filter(([key]) => key.startsWith('w_') || key === 'pay_only')
        .map(([key, row]) => [
          key,
          [
            ...row.blockers.map((b) => b.code),
            ...row.warnings.map((w) => w['code']),
            ...row.links,
          ],
        ]),
    )
    expect(codes).toEqual({
      pay_only: ['pagos_vivos'],
      w_dui: ['dui_activa'],
      w_final: ['final_activa'],
      w_invoice: ['comprobante_emitido', 'final_activa'],
      w_link: ['vehicle_leads'],
      w_pay: ['pagos_vivos'],
      w_res: ['reserva_confirmada'],
      w_sale: ['venta_registrada'],
      w_ship: ['embarque_activo'],
    })
  })

  it('el asesor, el admin, la huella, el lote y las raíces inexistentes: igual que antes', () => {
    expect(withoutNewKey(probe.unchanged)).toEqual(BEFORE.unchanged)
  })

  // 20261008220000: `_trash_preview` es un ayudante interno (la vista previa pública es `trash_preview`) y
  // ya no la ejecuta `authenticated`; `trash_vehicles` sigue siendo la RPC de la UI.
  it('las dos funciones siguen siendo DEFINER, sin EXECUTE para anon y con la misma volatilidad', () => {
    expect(probe.structure).toEqual({
      previewAnonExecute: false,
      trashAnonExecute: false,
      previewAuthenticatedExecute: false,
      trashAuthenticatedExecute: true,
      previewSecurityDefiner: true,
      trashSecurityDefiner: true,
      previewVolatility: 's',
      trashVolatility: 'v',
    })
  })

  it('el lote sigue excluyendo en silencio lo que no son repuestos', () => {
    const { silent, allSilent } = probe.unchanged.bulk
    expect(silent?.excluded).toEqual([])
    expect(silent?.roots).toEqual(['clean', 'foreign', 'w_link'])
    expect(allSilent?.excluded).toEqual([])
    expect(allSilent?.message).toBe(
      'Ningún vehículo cumplía las condiciones para ir a la papelera',
    )
  })
})

describe('«En un embarque» = referencia en vehicle_transport y vehículo en curso (20261005190000)', () => {
  it('con referencia y en curso hay aviso (embarque_activo, el mismo código y texto de siempre)', () => {
    const wShip = probe.preview['w_ship']
    expect(wShip?.warnings.map((w) => w['code'])).toEqual(['embarque_activo'])
    expect(wShip?.warnings[0]?.['message']).toBe(
      'Este vehículo está en un embarque activo.',
    )
  })

  it('una referencia con el vehículo en una fase final NO está en curso: sin aviso', () => {
    expect(probe.embarque['emb_final']).toEqual([])
  })

  it('una fila activa de la tabla congelada de embarques, sin referencia, ya no cuenta: sin aviso', () => {
    // El caso que motivó el cambio: un vehículo que estaba en un embarque al congelarse
    // llevaba el aviso para siempre.
    expect(probe.embarque['emb_frozen']).toEqual([])
  })

  it('una referencia en blanco no es una referencia: sin aviso', () => {
    expect(probe.embarque['emb_blank']).toEqual([])
  })
})

describe('B11 — cuándo hay aviso', () => {
  it('con ítems en fases no finales y fuera de stock hay aviso; con todos finales o en stock, no', () => {
    const { warning } = probe.parts
    expect(Object.keys(warning).sort()).toEqual(
      [
        'both',
        'clean',
        'closed',
        'final_only',
        'five',
        'one',
        'pay_only',
        'stock_only',
        'two',
      ].sort(),
    )
    expect(
      Object.entries(warning)
        .filter(([, w]) => w != null)
        .map(([key, w]) => [key, w?.count])
        .sort(),
    ).toEqual([
      ['both', 1],
      ['closed', 1],
      ['five', 5],
      ['one', 1],
      ['two', 2],
    ])
    // Sin proyecto, con todo entregado y con todo en stock: ni aviso ni bloqueo.
    expect(warning['clean']).toBeNull()
    expect(warning['final_only']).toBeNull()
    expect(warning['stock_only']).toBeNull()
    // Un pago es otra advertencia: no confunde.
    expect(warning['pay_only']).toBeNull()
  })

  it('es derivado: sacar los ítems de «en curso» apaga el aviso y volver lo prende', () => {
    expect(probe.parts.flip.map((s) => [s.step, s.count])).toEqual([
      ['dos en curso', 2],
      ['A a la fase final', 1],
      ['B a stock', null],
      ['B sale del stock', 1],
      ['A vuelve a una fase no final', 2],
    ])
  })

  it('nombra hasta tres repuestos, con su fase, y cierra con «y N más»', () => {
    const { warning } = probe.parts
    expect(warning['five']?.summary).toBe(
      'Parachoque delantero (Sonda B11 En tránsito), Faro izquierdo (Sonda B11 En tránsito), Capó (Sonda B11 Pedido) y 2 más',
    )
    expect(warning['two']?.summary).toBe(
      'Luneta (Sonda B11 Pedido) y Guardabarros (Sonda B11 En tránsito)',
    )
    expect(warning['one']?.summary).toBe('Tapa de baúl (Sonda B11 En tránsito)')
    // Los repuestos en stock y los de la fase final no se nombran.
    expect(warning['five']?.summary).not.toContain('Radiador')
    expect(warning['five']?.summary).not.toContain('Puerta')
  })

  it('una descripción larga se corta a 60 caracteres con «…»', () => {
    expect(probe.parts.warning['both']?.summary).toBe(
      'Una descripción larguísima que supera los sesenta caracteres… (Sonda B11 En tránsito)',
    )
  })

  it('el mensaje del aviso dice qué pasa con el proyecto', () => {
    expect(probe.parts.warning['five']?.message).toBe(
      `Este vehículo tiene 5 repuesto(s) en curso: ${probe.parts.warning['five']?.summary}. ${OWNER_TAIL}`,
    )
  })

  it('un proyecto cerrado con un ítem en una fase no final cuenta (la definición no mira closed_at)', () => {
    expect(probe.parts.warning['closed']?.count).toBe(1)
  })

  it('el aviso convive con las advertencias de siempre sin tapar ninguna', () => {
    const codes = probe.preview['both']?.warnings.map((w) => w['code'])
    expect(codes).toEqual(['pagos_vivos', 'repuestos_en_curso'])
  })

  it('un vehículo con repuestos en curso sigue permitido (es advertencia, no bloqueo)', () => {
    expect(probe.preview['five']?.allowed).toBe(true)
    expect(probe.preview['five']?.blockers).toEqual([])
  })
})

describe('B11 — el asesor', () => {
  const { advisor } = probe.parts

  it.each(['five', 'one', 'two', 'both', 'closed', 'flip'])(
    '%s: no puede, y el mensaje nombra los repuestos',
    (key) => {
      const out = advisor[key]
      expect(out?.sqlstate).toBe('P0001')
      expect(out?.roots).toEqual([])
      expect(out?.message).toMatch(
        /^Este vehículo tiene \d+ repuesto\(s\) en curso: .+\. Un asesor no puede mandarlo a la papelera: pedile a un administrador o al dueño que lo haga\.$/,
      )
    },
  )

  it('el mensaje trae el resumen del aviso, no «tiene repuestos» a secas', () => {
    expect(advisor['five']?.message).toBe(
      `Este vehículo tiene 5 repuesto(s) en curso: ${probe.parts.warning['five']?.summary}. ${ADVISOR_TAIL}`,
    )
    expect(advisor['two']?.message).toContain('Luneta')
    expect(advisor['two']?.message).toContain('Guardabarros')
    expect(advisor['both']?.message).toContain('Una descripción larguísima')
  })

  it('confirmar no lo habilita: confirmar no es cosa del asesor', () => {
    expect(advisor['five_confirmed']?.sqlstate).toBe('P0001')
    expect(advisor['five_confirmed']?.message).toBe(advisor['five']?.message)
  })

  it('con todos los repuestos entregados o en stock, el asesor puede', () => {
    expect(advisor['final_only']?.sqlstate).toBeNull()
    expect(advisor['final_only']?.roots).toEqual(['final_only'])
    expect(advisor['stock_only']?.sqlstate).toBeNull()
    expect(advisor['stock_only']?.roots).toEqual(['stock_only'])
  })
})

describe('B11 — owner y admin', () => {
  const { admin } = probe.parts

  it('sin confirmar, el mensaje trae el aviso con los repuestos', () => {
    expect(admin.unconfirmed.sqlstate).toBe('P0001')
    expect(admin.unconfirmed.message).toContain(
      `Este vehículo tiene 5 repuesto(s) en curso: ${probe.parts.warning['five']?.summary}.`,
    )
    expect(admin.unconfirmed.message).toMatch(
      /Confirmá para mandarlo a la papelera igual\.$/,
    )
  })

  it('confirmando (con la huella de la vista previa) pueden', () => {
    expect(admin.confirmed.sqlstate).toBeNull()
    expect(admin.confirmed.roots).toEqual(['five'])
  })

  it('el proyecto de repuestos no se mueve: sigue vinculado y con todos sus ítems', () => {
    expect(admin.projectKept).toEqual({
      vehicleStillLinked: true,
      itemsKept: 7,
    })
  })
})

describe('B11 — el borrado por lotes', () => {
  const { bulk } = probe.parts

  it('lo excluye y el resultado dice cuáles y por qué', () => {
    expect(bulk['mixed']?.sqlstate).toBeNull()
    expect(bulk['mixed']?.kind).toBe('bulk')
    expect(bulk['mixed']?.roots).toEqual(['clean', 'final_only', 'stock_only'])
    expect(bulk['mixed']?.excluded).toEqual([
      {
        label: 'Sonda B11 one',
        code: 'repuestos_en_curso',
        message:
          'Excluido del lote: tiene 1 repuesto(s) en curso: Tapa de baúl (Sonda B11 En tránsito). Un lote no confirma advertencias: mandalo a la papelera por separado, desde su ficha.',
      },
      {
        label: 'Sonda B11 two',
        code: 'repuestos_en_curso',
        message:
          'Excluido del lote: tiene 2 repuesto(s) en curso: Luneta (Sonda B11 Pedido) y Guardabarros (Sonda B11 En tránsito). Un lote no confirma advertencias: mandalo a la papelera por separado, desde su ficha.',
      },
    ])
  })

  it('los excluidos por otros motivos (pagos, comprobante) no aparecen en `excluded`: siguen en silencio', () => {
    // 'mixed' lleva w_pay y w_invoice: quedaron afuera y no figuran.
    expect(bulk['mixed']?.excluded.map((e) => e.label)).toEqual([
      'Sonda B11 one',
      'Sonda B11 two',
    ])
  })

  it('confirmar no cambia nada: un lote no confirma advertencias', () => {
    expect(bulk['confirmFlagIgnored']?.roots).toEqual(['clean'])
    expect(bulk['confirmFlagIgnored']?.excluded.map((e) => e.label)).toEqual([
      'Sonda B11 one',
    ])
  })

  it('si el lote se queda sin raíces, el error nombra a los excluidos, en orden estable', () => {
    const message = bulk['allExcluded']?.message ?? ''
    expect(bulk['allExcluded']?.sqlstate).toBe('P0001')
    expect(
      message.startsWith(
        'Ningún vehículo cumplía las condiciones para ir a la papelera. ',
      ),
    ).toBe(true)
    expect(message.indexOf('Sonda B11 one —')).toBeGreaterThan(0)
    expect(message.indexOf('Sonda B11 one —')).toBeLessThan(
      message.indexOf('Sonda B11 two —'),
    )
    expect(bulk['oneExcludedByParts']?.message).toContain('Sonda B11 closed —')
  })

  it('el resultado de un trash_vehicles suelto trae `excluded` vacío', () => {
    expect(bulk['singleHasKey']?.hasExcludedKey).toBe(true)
    expect(bulk['singleHasKey']?.excluded).toEqual([])
  })

  it('los excluidos siguen vivos y los demás quedaron en la papelera', () => {
    expect(probe.parts.afterMixedBulk).toEqual({
      clean: false,
      final_only: false,
      one: true,
      stock_only: false,
      two: true,
    })
  })

  it('un asesor sigue sin poder hacer lotes (antes de mirar los repuestos)', () => {
    expect(probe.unchanged.advisor['bulk']?.message).toBe(
      'Un asesor no puede hacer borrado por lotes',
    )
  })

  it('los candidatos automáticos no proponen un vehículo con repuestos en curso', () => {
    // Los tres cumplen U1..U8; sólo el que tiene un ítem en una fase no final queda afuera.
    expect(probe.parts.candidates).toEqual(['cand_final', 'cand_free'])
  })
})

describe('la vista previa del asesor trae el bloqueo de su rol (20261003110000)', () => {
  const { advisorPreview, advisor } = probe.parts

  it.each(['five', 'one', 'two', 'both', 'closed'])(
    '%s: repuestos en curso llega como BLOQUEO, con el mensaje con que lo rechaza el escritor',
    (key) => {
      const row = advisorPreview[key]
      expect(row?.allowed).toBe(false)
      expect(row?.blockers.map((b) => b.code)).toEqual(['solo_admin'])
      // El mismo texto que levanta trash_vehicles: si los dos se separan, esto se pone rojo.
      expect(row?.blockers[0]?.message).toBe(advisor[key]?.message)
      expect(row?.blockers[0]?.message).toContain('repuesto(s) en curso')
    },
  )

  it('la advertencia sigue ahí: el bloqueo se suma, no la reemplaza', () => {
    expect(advisorPreview['five']?.warnings.map((w) => w['code'])).toContain(
      'repuestos_en_curso',
    )
  })

  it.each(['pay_only', 'w_final'])(
    '%s: cualquier otra advertencia también bloquea al asesor, con el mensaje genérico del escritor',
    (key) => {
      const row = advisorPreview[key]
      expect(row?.allowed).toBe(false)
      expect(row?.blockers.map((b) => b.code)).toEqual(['solo_admin'])
      expect(row?.blockers[0]?.message).toBe(
        'Este vehículo tiene pagos, una cotización final, una reserva confirmada, un cliente vinculado, actividad logística o cotizaciones de otro asesor: solo admin/owner puede mandarlo a la papelera.',
      )
      expect(row?.blockers[0]?.message).toBe(
        probe.unchanged.advisor[key]?.message,
      )
    },
  )

  it.each(['clean', 'final_only', 'stock_only'])(
    '%s: sin advertencias no hay bloqueo (el asesor puede, como antes)',
    (key) => {
      expect(advisorPreview[key]?.allowed).toBe(true)
      expect(advisorPreview[key]?.blockers).toEqual([])
    },
  )

  it('un bloqueo duro de siempre no se duplica', () => {
    const row = advisorPreview['w_invoice']
    expect(row?.allowed).toBe(false)
    expect(row?.blockers.map((b) => b.code)).toEqual(['comprobante_emitido'])
  })

  it('una raíz que no es de USA bloquea al asesor y no al owner', () => {
    expect(advisorPreview['oficina']?.allowed).toBe(false)
    expect(advisorPreview['oficina']?.blockers).toEqual([
      {
        code: 'solo_usa',
        message: 'Un asesor solo puede mandar a la papelera vehículos de USA',
      },
    ])
    expect(advisorPreview['oficinaOwner']?.allowed).toBe(true)
    expect(advisorPreview['oficinaOwner']?.blockers).toEqual([])
  })

  it('la vista previa de admin es idéntica a la del owner: sólo se tocó al asesor', () => {
    expect(probe.parts.adminSameAsOwner).toEqual({
      clean: true,
      five: true,
      pay_only: true,
      w_invoice: true,
      w_pay: true,
    })
  })

  it('el envoltorio no lee tablas de la papelera y conserva sus privilegios', () => {
    const sql = readMigration(
      '20261003110000_trash_preview_advisor_blockers.sql',
    )
    const code = sql
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
    expect(code).not.toMatch(
      /\b(from|join)\s+(public\.)?(vehicles|catalog_vehicles|office_vehicles|quotes)\b/i,
    )
    expect(code).toContain(
      'REVOKE ALL ON FUNCTION "public"."trash_preview"("jsonb") FROM "anon"',
    )
    expect(code).not.toMatch(/\bINSERT\s+INTO\b/i)
  })
})
