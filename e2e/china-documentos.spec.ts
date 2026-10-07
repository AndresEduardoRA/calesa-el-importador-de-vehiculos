import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  chinaDocumentTypeNames,
  chinaDocumentsOf,
  chinaFirstDocumentId,
  chinaObjectPaths,
  chinaObjectRefcount,
  chinaRpcError,
  chinaUnitStateName,
  cleanupChinaDocumentos,
  cleanupPartsKeysRoleFixture,
  createChinaDocumentosFixture,
  createChinaKeysRoleFixture,
  requireChinaBlPdf,
  seedChinaDocument,
  type ChinaDocumentosFixture,
  type PartsKeysRoleFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de C5 (`docs/flujos-por-origen.md` §2.6, §6.3, §12): los documentos de la unidad
 * China. Cada bloque es un punto del «terminado» de C5:
 *
 *  - OWNER, el catálogo propio de tipos de documento (`/china/tipos-de-documento`): crear, renombrar,
 *    ordenar, desactivar y borrar; uno en uso no se borra.
 *  - OWNER, **«BL (sólo PDF)» bloquea hasta que se aprueba un PDF**: el requisito se arma desde la
 *    pantalla de configuración; la ficha lo anticipa; una imagen no se sube; un PDF subido sin revisar
 *    sigue bloqueando (y la base dice por qué); aprobado, la unidad se mueve. El archivo está de verdad
 *    en Storage bajo `china/{unidad}/`, la base sabe quién lo subió, y borrarlo es suave (el objeto queda
 *    y el refcount lo cuenta) — pero sólo con la unidad FUERA de la fase que lo exige: mientras siga
 *    en ella la base lo rechaza (H2, `docs/DECISIONES.md`, 2026-10-04).
 *  - UN ROL con sólo `china.unit.read`: ve los documentos y abre el archivo, sin ningún control; la
 *    página de tipos de documento es un 404.
 *  - **STORAGE por la API real, con cada rol**: subir, bajar y borrar un documento de USA da lo de
 *    siempre (dueño, admin, un asesor sin claves y un rol adicional con `logistics.document.write`);
 *    con sólo `logistics.document.write` no se sube ni se borra en `china/`, y con sólo
 *    `china.document.write` no se toca nada fuera de `china/`.
 *  - Una unidad con documentos no se borra.
 *
 * `workers: 1` (`playwright.config.ts`): este spec escribe estado real en la base local de este dev.
 */

