import { describe, expect, it } from 'vitest'

import {
  BLOQUES_DEL_COMPLETO,
  claveDe,
  e2eDelCambio,
  salidaDeGithub,
} from './e2e-dirigidos.mjs'
import { nivelDe } from './nivel.mjs'

// Qué e2e corre un PR (scripts/e2e-dirigidos.mjs y scripts/nivel.mjs), con un repo de mentira: unos specs, sus textos y unas
// fixtures. Puro: sin git ni disco.
const TEXTOS: Record<string, string> = {
  'e2e/leads-ambito-volumen.spec.ts':
    "import { CONTENEDOR_DB } from './fixtures/stack'\nawait page.goto('/leads')",
  'e2e/riesgo-leads-detalle.spec.ts': "await page.goto('/leads/1')",
  'e2e/cotizacion-unificado-suma.spec.ts':
    "import { sql } from './fixtures/db'\nawait page.goto('/cotizaciones/nueva')",
  'e2e/compartir-dealer-pareja.spec.ts': "await page.goto('/compartir/x')",
  'e2e/flujos-requisitos.spec.ts':
    "import { sql } from './fixtures/db'\nawait page.goto('/configuracion/flujos')",
  'e2e/auth-invitacion.spec.ts':
    "import { ultimoCorreo } from './fixtures/mail'",
  'e2e/repuestos-cotizador.spec.ts':
    "await page.goto('/cotizaciones-repuestos/nueva')",
  'e2e/pagos-admin.spec.ts': "await request.post('/api/logistica/pagos')",
  'e2e/fixtures/db.ts': "import { CONTENEDOR_DB } from './stack'",
  'e2e/fixtures/mail.ts': "import { URL_MAILPIT } from './stack'",
  'e2e/fixtures/stack.ts':
    "import { stackLocal } from '../../scripts/lib/stack-local.mjs'",
}
const SPECS = Object.keys(TEXTOS).filter((a) => a.endsWith('.spec.ts'))
const FIXTURES = Object.keys(TEXTOS).filter((a) =>
  a.startsWith('e2e/fixtures/'),
)
const leer = (a: string) => TEXTOS[a] ?? null
const elegir = (...archivos: string[]) =>
  e2eDelCambio(archivos, SPECS, leer, FIXTURES)

describe('nivel.mjs › la suite completa', () => {
  it.each([
    'src/components/ui/Modal.tsx',
    'src/lib/dates.ts',
    'src/hooks/use-return-to.ts',
    'src/types/database.ts',
    'src/proxy.ts',
    'src/app/layout.tsx',
    'src/app/(dashboard)/layout.tsx',
    'src/features/auth/lib/permissions.ts',
    'src/features/live/components/LiveBar.tsx',
  ])('%s es compartido: Nivel 2', (archivo) => {
    expect(nivelDe([archivo]).nivel).toBe(2)
    expect(elegir(archivo).modo).toBe('completo')
  })

  it('un README, una prueba de Vitest o una feature no lo son', () => {
    expect(
      nivelDe([
        'src/lib/README.md',
        'src/lib/dates.test.ts',
        'src/features/leads/x.ts',
      ]).nivel,
    ).toBe(1)
  })
})

