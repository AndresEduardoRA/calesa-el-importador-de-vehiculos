import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { loginAs } from './fixtures/login'
import { CONTENEDOR_DB } from './fixtures/stack'

/**
 * Regresión del commit perdido tras una action (vercel/next.js#98303, `docs/DECISIONES.md`
 * 2026-10-05): en la app compilada, una action que revalida la página a veces no llegaba a
 * la pantalla —React renderizaba el árbol nuevo y nunca hacía commit—. Pasó en Repuestos
 * con dos `<Suspense>` en la página; `/leads/[id]` tiene el suyo de ruta (`loading.tsx`) y
 * es la otra pantalla con ese riesgo. Medido 10/10 sin fallos antes de entrar a la suite.
 *
 * Registra un contacto y espera verlo en «Seguimiento», que se pinta desde las props del
 * servidor (`FollowUpsCard` no guarda copia). Sin commit, el resumen no aparece.
 */

// Un lead que creó `asesor1`: sólo quien lo creó (o quien ve su teléfono) registra contactos.
// El seed no trae leads: el spec crea el suyo.
let leadId = ''

test.use({ storageState: { cookies: [], origins: [] } })
const PREFIX = 'E2E RIESGO LEADS'

function psql(sql: string): string {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      CONTENEDOR_DB,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-qAt',
      '-c',
      sql,
    ],
    { encoding: 'utf8' },
  ).trim()
}

test.beforeAll(() => {
  psql(`delete from leads where full_name like '${PREFIX}%'`)
  leadId = psql(`
    insert into leads (full_name, primary_phone, created_by)
    select '${PREFIX} lead', '+5917${String(Date.now()).slice(-7)}', id
      from profiles where email = 'asesor1@importadora.bo'
    returning id`).split('\n')[0] as string
})

test.afterEach(() => {
  psql(`delete from follow_ups where summary like '${PREFIX}%'`)
})

test.afterAll(() => {
  psql(`delete from leads where full_name like '${PREFIX}%'`)
})

test('registrar un contacto en la ficha del lead: aparece en «Seguimiento»', async ({
  page,
}, testInfo) => {
  await loginAs(page, 'asesor1@importadora.bo')
  const summary = `${PREFIX} ${testInfo.repeatEachIndex} ${Date.now()}`
  await page.goto(`/leads/${leadId}`)
  await page.getByRole('button', { name: 'Registrar contacto' }).click()
  // El `Modal` no expone `role="dialog"`: el formulario se ubica por su campo.
  const field = page.getByPlaceholder('¿Qué pasó en este contacto?')
  await field.fill(summary)
  await page
    .locator('form', { has: field })
    .getByRole('button', { name: 'Guardar' })
    .click()

  // Lo guardó la base…
  await expect
    .poll(() =>
      psql(`select count(*) from follow_ups where summary = '${summary}'`),
    )
    .toBe('1')
  // …y la pantalla lo muestra (sin commit del árbol nuevo, no aparece).
  await expect(field).toHaveCount(0)
  await expect(page.getByText(summary, { exact: true })).toBeVisible()
})