const SUPABASE_URL = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? ''
const KEY = process.env['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ?? ''
const PDF = path.join(__dirname, 'fixtures', 'sample.pdf')
const BUCKET = 'vehicle-files'

let fx: ChinaDocumentosFixture
/** Los objetos que el spec subió a mano por la API (USA y China): se borran al final por la API. */
const uploadedByApi = new Set<string>()
const roleFixtures: PartsKeysRoleFixture[] = []

async function signIn(email: string) {
  const client = createClient(SUPABASE_URL, KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await client.auth.signInWithPassword({
    email,
    password: 'password123',
  })
  if (error) {
    throw new Error(`No se pudo entrar como ${email}: ${error.message}`)
  }
  return client
}

/** Borra de Storage —por la API, como el dueño— lo que el test subió: así se va también el archivo del disco. */
async function removeUploadedObjects(): Promise<void> {
  const paths = [...new Set([...chinaObjectPaths(), ...uploadedByApi])]
  uploadedByApi.clear()
  if (paths.length === 0) {
    return
  }
  const owner = await signIn('owner@importadora.bo')
  await owner.storage.from(BUCKET).remove(paths)
}

function dropRoles() {
  for (const r of roleFixtures.splice(0)) {
    cleanupPartsKeysRoleFixture(r)
  }
}

test.beforeEach(() => {
  fx = createChinaDocumentosFixture()
})
test.afterEach(async () => {
  await removeUploadedObjects()
  dropRoles()
  cleanupChinaDocumentos()
})
test.afterAll(async () => {
  await removeUploadedObjects()
  dropRoles()
  cleanupChinaDocumentos()
})

function documents(page: Page): Locator {
  return page.getByRole('region', { name: 'Documentos' })
}

async function openUnit(page: Page) {
  await page.goto(`/china/unidades/${fx.unitId}`)
  await expect(documents(page)).toBeVisible()
}

// ───────────────────────────────────────────────────────────────────────────
// El catálogo propio de tipos de documento
// ───────────────────────────────────────────────────────────────────────────

test.describe('owner: el catálogo de tipos de documento', () => {
  test('crear, repetir, renombrar, ordenar, desactivar y borrar; uno en uso no se borra', async ({
    page,
  }) => {
    const created = `E2E C5 Nuevo ${Date.now()}`
    const renamed = `${created} renombrado`

    await page.goto('/china/tipos-de-documento')
    await expect(
      page.getByRole('heading', { name: 'Tipos de documento', level: 1 }),
    ).toBeVisible()
    // Está en el menú de la sección, y los dos tipos de la fixture se ven.
    await expect(
      page
        .getByRole('navigation')
        .getByRole('link', { name: 'Tipos de documento' })
        .first(),
    ).toBeVisible()
    await expect(page.getByText(fx.names.typeBl, { exact: true })).toBeVisible()
    await expect(
      page.getByText(fx.names.typeOther, { exact: true }),
    ).toBeVisible()

    // Crear uno con descripción.
    await page
      .getByRole('button', { name: 'Agregar tipo de documento' })
      .click()
    await page.getByLabel('Nombre').fill(created)
    await page.getByLabel('Descripción').fill('Conocimiento de embarque')
    await page.getByRole('button', { name: 'Crear' }).click()
    await expect(page.getByText(created, { exact: true })).toBeVisible()
    await expect(page.getByText('Conocimiento de embarque')).toBeVisible()
    expect(chinaDocumentTypeNames()).toContain(created)

    // Repetirlo (sin distinguir mayúsculas) lo dice la base, en castellano, y no crea otro.
    await page
      .getByRole('button', { name: 'Agregar tipo de documento' })
      .click()
    await page.getByLabel('Nombre').fill(created.toUpperCase())
    await page.getByRole('button', { name: 'Crear' }).click()
    await expect(
      page
        .getByRole('region', { name: 'Tipos de documento de China' })
        .getByRole('alert'),
    ).toContainText('en los tipos de documento de China')
    await page.getByRole('button', { name: 'Cancelar' }).click()
    expect(
      chinaDocumentTypeNames().filter(
        (n) => n.toLowerCase() === created.toLowerCase(),
      ),
    ).toHaveLength(1)

    // Renombrar.
    await page.getByRole('button', { name: `Editar ${created}` }).click()
    await page.getByLabel('Nombre').fill(renamed)
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText(renamed, { exact: true })).toBeVisible()
    expect(chinaDocumentTypeNames()).toContain(renamed)

    // Ordenar: bajar «BL» lo pone después de «Factura».
    const order = () =>
      chinaDocumentTypeNames().filter(
        (n) => n === fx.names.typeBl || n === fx.names.typeOther,
      )
    expect(order()).toEqual([fx.names.typeBl, fx.names.typeOther])
    await page.getByRole('button', { name: `Bajar ${fx.names.typeBl}` }).click()
    await expect.poll(order).toEqual([fx.names.typeOther, fx.names.typeBl])

    // Desactivar: pasa a «Desactivados» y se puede reactivar.
    await page.getByRole('button', { name: `Desactivar ${renamed}` }).click()
    await expect(page.getByText('Desactivados')).toBeVisible()
    await expect(
      page.getByRole('button', { name: `Reactivar ${renamed}` }),
    ).toBeVisible()
    await page.getByRole('button', { name: `Reactivar ${renamed}` }).click()
    await expect(page.getByText('Desactivados')).toHaveCount(0)

    // Uno en uso (lo pide una fase) no se borra: se lee cuántas filas lo usan y no hay «Eliminar».
    requireChinaBlPdf(fx)
    await page.reload()
    await expect(
      page.getByRole('button', { name: `Editar ${fx.names.typeBl}` }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: `Eliminar ${fx.names.typeBl}` }),
    ).toHaveCount(0)
    await expect(page.getByText('En uso: 1 referencia').first()).toBeVisible()

    // Uno libre sí: confirma y se va.
    await page.getByRole('button', { name: `Eliminar ${renamed}` }).click()
    await page.getByRole('button', { name: 'Eliminar', exact: true }).click()
    await expect(page.getByText(renamed, { exact: true })).toHaveCount(0)
    expect(chinaDocumentTypeNames()).not.toContain(renamed)
  })

  test('la pantalla de configuración ofrece «Documento» en China y enlaza al catálogo', async ({
    page,
  }) => {
    await page.goto('/configuracion/flujos?flujo=china')
    await expect(
      page.getByRole('heading', { name: 'El camino de la unidad China' }),
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Catálogo de documentos' }),
    ).toHaveAttribute('href', '/china/tipos-de-documento')
  })
})