describe('e2e-dirigidos.mjs', () => {
  it('una feature lleva a los specs que empiezan con su nombre, su alias o nombran su ruta', () => {
    expect(elegir('src/features/leads/components/LeadCard.tsx')).toMatchObject({
      modo: 'dirigidos',
      specs: [
        'e2e/leads-ambito-volumen.spec.ts',
        'e2e/riesgo-leads-detalle.spec.ts',
      ],
    })
    expect(elegir('src/features/cotizaciones/lib/totales.ts').specs).toEqual([
      'e2e/cotizacion-unificado-suma.spec.ts',
    ])
    expect(
      elegir('src/features/share/components/ShareModal.tsx').specs,
    ).toEqual(['e2e/compartir-dealer-pareja.spec.ts'])
    expect(elegir('src/features/repuestos/x.ts').specs).toEqual([
      'e2e/repuestos-cotizador.spec.ts',
    ])
  })

  it('una ruta de src/app lleva a los specs que la visitan; una de la API, a los que la llaman', () => {
    expect(
      elegir('src/app/(dashboard)/configuracion/flujos/page.tsx').specs,
    ).toEqual(['e2e/flujos-requisitos.spec.ts'])
    expect(elegir('src/app/api/logistica/pagos/route.ts').specs).toEqual([
      'e2e/pagos-admin.spec.ts',
    ])
  })

  it('una fixture lleva a los specs que la importan, también por otra fixture', () => {
    expect(elegir('e2e/fixtures/mail.ts').specs).toEqual([
      'e2e/auth-invitacion.spec.ts',
    ])
    expect(elegir('e2e/fixtures/stack.ts').specs).toEqual([
      'e2e/auth-invitacion.spec.ts',
      'e2e/cotizacion-unificado-suma.spec.ts',
      'e2e/flujos-requisitos.spec.ts',
      'e2e/leads-ambito-volumen.spec.ts',
    ])
  })

  it('un spec que cambió corre él', () => {
    expect(elegir('e2e/pagos-admin.spec.ts').specs).toEqual([
      'e2e/pagos-admin.spec.ts',
    ])
  })

  it('un archivo de src/ que no lleva a ningún spec pide el completo', () => {
    expect(elegir('src/features/oportunidades/x.ts')).toMatchObject({
      modo: 'completo',
    })
    expect(elegir('src/app/page.tsx')).toMatchObject({ modo: 'completo' })
  })

  it.each([
    'playwright.config.ts',
    'e2e/auth.setup.ts',
    'e2e/reporters/failure-artifacts.ts',
    'package.json',
    'pnpm-lock.yaml',
    'supabase/migrations/20261217000000_x.sql',
    'supabase/seed/01_base.sql',
    'supabase/config.toml',
    'scripts/e2e-server.mjs',
    'scripts/lib/stack-local.mjs',
    '.github/workflows/ci.yml',
  ])('%s mueve a todos: el completo', (archivo) => {
    expect(elegir(archivo).modo).toBe('completo')
  })

  it('sólo docs, scripts o pruebas de Vitest: ninguno', () => {
    expect(
      elegir(
        'docs/DECISIONES.md',
        'src/features/leads/README.md',
        'scripts/nivel.mjs',
        'src/lib/x.test.ts',
      ).modo,
    ).toBe('ninguno')
  })

  it('claveDe: nada que buscar para lo que no es de src/', () => {
    expect(claveDe('e2e/fixtures/db.ts')).toBeNull()
    expect(claveDe('docs/x.md')).toBeNull()
  })
})

describe('e2e-dirigidos.mjs › la salida para GitHub', () => {
  it('el completo va en 8 bloques; los dirigidos, uno cada 20 specs y hasta 4', () => {
    expect(salidaDeGithub({ modo: 'completo', motivo: '', specs: [] })).toBe(
      `e2e_modo=completo\ne2e_specs=\ne2e_bloques=[1,2,3,4,5,6,7,8]\ne2e_de=${String(BLOQUES_DEL_COMPLETO)}`,
    )
    const specs = (n: number) =>
      Array.from({ length: n }, (_, i) => `e2e/s${String(i)}.spec.ts`)
    expect(
      salidaDeGithub({ modo: 'dirigidos', motivo: '', specs: specs(3) }),
    ).toContain('e2e_bloques=[1]\ne2e_de=1')
    expect(
      salidaDeGithub({ modo: 'dirigidos', motivo: '', specs: specs(41) }),
    ).toContain('e2e_bloques=[1,2,3]\ne2e_de=3')
    expect(
      salidaDeGithub({ modo: 'dirigidos', motivo: '', specs: specs(200) }),
    ).toContain('e2e_de=4')
  })
})
