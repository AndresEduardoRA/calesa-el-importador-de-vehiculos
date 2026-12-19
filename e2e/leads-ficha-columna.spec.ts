import { execFileSync } from 'node:child_process'
import { expect, test, type Page } from '@playwright/test'
import { loginAs } from './fixtures/login'
import { CONTENEDOR_DB } from './fixtures/stack'

/**
 * La columna derecha de la ficha del lead (`/leads/[id]`): «Información del lead» abierta, «Acciones» y «Registro»
 * cerradas, sin repetir lo de la cabecera, y lo que ve quien no tiene permisos. El seed no trae leads: cada test crea
 * los suyos por `psql`, todos creados por `asesor1`.
 */

test.use({ storageState: { cookies: [], origins: [] } })

const PREFIX = 'E2E COLUMNA'
const ASESOR = 'asesor1@importadora.bo'
const NOTES = 'Busca una vagoneta híbrida.\nPrefiere que la llamen de tarde.'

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
    ],
    { input: sql, encoding: 'utf8' },
  ).trim()
}

const profileId = (email: string) =>
  `(select id from profiles where email = '${email}')`

/** Un lead de `asesor1` con teléfonos, notas, datos y una etiqueta. */
function seedFullLead(): string {
  const id = psql(`
    insert into leads
      (full_name, primary_phone, created_by, origin, age, gender, city, country, address, notes)
    values ('${PREFIX} completo', '+59171230001', ${profileId(ASESOR)}, 'whatsapp', 34, 'female',
            'Santa Cruz', 'Bolivia', 'Av. San Martín 123', E'${NOTES.replace('\n', '\\n')}')
    returning id`)
  psql(`
    insert into lead_phones (lead_id, phone, label) values ('${id}', '+59176540002', 'Oficina');
    with t as (
      insert into lead_tags (owner_id, name, color)
      values (${profileId(ASESOR)}, '${PREFIX} VIP', '#b45309') returning id
    )
    insert into lead_tag_assignments (lead_id, tag_id) select '${id}', id from t;`)
  return id
}

/** Un lead de `asesor1` sin notas, datos ni etiquetas. */
function seedEmptyLead(): string {
  return psql(`
    insert into leads (full_name, primary_phone, created_by, country)
    values ('${PREFIX} vacío', '+59171230003', ${profileId(ASESOR)}, null)
    returning id`)
}

function cleanup(): void {
  psql(`
    delete from leads where full_name like '${PREFIX}%';
    delete from lead_tags where name like '${PREFIX}%';`)
}

test.beforeEach(cleanup)
test.afterAll(cleanup)

/** Acotado a `main`: mientras la ruta hace streaming hay una copia oculta fuera de él. */
function section(page: Page, title: string) {
  return page
    .getByRole('main')
    .locator('details')
    .filter({
      has: page.locator('summary', { hasText: title }),
    })
}

const info = (page: Page) => section(page, 'Información del lead')
/** La columna entera: el contenedor de las secciones. */
const column = (page: Page) => info(page).locator('..')
const blockTitles = (page: Page) =>
  info(page).getByRole('heading', { level: 3 })

test('tres secciones: la información abierta, acciones y registro cerrados, sin repetir la cabecera', async ({
  page,
}) => {
  const leadId = seedFullLead()
  await loginAs(page, ASESOR)
  await page.goto(`/leads/${leadId}`)

  await expect(column(page).locator('summary')).toHaveText([
    'Información del lead',
    'Acciones',
    'Registro',
  ])
  await expect(info(page)).toHaveAttribute('open')
  await expect(section(page, 'Acciones')).not.toHaveAttribute('open')
  await expect(section(page, 'Registro')).not.toHaveAttribute('open')

  await expect(blockTitles(page)).toHaveText([
    'Contacto',
    'Notas',
    'Etiquetas',
    'Datos',
  ])
  await expect(
    info(page).getByRole('link', { name: '+59171230001' }),
  ).toHaveAttribute('href', 'https://wa.me/59171230001')
  await expect(
    info(page).getByRole('link', { name: '+59176540002' }),
  ).toHaveAttribute('href', 'https://wa.me/59176540002')
  await expect(info(page).getByText('(Oficina)')).toBeVisible()
  await expect(info(page).getByText(NOTES)).toBeVisible()
  await expect(info(page).getByText(`${PREFIX} VIP`)).toBeVisible()
  await expect(
    info(page).getByRole('button', { name: 'Asignar etiqueta' }),
  ).toBeVisible()
  await expect(info(page).locator('dt')).toHaveText([
    'Edad',
    'Género',
    'Ubicación',
    'Dirección',
  ])
  await expect(info(page).getByText('Santa Cruz, Bolivia')).toBeVisible()
  // Con notas, el editor se abre desde la cabecera.
  await expect(
    info(page).getByRole('button', { name: 'Agregar notas' }),
  ).toHaveCount(0)

  await section(page, 'Acciones').locator('summary').click()
  await expect(
    page.getByRole('button', { name: 'Transferir propiedad' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Compartir con asesor' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Dar acceso al portal' }),
  ).toBeVisible()

  await section(page, 'Registro').locator('summary').click()
  const registro = section(page, 'Registro')
  await expect(registro.getByText('Creado', { exact: true })).toBeVisible()
  await expect(registro.getByText('Actualizado', { exact: true })).toBeVisible()
  await expect(registro.getByText(leadId.slice(0, 8))).toBeVisible()
  // Es su propio lead: no hay «Creado por».
  await expect(registro.getByText('Creado por')).toHaveCount(0)

  // Tipo, origen y número viven en la cabecera y no se repiten.
  const seq = psql(`select creator_seq from leads where id = '${leadId}'`)
  await expect(page.getByText(`#${seq}`, { exact: true })).toHaveCount(1)
  for (const repeated of ['Tipo', 'Origen', 'Número', 'WhatsApp', `#${seq}`]) {
    await expect(column(page).getByText(repeated, { exact: true })).toHaveCount(
      0,
    )
  }
})

