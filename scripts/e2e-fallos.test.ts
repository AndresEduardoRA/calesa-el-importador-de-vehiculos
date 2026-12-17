import { describe, expect, it } from 'vitest'
import {
  avisoDeInestables,
  avisoDeRepeticiones,
  lineasDeCaidos,
  marcaDeFecha,
  sobrantes,
} from './e2e-fallos'

describe('e2e-fallos', () => {
  it('la carpeta se llama con la fecha y la hora, ordenable', () => {
    expect(marcaDeFecha(new Date('2026-10-18T21:08:30Z'))).toBe(
      '2026-10-18_21-08',
    )
  })

  it('con menos de cinco no sobra ninguna', () => {
    expect(sobrantes(['2026-10-17_21-08', '2026-10-16_04-31'], 5)).toEqual([])
  })

  it('con siete sobran las dos más viejas', () => {
    const siete = [
      '2026-10-19_03-00',
      '2026-10-16_04-31',
      '2026-10-17_21-08',
      '2026-10-16_00-30',
      '2026-10-19_01-00',
      '2026-10-18_03-00',
      '2026-10-19_02-00',
    ]
    expect(sobrantes(siete, 5)).toEqual([
      '2026-10-16_00-30',
      '2026-10-16_04-31',
    ])
  })

  it('sin inestables no avisa nada', () => {
    expect(avisoDeInestables([])).toEqual({ anotaciones: [], resumen: '' })
  })

  it('una inestable es una anotación de GitHub en su archivo y línea, y una fila del resumen', () => {
    const r = avisoDeInestables([
      {
        archivo: 'e2e/leads-etiquetas.spec.ts',
        linea: 216,
        titulo: 'agrega una etiqueta',
        proyecto: 'movil',
      },
    ])
    expect(r.anotaciones).toEqual([
      '::warning file=e2e/leads-etiquetas.spec.ts,line=216,title=e2e inestable::agrega una etiqueta (movil) pasó recién al reintentar: tiene una causa que buscar',
    ])
    expect(r.resumen).toContain('### e2e inestables (1)')
    expect(r.resumen).toContain(
      '- `e2e/leads-etiquetas.spec.ts:216` agrega una etiqueta (movil)',
    )
  })

  it('las caídas son una línea por prueba, sin repetidas y ordenadas; sin caídas, nada', () => {
    const caida = (
      archivo: string,
      linea: number,
      proyecto = 'escritorio',
    ) => ({
      archivo,
      linea,
      titulo: `E2E ${proyecto} prueba`,
      proyecto,
    })
    expect(lineasDeCaidos([])).toBe('')
    expect(
      lineasDeCaidos([
        caida('e2e/leads.spec.ts', 40),
        caida('e2e/inicio.spec.ts', 12),
        caida('e2e/leads.spec.ts', 40),
        caida('e2e/inicio.spec.ts', 12, 'movil'),
      ]),
    ).toBe(
      [
        'e2e/inicio.spec.ts:12 › E2E escritorio prueba (escritorio)',
        'e2e/inicio.spec.ts:12 › E2E movil prueba (movil)',
        'e2e/leads.spec.ts:40 › E2E escritorio prueba (escritorio)',
        '',
      ].join('\n'),
    )
  })
})

describe('e2e-fallos › repeticiones de los specs de un PR', () => {
  const base = {
    archivo: 'e2e/x.spec.ts',
    linea: 12,
    titulo: 'hace x',
    proyecto: 'escritorio',
  }

  it('si ninguna cae, lo dice y no anota nada', () => {
    const r = avisoDeRepeticiones(
      [1, 2, 3].map((repeticion) => ({
        ...base,
        repeticion,
        estado: 'pasó' as const,
      })),
      3,
    )
    expect(r.anotaciones).toEqual([])
    expect(r.resumen).toContain('ninguna cayó')
  })

  it('una que cae una sola vez es un error en su archivo y línea, con la repetición en que cayó', () => {
    const r = avisoDeRepeticiones(
      [
        { ...base, repeticion: 1, estado: 'pasó' },
        { ...base, repeticion: 2, estado: 'cayó' },
        { ...base, repeticion: 3, estado: 'pasó' },
      ],
      3,
    )
    expect(r.anotaciones).toEqual([
      '::error file=e2e/x.spec.ts,line=12,title=e2e intermitente::hace x (escritorio) cayó en la repetición 2 de 3 sin reintentos',
    ])
    expect(r.resumen).toContain(
      '`e2e/x.spec.ts:12` hace x (escritorio): cayó en la repetición 2 de 3',
    )
  })

  it('las saltadas no cuentan, pero el resumen dice cuáles y su motivo, una vez cada una', () => {
    const r = avisoDeRepeticiones(
      [1, 2, 3].map((repeticion) => ({
        ...base,
        repeticion,
        estado: 'saltada' as const,
        motivo: 'sólo en el celular',
      })),
      3,
    )
    expect(r.anotaciones).toEqual([])
    expect(r.resumen.match(/sólo en el celular/g)).toHaveLength(1)
  })
})
