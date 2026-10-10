import { expect, test, type Page } from '@playwright/test'
import {
  profileWhatsappFacts,
  restoreProfiles,
  setProfileWhatsapp,
  snapshotProfiles,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Un solo WhatsApp por persona (`docs/DECISIONES.md`, 2026-10-10). `public_whatsapp` es la
 * fuente de verdad —lo que exige el sitio y el requisito «Falta el WhatsApp público» de
 * `/configuracion/equipo`— y `social_wa` queda igual. Antes, un asesor que cargaba su WhatsApp
 * en `/perfil` seguía figurando sin WhatsApp público para el admin.
 *
 * Lo que se mide es lo que guarda la BASE, y lo que ve el admin de Equipo.
 */
test.use({ storageState: { cookies: [], origins: [] } })

/** Diego Vargas: asesor, con handle, perfil público apagado. */
const ASESOR = 'asesor3@importadora.bo'
const ADMIN = 'admin@importadora.bo'
const NUMERO = '+59171234567'

let snapshot: string

test.beforeAll(() => {
  snapshot = snapshotProfiles([ASESOR])
})

test.afterEach(() => {
  restoreProfiles(snapshot)
})

function saveBar(page: Page) {
  return page.getByTestId('perfil-save-bar')
}

async function openPerfil(page: Page) {
  await loginAs(page, ASESOR)
  await page.goto('/perfil')
  await page.waitForLoadState('networkidle')
  await expect(page.locator('#social-form')).toBeVisible()
}

/** El drawer del asesor en `/configuracion/equipo`, abierto por su fila. */
async function openDrawer(page: Page) {
  await page.goto('/configuracion/equipo')
  await page.waitForLoadState('networkidle')
  await page
    .getByText(ASESOR, { exact: true })
    .filter({ visible: true })
    .first()
    .click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByTestId('public-profile-checklist')).toBeVisible()
  return dialog
}

test('el asesor carga su WhatsApp en /perfil con espacios y en Equipo deja de faltar', async ({
  page,
  browser,
}) => {
  setProfileWhatsapp(ASESOR, {
    publicWhatsapp: null,
    socialWa: null,
    isPublicProfile: false,
  })

  // Antes: el admin ve el requisito sin cumplir y no puede prender el interruptor.
  const adminContext = await browser.newContext()
  const adminPage = await adminContext.newPage()
  await loginAs(adminPage, ADMIN)
  let dialog = await openDrawer(adminPage)
  await expect(dialog.getByText('Falta el WhatsApp público')).toBeVisible()
  await expect(
    dialog.getByRole('checkbox', { name: /Puede firmar guías del blog/ }),
  ).toBeDisabled()
  await expect(
    dialog.getByText('lo puede cargar el propio asesor'),
  ).toBeVisible()

  // El asesor lo carga como lo escribe la gente.
  await openPerfil(page)
  await expect(
    page.getByText('Es el número que usa el sitio para contactarte.'),
  ).toBeVisible()
  await page.locator('[name=social_wa]').fill('+591 7123 4567')
  await expect(saveBar(page)).toContainText('1 cambio sin guardar · WhatsApp')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(saveBar(page)).toBeHidden()

  // En la base son el mismo número, normalizado, en las dos columnas.
  expect(profileWhatsappFacts(ASESOR)).toEqual({
    publicWhatsapp: NUMERO,
    socialWa: NUMERO,
    isPublicProfile: false,
  })

  // Después: el requisito se cumple y el interruptor se puede prender.
  dialog = await openDrawer(adminPage)
  await expect(dialog.getByText('Tiene WhatsApp público')).toBeVisible()
  await expect(dialog.getByText('Falta el WhatsApp público')).toHaveCount(0)
  await expect(
    dialog.getByText('lo puede cargar el propio asesor'),
  ).toHaveCount(0)
  await expect(
    dialog.getByRole('checkbox', { name: /Puede firmar guías del blog/ }),
  ).toBeEnabled()
  await adminContext.close()
})

test('con el perfil público activo, vaciar el WhatsApp se rechaza en la barra y no cambia nada', async ({
  page,
}) => {
  const activo = {
    publicWhatsapp: '+59171112222',
    socialWa: '+59171112222',
    isPublicProfile: true,
  }
  setProfileWhatsapp(ASESOR, activo)

  await openPerfil(page)
  await expect(page.locator('[name=social_wa]')).toHaveValue('+59171112222')

  await page.locator('[name=social_wa]').fill('')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  await expect(saveBar(page).getByRole('alert')).toContainText(
    'no se puede dejar sin el WhatsApp público',
  )
  await expect(saveBar(page)).toContainText('1 cambio sin guardar · WhatsApp')
  await expect(page.locator('[name=social_wa]')).toHaveValue('')
  expect(profileWhatsappFacts(ASESOR)).toEqual(activo)

  // Un número distinto sí se puede, y deja las dos columnas iguales.
  await page.locator('[name=social_wa]').fill('+591 7222 3333')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(saveBar(page)).toBeHidden()
  expect(profileWhatsappFacts(ASESOR)).toEqual({
    ...activo,
    publicWhatsapp: '+59172223333',
    socialWa: '+59172223333',
  })
})

test('un número que no es válido: mensaje en la barra, nada se envía a la base', async ({
  page,
}) => {
  const antes = {
    publicWhatsapp: null,
    socialWa: null,
    isPublicProfile: false,
  }
  setProfileWhatsapp(ASESOR, antes)

  await openPerfil(page)
  await page.locator('[name=social_wa]').fill('1234')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  await expect(saveBar(page).getByRole('alert')).toContainText(
    'de 8 a 15 dígitos',
  )
  await expect(page.locator('[name=social_wa]')).toHaveValue('1234')
  expect(profileWhatsappFacts(ASESOR)).toEqual(antes)
})