test('lead sin datos: no se dibujan bloques vacíos y «Agregar notas» abre el editor', async ({
  page,
}) => {
  const leadId = seedEmptyLead()
  await loginAs(page, ASESOR)
  await page.goto(`/leads/${leadId}`)

  await expect(blockTitles(page)).toHaveText(['Contacto', 'Notas', 'Etiquetas'])
  await info(page).getByRole('button', { name: 'Agregar notas' }).click()

  const notes = page.getByPlaceholder('Observaciones, intereses, referencias…')
  await notes.fill(`${PREFIX} nota nueva`)
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  await expect(notes).toHaveCount(0)
  await expect(info(page).getByText(`${PREFIX} nota nueva`)).toBeVisible()
  await expect(
    info(page).getByRole('button', { name: 'Agregar notas' }),
  ).toHaveCount(0)
})

test('a 390 px, notas muy largas y dirección larga no ensanchan la página', async ({
  page,
}) => {
  const leadId = seedEmptyLead()
  psql(`
    update leads set
      notes = repeat('Nota larga del lead. ', 120) || repeat('x', 150) || ' FIN DE LA NOTA',
      address = repeat('Edificio Torres del Sol, ', 8) || repeat('y', 90)
    where id = '${leadId}'`)
  await page.setViewportSize({ width: 390, height: 844 })
  await loginAs(page, ASESOR)
  await page.goto(`/leads/${leadId}`)

  await expect(info(page).getByText('FIN DE LA NOTA')).toBeVisible()
  await expect(info(page).locator('dt')).toHaveText(['Dirección'])
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0)
  // Nada queda cortado dentro de la tarjeta (tiene `overflow-hidden`).
  expect(
    await info(page).evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(0)
})

test('asesor con acceso compartido: sin transferir, compartir ni «Creado por»', async ({
  page,
}) => {
  const leadId = seedFullLead()
  psql(`
    insert into lead_advisors (lead_id, advisor_id, access_type)
    values ('${leadId}', ${profileId('asesor2@importadora.bo')}, 'shared')`)
  await loginAs(page, 'asesor2@importadora.bo')
  await page.goto(`/leads/${leadId}`)

  await section(page, 'Acciones').locator('summary').click()
  await expect(
    page.getByRole('button', { name: 'Dar acceso al portal' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Transferir propiedad' }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Compartir con asesor' }),
  ).toHaveCount(0)

  await section(page, 'Registro').locator('summary').click()
  await expect(section(page, 'Registro').getByText('ID')).toBeVisible()
  await expect(page.getByText('Creado por')).toHaveCount(0)
})

test('asesor que perdió el acceso: teléfono oculto y aviso', async ({
  page,
}) => {
  const leadId = seedFullLead()
  psql(`
    update lead_advisors set revoked_at = now()
    where lead_id = '${leadId}' and advisor_id = ${profileId(ASESOR)}`)
  await loginAs(page, ASESOR)
  await page.goto(`/leads/${leadId}`)

  await expect(
    info(page).getByText('No tienes acceso a este lead.'),
  ).toBeVisible()
  await expect(info(page).locator('a[href^="https://wa.me/"]')).toHaveCount(0)
  await expect(page.getByText('+59171230001')).toHaveCount(0)
})

test('admin en un lead ajeno: sólo lectura y «Creado por» con nombre', async ({
  page,
}) => {
  const fullId = seedFullLead()
  const emptyId = seedEmptyLead()
  await loginAs(page, 'admin@importadora.bo')

  await page.goto(`/leads/${fullId}`)
  await expect(blockTitles(page)).toHaveText(['Contacto', 'Notas', 'Datos'])
  await section(page, 'Registro').locator('summary').click()
  const author = psql(
    `select full_name from profiles where email = '${ASESOR}'`,
  )
  await expect(section(page, 'Registro')).toContainText(`Creado por${author}`)

  // Sin notas y sin poder escribir: ni el bloque ni «Agregar notas».
  await page.goto(`/leads/${emptyId}`)
  await expect(blockTitles(page)).toHaveText(['Contacto'])
  await expect(page.getByRole('button', { name: 'Agregar notas' })).toHaveCount(
    0,
  )
})