// ───────────────────────────────────────────────────────────────────────────
// El criterio: «BL (sólo PDF)» bloquea hasta que se aprueba un PDF
// ───────────────────────────────────────────────────────────────────────────

test('«BL (sólo PDF)»: se pide desde la configuración y bloquea la unidad hasta que se aprueba un PDF', async ({
  page,
}) => {
  test.setTimeout(240_000)

  // ── 1. Armar el requisito desde /configuracion/flujos (una pantalla, no SQL) ──────────────────
  await page.goto('/configuracion/flujos?flujo=china')
  await expect(
    page.getByRole('heading', { name: 'El camino de la unidad China' }),
  ).toBeVisible()
  await page
    .getByRole('button', { name: new RegExp(`\\b${fx.names.boat}\\b`) })
    .first()
    .click()
  const req = page
    .locator('section', { hasText: 'Qué pide para entrar' })
    .last()
  await req.getByRole('button', { name: 'Agregar', exact: true }).click()
  // Con documentos, datos y esperas por ofrecer, arranca en «Documento».
  await expect(req.getByRole('radio', { name: 'Documento' })).toBeVisible()
  await req
    .getByLabel('Tipo de documento')
    .selectOption({ label: fx.names.typeBl })
  await req.getByText('Restringir formatos', { exact: true }).click()
  await req.getByText('PDF', { exact: true }).click()
  await req.locator('button:has-text("Agregar")').last().click()
  // Entra como «solo avisa»: se lo hace bloquear a propósito.
  await req.getByRole('button', { name: 'Hacer que bloquee' }).first().click()
  await page.getByRole('button', { name: 'Sí, que bloquee' }).click()
  // Quedó pedido, sólo PDF, un archivo (el alta arranca en máx. 1) y bloqueando (el botón
  // ofrece volver a «solo avisa»).
  await expect(req.getByText('PDF · 1 archivo', { exact: true })).toBeVisible()
  await expect(
    req.getByRole('button', { name: 'Pasar a solo avisa' }),
  ).toBeVisible()
  await expect
    .poll(() =>
      chinaRpcError(
        'owner@importadora.bo',
        `select public.add_china_unit_state_requirement(p_state_id => '${fx.states.boat}'::uuid, p_document_type_id => '${fx.typeBlId}'::uuid)`,
      ),
    )
    // Ya está pedido: pedirlo de nuevo es un duplicado (la base lo dice).
    .toContain('ya es requisito de')

  // ── 2. La ficha lo anticipa, con lo que pide y lo que falta ────────────────────────────────────
  await openUnit(page)
  const docs = documents(page)
  await expect(docs.getByText(`Para pasar a «${fx.names.boat}»`)).toBeVisible()
  // Mín. 1 y máx. 1: lo que arma el alta de la configuración.
  await expect(docs.locator('[data-requirement-caption]')).toHaveText(
    'PDF · exactamente 1',
  )
  await expect(docs.locator('[data-requirement-progress]')).toContainText(
    '0 de 1 aprobados',
  )
  await page.getByLabel('Avanzar a').selectOption({ label: fx.names.boat })
  const reqs = page.getByTestId('requirements')
  await expect(reqs).toContainText(fx.names.typeBl)
  await expect(reqs).toContainText('falta, subilo y aprobalo en Documentos')
  await expect(
    page.getByRole('button', { name: 'Mover', exact: true }),
  ).toBeDisabled()

  // La base dice lo mismo, con su detalle de formato.
  const BLOCKED = `Faltan documentos obligatorios para "${fx.names.boat}": ${fx.names.typeBl} (sólo application/pdf)`
  const move = () =>
    chinaRpcError(
      'owner@importadora.bo',
      `select public.change_china_unit_state('${fx.unitId}'::uuid, '${fx.states.boat}'::uuid)`,
    )
  expect(move()).toBe(BLOCKED)

  // ── 3. Una imagen no se sube para un requisito de PDF ──────────────────────────────────────────
  await docs
    .getByRole('button', { name: `Agregar archivos a ${fx.names.typeBl}` })
    .click()
  await docs.getByLabel(`Elegir archivos de ${fx.names.typeBl}`).setInputFiles({
    name: 'bl.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  })
  await expect(docs.locator('[data-staged-file]')).toHaveCount(1)
  await expect(docs.getByRole('alert')).toContainText('Este documento pide PDF')
  await expect(
    docs.getByRole('button', { name: 'Subir', exact: true }),
  ).toBeDisabled()
  expect(chinaDocumentsOf(fx.unitId)).toEqual([])
  await docs.getByRole('button', { name: 'Quitar bl.jpg' }).click()

  // ── 4. Subir el PDF: elegir NO lo sube (commit diferido); «Subir» sí, y queda «por revisar» ────
  await docs
    .getByLabel(`Elegir archivos de ${fx.names.typeBl}`)
    .setInputFiles(PDF)
  await expect(docs.locator('[data-staged-file]')).toHaveCount(1)
  expect(chinaDocumentsOf(fx.unitId)).toEqual([])
  await docs.getByRole('button', { name: 'Subir', exact: true }).click()
  const file = docs.locator('[data-document-status="uploaded"]')
  await expect(file).toContainText('sample.pdf')
  await expect(file).toContainText('Por revisar')
  await expect(docs.locator('[data-requirement-progress]')).toContainText(
    '0 de 1 aprobados',
  )
  // Subido pero sin revisar todavía NO cuenta: la unidad sigue bloqueada, para la pantalla y para la base.
  expect(move()).toBe(BLOCKED)
  expect(chinaUnitStateName(fx.unitId)).toBe(fx.names.init)

  // El archivo está de verdad en Storage, bajo china/{unidad}/, y la base sabe quién lo subió.
  const [uploaded] = chinaDocumentsOf(fx.unitId)
  expect(uploaded).toMatchObject({
    filename: 'sample.pdf',
    status: 'uploaded',
    mimeType: 'application/pdf',
    uploadedBy: 'owner@importadora.bo',
    reviewedBy: null,
    deleted: false,
    objectExists: true,
  })
  expect(uploaded!.storagePath.startsWith(`china/${fx.unitId}/`)).toBe(true)

  // ── 5. Aprobarlo lo cuenta, y la unidad se mueve ────────────────────────────────────────────────
  await docs.getByRole('button', { name: 'Aprobar sample.pdf' }).click()
  await expect(docs.locator('[data-requirement-progress]')).toContainText(
    '1 de 1 aprobados',
  )
  await expect(docs.locator('[data-requirement-met="true"]')).toBeVisible()
  expect(chinaDocumentsOf(fx.unitId)[0]).toMatchObject({
    status: 'approved',
    reviewedBy: 'owner@importadora.bo',
  })
  await page.getByLabel('Avanzar a').selectOption({ label: fx.names.boat })
  await expect(
    page.getByRole('button', { name: 'Mover', exact: true }),
  ).toBeEnabled()
  await page.getByRole('button', { name: 'Mover', exact: true }).click()
  await expect.poll(() => chinaUnitStateName(fx.unitId)).toBe(fx.names.boat)

  // ── 6. Abrir el archivo: una URL firmada por id de documento, y el PDF baja ────────────────────
  const res = await page.request.get(
    `/api/china/documento-url?doc=${encodeURIComponent(
      chinaFirstDocumentId(fx.unitId) ?? '',
    )}`,
  )
  expect(res.status()).toBe(200)
  const { url } = (await res.json()) as { url: string }
  const download = await page.request.get(url)
  expect(download.status()).toBe(200)
  expect((await download.body()).subarray(0, 4).toString()).toBe('%PDF')

  // ── 7. Con la unidad EN la fase que exige el BL, borrarlo se rechaza (H2) ──────────────────────
  // Lo que la fase pide de forma bloqueante no se puede quitar desde la propia unidad: la base dice
  // qué documento, en qué fase y cuánto quedaría, y el archivo sigue ahí. (Este paso borraba el PDF
  // con la unidad ya en la fase que lo exige; H2, docs/DECISIONES.md, 2026-10-04, lo prohíbe.)
  await page.reload()
  await documents(page)
    .getByRole('button', { name: 'Borrar sample.pdf' })
    .click()
  await page.getByRole('button', { name: 'Borrar', exact: true }).click()
  const rejection = page
    .locator('[data-sonner-toast]')
    .filter({ hasText: 'No se guardó el cambio' })
  await expect(rejection).toBeVisible()
  await expect(rejection).toContainText(fx.names.boat)
  await expect(rejection).toContainText(fx.names.typeBl)
  await expect(rejection).toContainText('quedaría en 0 de 1')
  await expect(documents(page).locator('[data-document-id]')).toHaveCount(1)
  expect(chinaDocumentsOf(fx.unitId)[0]).toMatchObject({
    status: 'approved',
    deleted: false,
    objectExists: true,
  })

  // ── 8. Sacar la unidad de la regla: pasa a la fase final, que no pide el BL ────────────────────
  await page.getByLabel('Avanzar a').selectOption({ label: fx.names.end })
  await page.getByRole('button', { name: 'Mover', exact: true }).click()
  await expect.poll(() => chinaUnitStateName(fx.unitId)).toBe(fx.names.end)

  // ── 9. Ya fuera de la fase que lo exige, borrar es suave: la fila queda con quién la borró, el OBJETO queda y el refcount lo cuenta ─
  await page.reload()
  await documents(page)
    .getByRole('button', { name: 'Borrar sample.pdf' })
    .click()
  await page.getByRole('button', { name: 'Borrar', exact: true }).click()
  await expect(documents(page).locator('[data-document-id]')).toHaveCount(0)
  const [afterDelete] = chinaDocumentsOf(fx.unitId)
  expect(afterDelete).toMatchObject({ deleted: true, objectExists: true })
  expect(chinaObjectRefcount(afterDelete!.storagePath)).toBe(1)
})

// ───────────────────────────────────────────────────────────────────────────
// Sólo china.unit.read: ve y abre, sin controles
// ───────────────────────────────────────────────────────────────────────────

test.describe('un rol con sólo china.unit.read', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('con sólo china.unit.read la ficha muestra los documentos sin controles y el archivo se abre; los tipos de documento son un 404', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    requireChinaBlPdf(fx)
    const docId = seedChinaDocument(fx, 'approved', 'respaldo.pdf')
    // El objeto de verdad, para que la URL firmada baje algo.
    const owner = await signIn('owner@importadora.bo')
    const [seeded] = chinaDocumentsOf(fx.unitId)
    const pdf = await (await import('node:fs/promises')).readFile(PDF)
    await owner.storage.from(BUCKET).upload(seeded!.storagePath, pdf, {
      contentType: 'application/pdf',
    })
    uploadedByApi.add(seeded!.storagePath)

    roleFixtures.push(
      createChinaKeysRoleFixture(
        'asesor1@importadora.bo',
        ['china.unit.read'],
        'lee',
      ),
    )
    await loginAs(page, 'asesor1@importadora.bo')
    await openUnit(page)
    const docs = documents(page)
    await expect(docs.locator('[data-document-id]')).toContainText(
      'respaldo.pdf',
    )
    await expect(
      docs.locator('[data-document-status="approved"]'),
    ).toBeVisible()
    // Ningún control: ni agregar, ni aprobar, ni rechazar, ni borrar.
    for (const name of [/^Agregar/, /^Aprobar/, /^Rechazar/, /^Borrar/]) {
      await expect(docs.getByRole('button', { name })).toHaveCount(0)
    }
    await expect(
      docs.getByText('Agregar un documento de otro tipo'),
    ).toHaveCount(0)

    // El archivo se abre: la ruta firma por id de documento con la RLS de quien mira.
    const res = await page.request.get(
      `/api/china/documento-url?doc=${encodeURIComponent(docId)}`,
    )
    expect(res.status()).toBe(200)
    const { url } = (await res.json()) as { url: string }
    expect((await page.request.get(url)).status()).toBe(200)

    // El catálogo de tipos y su ítem de menú son de china.catalog.write.
    const catalog = await page.goto('/china/tipos-de-documento')
    expect(catalog?.status()).toBe(404)
    await page.goto('/china')
    await expect(
      page
        .getByRole('navigation')
        .getByRole('link', { name: 'Tipos de documento' }),
    ).toHaveCount(0)
  })
})

