import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDocumentosByPrefix,
  cleanupPartsKeysRoleFixture,
  createDocumentosFixture,
  createPartsKeysRoleFixture,
  documentosProjectIds,
  partDocumentsOf,
  partItemStateName,
  partsObjectPaths,
  seedPartDocument,
  type DocumentosFixture,
} from './fixtures/db'
import { gotoItemDrawer, waitForItemDrawer } from './fixtures/drawer'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de B6 (`docs/repuestos-y-flujos.md` §6.4, §12): los
 * documentos de un repuesto. El caso del criterio de terminado: **subir un PDF a
 * un repuesto y que eso destrabe la fase que lo pedía**, con el archivo de verdad
 * en Storage (bucket `vehicle-files`, bajo `parts/`).
 *
 * Una fixture por test (dos fases propias; el destino pide un PDF de un tipo propio;
 * un proyecto con dos repuestos): nada del seed se toca y cada test empieza igual.
 */

const SUPABASE_URL = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? ''
const KEY = process.env['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ?? ''
const PDF = path.join(__dirname, 'fixtures', 'sample.pdf')

let fx: DocumentosFixture

/**
 * Borra de Storage —por la API, como el dueño, con la política de `parts/` de B6—
 * lo que el test subió: así se va también el archivo del disco y no sólo su fila.
 */
async function removeUploadedObjects(): Promise<void> {
  const paths = documentosProjectIds().flatMap((id) => partsObjectPaths(id))
  if (paths.length === 0) {
    return
  }
  const client = createClient(SUPABASE_URL, KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await client.auth.signInWithPassword({
    email: 'owner@importadora.bo',
    password: 'password123',
  })
  if (error) {
    throw new Error(`No se pudo entrar como el dueño: ${error.message}`)
  }
  await client.storage.from('vehicle-files').remove(paths)
}

test.beforeEach(() => {
  fx = createDocumentosFixture()
})
test.afterEach(async () => {
  await removeUploadedObjects()
  cleanupDocumentosByPrefix()
})
test.afterAll(async () => {
  await removeUploadedObjects()
  cleanupDocumentosByPrefix()
})

function sheet(page: Page) {
  return page.getByRole('region', { name: 'Repuestos del proyecto' })
}

function drawer(page: Page): Locator {
  return page.getByRole('dialog')
}

function documents(page: Page): Locator {
  return page.getByRole('region', { name: 'Documentos' })
}

function row(page: Page, text: string) {
  return sheet(page).locator('tr[data-item-row]', { hasText: text })
}

async function openItem(page: Page, itemId: string) {
  await gotoItemDrawer(
    page,
    `/repuestos/proyectos/${fx.projectId}?item=${itemId}`,
  )
  await expect(documents(page)).toBeVisible()
}

test('subir un PDF a un repuesto y aprobarlo destraba la fase que lo pedía', async ({
  page,
}) => {
  await openItem(page, fx.itemId)

  // La próxima fase pide un PDF: lo dice, con lo que pide y lo que falta.
  const docs = documents(page)
  await expect(docs.getByText(`Para pasar a «${fx.names.dest}»`)).toBeVisible()
  await expect(
    docs.locator('[data-requirement-type]').getByText(fx.names.docType),
  ).toBeVisible()
  // `createDocumentosFixture` pide mín. 1 y máx. 1: «un archivo».
  await expect(docs.locator('[data-requirement-caption]')).toHaveText(
    'PDF · exactamente 1',
  )
  await expect(docs.locator('[data-requirement-progress]')).toContainText(
    '0 de 1 aprobados',
  )

  // Sin el documento, mover se rechaza, con el motivo a la vista.
  const move = async () => {
    await page.getByLabel('Mover a').selectOption({ label: fx.names.dest })
    await page.getByRole('button', { name: 'Mover', exact: true }).click()
  }
  await move()
  await expect(
    drawer(page).getByRole('alert').filter({ hasText: 'Faltan documentos' }),
  ).toHaveText(
    // El detalle de formato es el de la base (el mismo que dice vehículos).
    `Faltan documentos obligatorios para "${fx.names.dest}": ${fx.names.docType} (sólo application/pdf)`,
  )
  expect(partItemStateName(fx.itemId)).toBe(fx.names.init)

  // Subir: elegir el archivo NO lo sube (commit diferido); «Subir» sí.
  await docs
    .getByRole('button', { name: `Agregar archivos a ${fx.names.docType}` })
    .click()
  await docs
    .getByLabel(`Elegir archivos de ${fx.names.docType}`)
    .setInputFiles(PDF)
  await expect(docs.locator('[data-staged-file]')).toHaveCount(1)
  expect(partDocumentsOf(fx.itemId)).toEqual([])
  await docs.getByRole('button', { name: 'Subir', exact: true }).click()

  // Quedó como «Por revisar», que todavía NO cuenta: mover sigue rechazado.
  const file = docs.locator('[data-document-status="uploaded"]')
  await expect(file).toContainText('sample.pdf')
  await expect(file).toContainText('Por revisar')
  await expect(docs.locator('[data-requirement-progress]')).toContainText(
    '0 de 1 aprobados',
  )
  await move()
  await expect(
    drawer(page).getByRole('alert').filter({ hasText: 'Faltan documentos' }),
  ).toBeVisible()
  expect(partItemStateName(fx.itemId)).toBe(fx.names.init)

  // El archivo está de verdad en Storage, bajo parts/{proyecto}/{ítem}/, y la base
  // sabe quién lo subió sin que el navegador lo haya mandado.
  const [uploaded] = partDocumentsOf(fx.itemId)
  expect(uploaded).toMatchObject({
    filename: 'sample.pdf',
    status: 'uploaded',
    mimeType: 'application/pdf',
    uploadedBy: 'owner@importadora.bo',
    reviewedBy: null,
    deleted: false,
    objectExists: true,
  })
  expect(
    uploaded!.storagePath.startsWith(`parts/${fx.projectId}/${fx.itemId}/`),
  ).toBe(true)

  // Aprobar lo cuenta; la base sella quién.
  await docs.getByRole('button', { name: 'Aprobar sample.pdf' }).click()
  await expect(docs.locator('[data-requirement-progress]')).toContainText(
    '1 de 1 aprobados',
  )
  await expect(docs.locator('[data-requirement-met="true"]')).toBeVisible()
  expect(partDocumentsOf(fx.itemId)[0]).toMatchObject({
    status: 'approved',
    reviewedBy: 'owner@importadora.bo',
  })

  // Y ahora la fase se destraba.
  await move()
  await expect.poll(() => partItemStateName(fx.itemId)).toBe(fx.names.dest)
})

test('el indicador de la hoja cuenta, por repuesto, los requisitos de la próxima fase que ya se cumplen', async ({
  page,
}) => {
  seedPartDocument(fx, fx.itemId, 'approved')
  await page.goto(`/repuestos/proyectos/${fx.projectId}`)

  const withDoc = row(page, fx.names.item).locator('[data-doc-indicator]')
  const without = row(page, fx.names.itemOther).locator('[data-doc-indicator]')
  await expect(withDoc).toHaveText('1/1')
  await expect(withDoc).toHaveAttribute('data-doc-tone', 'ok')
  await expect(without).toHaveText('0/1')
  await expect(without).toHaveAttribute('data-doc-tone', 'missing')

  // Un archivo subido pero sin revisar todavía no cuenta.
  seedPartDocument(fx, fx.itemOtherId, 'uploaded')
  await page.reload()
  await expect(without).toHaveText('0/1')

  // El indicador abre el drawer, donde se sube.
  await without.click()
  await waitForItemDrawer(page)
  await expect(page).toHaveURL(new RegExp(`item=${fx.itemOtherId}`))
  await expect(documents(page)).toBeVisible()
})

test('un archivo que no es del formato que pide el documento se marca y no se sube', async ({
  page,
}) => {
  await openItem(page, fx.itemId)
  const docs = documents(page)
  await docs
    .getByRole('button', { name: `Agregar archivos a ${fx.names.docType}` })
    .click()
  await docs
    .getByLabel(`Elegir archivos de ${fx.names.docType}`)
    .setInputFiles({
      name: 'foto.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('no importa'),
    })

  await expect(docs.getByText('Este documento pide PDF.')).toBeVisible()
  await expect(
    docs.getByRole('button', { name: 'Subir', exact: true }),
  ).toBeDisabled()
  expect(partDocumentsOf(fx.itemId)).toEqual([])

  // Cancelar no deja nada.
  await docs.getByRole('button', { name: 'Cancelar' }).click()
  await expect(docs.locator('form')).toHaveCount(0)
  expect(partsObjectPaths(fx.projectId)).toEqual([])
})

test('borrar un documento es suave: deja de contar y de verse, la fila queda', async ({
  page,
}) => {
  const id = seedPartDocument(fx, fx.itemId, 'approved', 'borrame.pdf')
  await openItem(page, fx.itemId)
  const docs = documents(page)
  await expect(docs.locator('[data-requirement-progress]')).toContainText(
    '1 de 1 aprobados',
  )

  await docs.getByRole('button', { name: 'Borrar borrame.pdf' }).click()
  await page.getByRole('button', { name: 'Borrar', exact: true }).click()

  await expect(docs.getByText('borrame.pdf')).toHaveCount(0)
  await expect(docs.locator('[data-requirement-progress]')).toContainText(
    '0 de 1 aprobados',
  )
  expect(partDocumentsOf(fx.itemId)).toMatchObject([
    { filename: 'borrame.pdf', deleted: true },
  ])
  expect(id).toBeTruthy()
})

test.describe('quien sólo puede leer repuestos', () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  const keys = createPartsKeysRoleFixtureHolder()

  test.afterEach(() => keys.cleanup())

  test('ve los documentos pero no puede subir, aprobar ni borrar', async ({
    page,
  }) => {
    seedPartDocument(fx, fx.itemId, 'uploaded', 'solo-lectura.pdf')
    keys.create(['parts.project.read'])
    await loginAs(page, 'asesor1@importadora.bo')
    await gotoItemDrawer(
      page,
      `/repuestos/proyectos/${fx.projectId}?item=${fx.itemId}`,
    )

    const docs = documents(page)
    await expect(docs.getByText('solo-lectura.pdf')).toBeVisible()
    await expect(docs.getByText('Por revisar').first()).toBeVisible()
    await expect(docs.getByRole('button', { name: /^Agregar/ })).toHaveCount(0)
    await expect(docs.getByRole('button', { name: /^Aprobar/ })).toHaveCount(0)
    await expect(docs.getByRole('button', { name: /^Rechazar/ })).toHaveCount(0)
    await expect(docs.getByRole('button', { name: /^Borrar/ })).toHaveCount(0)
    await expect(docs.locator('select')).toHaveCount(0)
  })
})

/** El rol aditivo de esta describe: se crea dentro del test y se limpia siempre. */
function createPartsKeysRoleFixtureHolder() {
  let created: ReturnType<typeof createPartsKeysRoleFixture> | null = null
  return {
    create(keys: string[]) {
      created = createPartsKeysRoleFixture('asesor1@importadora.bo', keys, 'b6')
    },
    cleanup() {
      if (created) {
        cleanupPartsKeysRoleFixture(created)
        created = null
      }
    },
  }
}