// ───────────────────────────────────────────────────────────────────────────
// Storage por la API real, con cada rol
// ───────────────────────────────────────────────────────────────────────────

test.describe('storage por la API real: lo de USA da lo mismo que antes de C5 y china/ es sólo de china.document.write', () => {
  /** Un objeto con la forma real de USA: `{vehicleId}/{ts}-{archivo}`. */
  const usaName = (label: string) =>
    `${crypto.randomUUID()}/${Date.now()}-e2ec5-${label}.pdf`
  const chinaName = (label: string) =>
    `china/${fx.unitId}/${crypto.randomUUID()}-e2ec5-${label}.pdf`

  /** Lo que un rol logra con un objeto de USA: subir, bajar (URL firmada + descarga), mover y borrar. */
  async function usaOutcome(
    client: Awaited<ReturnType<typeof signIn>>,
    owner: Awaited<ReturnType<typeof signIn>>,
    label: string,
  ) {
    const pdf = await (await import('node:fs/promises')).readFile(PDF)
    const up = usaName(`subir-${label}`)
    const { error: upErr } = await client.storage
      .from(BUCKET)
      .upload(up, pdf, { contentType: 'application/pdf' })
    uploadedByApi.add(up)

    const seed = usaName(`bajar-${label}`)
    await owner.storage
      .from(BUCKET)
      .upload(seed, pdf, { contentType: 'application/pdf' })
    uploadedByApi.add(seed)
    const { data: signed } = await client.storage
      .from(BUCKET)
      .createSignedUrl(seed, 60)
    const down = signed?.signedUrl ? await fetch(signed.signedUrl) : null

    const mvFrom = usaName(`mover-${label}`)
    await owner.storage
      .from(BUCKET)
      .upload(mvFrom, pdf, { contentType: 'application/pdf' })
    uploadedByApi.add(mvFrom)
    const mvTo = mvFrom.replace('-mover-', '-movido-')
    uploadedByApi.add(mvTo)
    const { error: mvErr } = await client.storage
      .from(BUCKET)
      .move(mvFrom, mvTo)

    const del = usaName(`borrar-${label}`)
    await owner.storage
      .from(BUCKET)
      .upload(del, pdf, { contentType: 'application/pdf' })
    uploadedByApi.add(del)
    const { data: removed } = await client.storage.from(BUCKET).remove([del])

    return {
      subir: upErr == null,
      bajar: down?.status ?? null,
      mover: mvErr == null,
      borrar: (removed ?? []).length,
    }
  }

  test('dueño, admin, un asesor sin claves y uno con sólo logistics.document.write: subir, bajar, mover y borrar un documento de USA', async () => {
    test.setTimeout(180_000)
    roleFixtures.push(
      createChinaKeysRoleFixture(
        'asesor2@importadora.bo',
        ['logistics.document.write'],
        'logistica',
      ),
    )
    const owner = await signIn('owner@importadora.bo')
    const WRITES = { subir: true, bajar: 200, mover: true, borrar: 1 }
    const READS_ONLY = { subir: false, bajar: 200, mover: false, borrar: 0 }

    // Estos cuatro son los valores MEDIDOS antes de C5 (estado C4, 7 políticas de vehicle-files) con
    // el mismo script contra la API real; docs/DECISIONES.md, C5.
    expect(await usaOutcome(owner, owner, 'dueno')).toEqual(WRITES)
    expect(
      await usaOutcome(await signIn('admin@importadora.bo'), owner, 'admin'),
    ).toEqual(WRITES)
    expect(
      await usaOutcome(
        await signIn('asesor4@importadora.bo'),
        owner,
        'sinclaves',
      ),
    ).toEqual(READS_ONLY)
    expect(
      await usaOutcome(
        await signIn('asesor2@importadora.bo'),
        owner,
        'logistica',
      ),
    ).toEqual(WRITES)
  })

  test('con sólo logistics.document.write no se sube ni se borra en china/; con sólo china.document.write no se toca nada fuera de china/', async () => {
    test.setTimeout(180_000)
    roleFixtures.push(
      createChinaKeysRoleFixture(
        'asesor2@importadora.bo',
        ['logistics.document.write'],
        'logistica',
      ),
      createChinaKeysRoleFixture(
        'asesor3@importadora.bo',
        ['china.document.write'],
        'china',
      ),
    )
    const pdf = await (await import('node:fs/promises')).readFile(PDF)
    const owner = await signIn('owner@importadora.bo')
    const logistics = await signIn('asesor2@importadora.bo')
    const chinaOnly = await signIn('asesor3@importadora.bo')
    const noKeys = await signIn('asesor4@importadora.bo')
    const put = (client: typeof owner, name: string) => {
      uploadedByApi.add(name)
      return client.storage
        .from(BUCKET)
        .upload(name, pdf, { contentType: 'application/pdf' })
    }

    // Un objeto de china/ (lo sube el dueño) y otro de USA para borrar.
    const seedChina = chinaName('semilla')
    expect((await put(owner, seedChina)).error).toBeNull()
    const seedUsa = usaName('semilla')
    expect((await put(owner, seedUsa)).error).toBeNull()

    // ── logística: china/ no ───────────────────────────────────────────────────────────────────
    expect((await put(logistics, chinaName('log-sube'))).error).not.toBeNull()
    const delChina = await logistics.storage.from(BUCKET).remove([seedChina])
    expect(delChina.data ?? []).toHaveLength(0)
    expect(
      (await logistics.storage.from(BUCKET).move(seedUsa, chinaName('movido')))
        .error,
    ).not.toBeNull()
    // …pero lo de siempre sí: USA.
    expect((await put(logistics, usaName('log-sube'))).error).toBeNull()

    // ── china.document.write: china/ sí, y nada de lo demás ─────────────────────────────────────
    const mine = chinaName('china-sube')
    expect((await put(chinaOnly, mine)).error).toBeNull()
    const removed = await chinaOnly.storage.from(BUCKET).remove([mine])
    expect(removed.data ?? []).toHaveLength(1)
    expect((await put(chinaOnly, usaName('china-sube'))).error).not.toBeNull()
    expect(
      (
        await put(
          chinaOnly,
          `parts/${crypto.randomUUID()}/${crypto.randomUUID()}/x.pdf`,
        )
      ).error,
    ).not.toBeNull()
    expect(
      (await chinaOnly.storage.from(BUCKET).remove([seedUsa])).data ?? [],
    ).toHaveLength(0)
    // Ni sacar un objeto de china/ para dejarlo afuera.
    expect(
      (
        await chinaOnly.storage
          .from(BUCKET)
          .move(seedChina, usaName('escapado'))
      ).error,
    ).not.toBeNull()

    // ── sin claves: sólo lee (la URL firmada baja el archivo) ───────────────────────────────────
    expect((await put(noKeys, chinaName('sin-claves'))).error).not.toBeNull()
    const { data: signed } = await noKeys.storage
      .from(BUCKET)
      .createSignedUrl(seedChina, 60)
    expect((await fetch(signed!.signedUrl)).status).toBe(200)
  })
})

// ───────────────────────────────────────────────────────────────────────────
// Una unidad con documentos no se borra
// ───────────────────────────────────────────────────────────────────────────

test('una unidad con documentos no se borra: la pantalla no ofrece «Borrar» y la base dice por qué', async ({
  page,
}) => {
  // Sin documentos, «Borrar» se ofrece (la unidad no se movió).
  await openUnit(page)
  await expect(
    page.getByRole('button', { name: /^Borrar la unidad/ }),
  ).toBeVisible()

  seedChinaDocument(fx, 'uploaded', 'respaldo.pdf')
  await page.reload()
  await expect(documents(page)).toBeVisible()
  await expect(
    page.getByRole('button', { name: /^Borrar la unidad/ }),
  ).toHaveCount(0)
  expect(
    chinaRpcError(
      'owner@importadora.bo',
      `select public.delete_china_unit('${fx.unitId}'::uuid)`,
    ),
  ).toBe(
    `No se puede borrar la unidad «${fx.names.unit}»: tiene 1 documento. Los documentos son respaldo y se conservan; seguí su flujo hasta una fase final.`,
  )
})
