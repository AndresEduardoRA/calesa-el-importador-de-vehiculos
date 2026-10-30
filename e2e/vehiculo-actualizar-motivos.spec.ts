import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupMotivos,
  createMotivosPhase,
  createMotivosVehicle,
  motivosVehicleName,
  motivosVehicleRow,
  reassignMotivosVehicle,
  MOTIVOS_PREFIX,
  setProfileBlocked,
  trashMotivosVehicle,
  type MotivosVehicle,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Cada rechazo de «actualizar un vehículo USA» da su motivo real.
 *
 * Antes, un UPDATE que afectaba 0 filas decía siempre «Este vehículo fue eliminado del
 * inventario y ya no se puede actualizar.», y tres causas distintas dan ese 0 filas sin error:
 * la papelera, la policy `"vehicles: editar"` (sólo el creador, admin u owner) y el perfil
 * bloqueado. Además el panel del cotizador le ofrecía «Actualizar» a quien la base iba a
 * rechazar.
 *
 * Lo que se prueba, por el cotizador USA (`/cotizaciones/nuevo?source=usa` → «Vehículo»):
 *  - asesor que no creó el vehículo: el panel no ofrece «Actualizar», dice por qué, y el lápiz de
 *    editar de la card del vinculado NO se muestra (el mismo criterio); el motivo `not_owner` al
 *    guardar queda como red si el dueño cambia con el modal abierto;
 *  - admin y creador: sí hay «Actualizar», sí hay lápiz, y guardar funciona;
 *  - papelera: el lápiz desaparece al reabrir el drawer de un vinculado que se mandó a la
 *    papelera; con el modal ya abierto, guardar da el motivo `trashed`; y un lote pegado que
 *    está en la papelera sigue diciendo «No está en la base todavía.» (P4 lo cambia después);
 *  - perfil bloqueado: el lápiz desaparece al reabrir el drawer; con el modal abierto, guardar
 *    da el motivo `blocked`;
 *  - H2: el mensaje de la base nombra la fase y el dato, y NO hay salidas (en una edición manual
 *    la persona ya está editando ese campo);
 *  - índice único (plataforma, lote): el mensaje del conflicto;
 *  - un lote suelto que existe en Copart y en IAAI: avisa y pide la URL (antes «no se pudo
 *    comprobar»), y con la URL se elige; una fila sin plataforma se encuentra y se avisa;
 *  - la clave de origen en IAAI (`vehicles.source_key`): la URL trae el itemID, no el
 *    `lot_number` que se guarda en `lot`. Se encuentra la fila por su listado aunque la URL
 *    venga con http, sin www, en minúsculas, con query y con el sufijo ~US; un itemID que es el
 *    `lot_number` de OTRO vehículo no lo encuentra; con el mismo listado dos veces se avisa y se
 *    elige la que no lleva el itemID como lote; y el alta manual desde una URL de IAAI deja el
 *    campo Lote vacío y guarda la plataforma y la clave.
 *
 * Los botones «Editar a mano» / «Dejarlo como está» de H2 sólo existen en una importación que
 * actualiza, y eso exige un scrape de apibara (pago, sin forma de simularlo acá): los cubre el
 * test unitario de `resolveUpdateFailureActions`.
 */

test.use({ storageState: { cookies: [], origins: [] } })

const SHOTS = 'e2e/.screenshots/vehiculo-actualizar-motivos'
const ASESOR = 'asesor1@importadora.bo'
const OTRO_ASESOR = 'asesor2@importadora.bo'
const ASESOR_A_BLOQUEAR = 'asesor5@importadora.bo'
const ADMIN = 'admin@importadora.bo'

const MSG = {
  notOwner:
    'Este vehículo lo cargó otro asesor: sólo quien lo creó, un admin o el dueño pueden actualizarlo. Podés seleccionarlo para cotizar.',
  trashed:
    'Este vehículo está en la papelera (o ya se purgó): no se puede actualizar. Un admin puede restaurarlo desde Vehículos → Papelera.',
  blocked:
    'Tu cuenta está bloqueada: no podés modificar vehículos. Hablá con un admin.',
  old: 'Este vehículo fue eliminado del inventario y ya no se puede actualizar.',
}

let foreign: MotivosVehicle
let reassignable: MotivosVehicle
let trashedReopen: MotivosVehicle
let trashable: MotivosVehicle
let trashedLot: MotivosVehicle
let blockable: MotivosVehicle
let h2: MotivosVehicle
let h2Phase: string
let conflictA: MotivosVehicle
let conflictB: MotivosVehicle
let twinCopart: MotivosVehicle
let twinIaai: MotivosVehicle
let legacy: MotivosVehicle
let iaaiScraped: MotivosVehicle
let iaaiOtherLot: MotivosVehicle
let iaaiSeeded: MotivosVehicle
let iaaiCanonical: MotivosVehicle
let iaaiNoPlatform: MotivosVehicle

/** Un itemID de IAAI con el que no existe ningún vehículo (ni como URL ni como lote). */
const FREE_ITEM_ID = '45870555'

test.beforeAll(() => {
  cleanupMotivos()
  const phase = createMotivosPhase()
  h2Phase = phase.name
  foreign = createMotivosVehicle({
    label: 'ajeno',
    lot: '91900001',
    createdBy: OTRO_ASESOR,
    platform: 'copart',
  })
  reassignable = createMotivosVehicle({
    label: 'cambia de dueño',
    lot: '91900010',
    createdBy: ASESOR,
    platform: 'copart',
  })
  trashedReopen = createMotivosVehicle({
    label: 'a la papelera y reabrir',
    lot: '91900011',
    createdBy: ASESOR,
    platform: 'copart',
  })
  trashable = createMotivosVehicle({
    label: 'a la papelera',
    lot: '91900002',
    createdBy: ASESOR,
    platform: 'copart',
  })
  trashedLot = createMotivosVehicle({
    label: 'ya en la papelera',
    lot: '91900003',
    createdBy: ASESOR,
    platform: 'copart',
  })
  trashMotivosVehicle(trashedLot.id)
  blockable = createMotivosVehicle({
    label: 'del bloqueado',
    lot: '91900004',
    createdBy: ASESOR_A_BLOQUEAR,
    platform: 'copart',
  })
  h2 = createMotivosVehicle({
    label: 'con VIN en fase',
    lot: '91900005',
    createdBy: ASESOR,
    platform: 'copart',
    vin: 'E2EMOTIVOSVIN0001',
    phaseId: phase.id,
  })
  conflictA = createMotivosVehicle({
    label: 'conflicto A',
    lot: '91900006',
    createdBy: ASESOR,
    platform: 'copart',
  })
  conflictB = createMotivosVehicle({
    label: 'conflicto B',
    lot: '91900007',
    createdBy: ASESOR,
    platform: 'copart',
  })
  twinCopart = createMotivosVehicle({
    label: 'gemelo Copart',
    lot: '91900008',
    createdBy: ASESOR,
    platform: 'copart',
  })
  twinIaai = createMotivosVehicle({
    label: 'gemelo IAAI',
    lot: '91900008',
    createdBy: ASESOR,
    platform: 'iaai',
  })
  legacy = createMotivosVehicle({
    label: 'sin plataforma',
    lot: '91900009',
    createdBy: ASESOR,
    platform: null,
  })
  // IAAI: `lot` es el lot_number (Stock #); la URL trae otro número, el itemID.
  iaaiScraped = createMotivosVehicle({
    label: 'IAAI scrapeada',
    lot: '91900101',
    createdBy: ASESOR,
    platform: 'iaai',
    sourceUrl: 'https://www.iaai.com/VehicleDetail/45862440~US',
  })
  // Su `lot_number` coincide con el itemID de OTRO listado (45870001): buscar ese itemID
  // como lote la encontraba.
  iaaiOtherLot = createMotivosVehicle({
    label: 'IAAI con lote parecido',
    lot: '45870001',
    createdBy: ASESOR,
    platform: 'iaai',
    sourceUrl: 'https://www.iaai.com/VehicleDetail/45111111~US',
  })
  // El mismo listado dos veces: la que sembró el alta manual vieja (lot = itemID) y la
  // scrapeada (lot = lot_number). Se crean en este orden: la sembrada es la más antigua.
  iaaiSeeded = createMotivosVehicle({
    label: 'IAAI sembrada con el itemID',
    lot: '45862999',
    createdBy: ASESOR,
    platform: 'iaai',
    sourceUrl: 'https://www.iaai.com/VehicleDetail/45862999~US',
  })
  iaaiCanonical = createMotivosVehicle({
    label: 'IAAI canónica',
    lot: '91900102',
    createdBy: ASESOR,
    platform: 'iaai',
    sourceUrl: 'http://iaai.com/vehicledetail/45862999',
  })
  iaaiNoPlatform = createMotivosVehicle({
    label: 'IAAI sin plataforma',
    lot: '91900104',
    createdBy: ASESOR,
    platform: null,
    sourceUrl: 'https://www.iaai.com/VehicleDetail/45863000~US',
  })
})

test.afterAll(() => cleanupMotivos())

/** El drawer «Vehículo» del cotizador USA, abierto. */
async function openVehicleDrawer(page: Page): Promise<Locator> {
  await page.goto('/cotizaciones/nuevo?source=usa')
  await page
    .getByRole('button', { name: /Selecciona o crea un vehículo/ })
    .click()
  const drawer = page.getByRole('dialog', { name: 'Vehículo' })
  await expect(drawer).toBeVisible()
  return drawer
}

/** Pega un lote o enlace en el campo único y espera a que el panel lo resuelva. */
async function paste(drawer: Locator, text: string) {
  await drawer
    .getByPlaceholder('Link/lote de Copart o nombre del vehículo…')
    .fill(text)
}

/** Lo que el drawer sabe de si esta sesión puede actualizar el vinculado (`data-vehicle-update-access`). */
function access(drawer: Locator, value: string): Locator {
  return drawer.locator(`[data-vehicle-update-access="${value}"]`)
}

/** Vincula el vehículo que muestra el panel. */
async function link(drawer: Locator) {
  await drawer.getByRole('button', { name: 'Seleccionar', exact: true }).click()
}

/** Cierra el drawer «Vehículo» y lo vuelve a abrir (se desmonta al cerrar: se vuelve a preguntar). */
async function reopenDrawer(page: Page, drawer: Locator, v: MotivosVehicle) {
  await drawer.getByRole('button', { name: 'Cerrar' }).click()
  await expect(drawer).toBeHidden()
  await page.getByRole('button').filter({ hasText: v.name }).first().click()
  await expect(drawer).toBeVisible()
}

/** Vincula el vehículo del panel y abre su edición a mano (el lápiz de la card). */
async function linkAndEdit(page: Page, drawer: Locator): Promise<Locator> {
  await link(drawer)
  // Con permiso, el lápiz está: se espera a que el servidor lo confirme.
  await expect(access(drawer, 'allowed')).toBeVisible()
  await drawer.getByTitle('Editar vehículo').click()
  // El `Modal` de la app no es un `role=dialog`: se acota al formulario que guarda.
  const modal = page.locator('form').filter({
    has: page.getByRole('button', { name: 'Guardar cambios' }),
  })
  await expect(
    modal.getByRole('button', { name: 'Guardar cambios' }),
  ).toBeVisible()
  return modal
}

function alertWith(page: Page, text: string): Locator {
  return page.getByRole('alert').filter({ hasText: text })
}

test.describe('asesor que no creó el vehículo', () => {
  test('el panel no ofrece «Actualizar» y dice por qué; el lápiz de la card no se muestra', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, foreign.lot)

    await expect(drawer.getByText(foreign.name).first()).toBeVisible()
    await expect(
      drawer.getByText(
        'Lo cargó otro asesor: podés seleccionarlo, no actualizarlo.',
      ),
    ).toBeVisible()
    await expect(
      drawer.getByRole('button', { name: /^Actualizar/ }),
    ).toHaveCount(0)
    await expect(
      drawer.getByRole('button', { name: 'Seleccionar', exact: true }),
    ).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/asesor-ajeno-panel.png` })

    await link(drawer)
    // El servidor ya contestó que no (no es «todavía no sé»), y el lápiz no está.
    await expect(access(drawer, 'not_owner')).toBeVisible()
    await expect(drawer.getByTitle('Editar vehículo')).toHaveCount(0)
    // La card del vinculado sí está: sólo falta el lápiz.
    await expect(drawer.getByTitle('Desvincular')).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/asesor-ajeno-sin-lapiz.png` })
  })

  test('si el dueño cambia con el modal abierto, guardar da el motivo real', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, reassignable.lot)
    await expect(drawer.getByText(reassignable.name).first()).toBeVisible()

    // Es suyo: el lápiz está y abre el modal.
    const modal = await linkAndEdit(page, drawer)
    reassignMotivosVehicle(reassignable.id, OTRO_ASESOR)
    await modal.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(alertWith(page, MSG.notOwner)).toBeVisible()
    await expect(page.getByText(MSG.old)).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/asesor-ajeno-guardar.png` })
    expect(motivosVehicleName(reassignable.id)).toBe(reassignable.name)
  })
})

test.describe('admin', () => {
  test('ve «Actualizar» y guarda el vehículo de otro asesor', async ({
    page,
  }) => {
    await loginAs(page, ADMIN)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, foreign.lot)

    await expect(drawer.getByText(foreign.name).first()).toBeVisible()
    await expect(
      drawer.getByRole('button', { name: 'Actualizar', exact: true }),
    ).toBeVisible()
    await expect(drawer.getByText('Lo cargó otro asesor')).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/admin-panel.png` })

    // Admin: el lápiz está aunque no sea el creador.
    const modal = await linkAndEdit(page, drawer)
    const renamed = `${MOTIVOS_PREFIX} ajeno editado por admin`
    await modal.locator('input[name="name"]').fill(renamed)
    await modal.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(modal).toBeHidden()
    expect(motivosVehicleName(foreign.id)).toBe(renamed)
  })
})

test.describe('papelera', () => {
  test('mandado a la papelera con el modal abierto: guardar dice que está en la papelera', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, trashable.lot)
    await expect(drawer.getByText(trashable.name).first()).toBeVisible()

    const modal = await linkAndEdit(page, drawer)
    trashMotivosVehicle(trashable.id)
    await modal.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(alertWith(page, MSG.trashed)).toBeVisible()
    await expect(page.getByText(MSG.old)).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/papelera-guardar.png` })
  })

  test('un vinculado que se manda a la papelera pierde el lápiz al reabrir el drawer', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, trashedReopen.lot)
    await expect(drawer.getByText(trashedReopen.name).first()).toBeVisible()

    await link(drawer)
    await expect(access(drawer, 'allowed')).toBeVisible()
    await expect(drawer.getByTitle('Editar vehículo')).toBeVisible()

    trashMotivosVehicle(trashedReopen.id)
    await reopenDrawer(page, drawer, trashedReopen)
    await expect(access(drawer, 'trashed')).toBeVisible()
    await expect(drawer.getByTitle('Editar vehículo')).toHaveCount(0)
    // El drawer tarda 300 ms en entrar: sólo para que la captura se lea.
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${SHOTS}/papelera-sin-lapiz.png` })
  })

  test('un lote pegado que está en la papelera sigue diciendo «No está en la base todavía.»', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, trashedLot.lot)

    await expect(drawer.getByText('No está en la base todavía.')).toBeVisible()
    await expect(
      drawer.getByRole('button', { name: 'Importar datos' }),
    ).toBeVisible()
    await expect(
      drawer.getByRole('button', { name: 'Crear manualmente' }),
    ).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/papelera-lote-pegado.png` })
  })
})

test.describe('perfil bloqueado', () => {
  test('guardar con la cuenta bloqueada dice que la cuenta está bloqueada', async ({
    page,
  }) => {
    await loginAs(page, ASESOR_A_BLOQUEAR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, blockable.lot)
    await expect(drawer.getByText(blockable.name).first()).toBeVisible()

    const modal = await linkAndEdit(page, drawer)
    try {
      setProfileBlocked(ASESOR_A_BLOQUEAR, true)
      await modal.getByRole('button', { name: 'Guardar cambios' }).click()
      await expect(alertWith(page, MSG.blocked)).toBeVisible()
      await expect(page.getByText(MSG.old)).toHaveCount(0)
      await page.screenshot({ path: `${SHOTS}/bloqueado-guardar.png` })
    } finally {
      setProfileBlocked(ASESOR_A_BLOQUEAR, false)
    }
  })
})

test.describe('perfil bloqueado — el lápiz', () => {
  test('con la cuenta bloqueada el lápiz desaparece al reabrir el drawer', async ({
    page,
  }) => {
    await loginAs(page, ASESOR_A_BLOQUEAR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, blockable.lot)
    await expect(drawer.getByText(blockable.name).first()).toBeVisible()

    await link(drawer)
    await expect(access(drawer, 'allowed')).toBeVisible()
    await expect(drawer.getByTitle('Editar vehículo')).toBeVisible()

    try {
      setProfileBlocked(ASESOR_A_BLOQUEAR, true)
      await reopenDrawer(page, drawer, blockable)
      await expect(access(drawer, 'blocked')).toBeVisible()
      await expect(drawer.getByTitle('Editar vehículo')).toHaveCount(0)
      // El drawer tarda 300 ms en entrar: sólo para que la captura se lea.
      await page.waitForTimeout(500)
      await page.screenshot({ path: `${SHOTS}/bloqueado-sin-lapiz.png` })
    } finally {
      setProfileBlocked(ASESOR_A_BLOQUEAR, false)
    }
  })
})

test.describe('la fase pide el dato (H2)', () => {
  test('vaciar el VIN: el mensaje nombra la fase y el dato, y no hay salidas en una edición manual', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, h2.lot)
    await expect(drawer.getByText(h2.name).first()).toBeVisible()

    const modal = await linkAndEdit(page, drawer)
    await modal.locator('input[name="vin"]').fill('')
    await modal.getByRole('button', { name: 'Guardar cambios' }).click()

    const message = alertWith(page, 'no se puede dejar vacío')
    await expect(message).toBeVisible()
    await expect(message).toContainText(h2Phase)
    await expect(message).toContainText('VIN')
    await expect(page.getByText(MSG.old)).toHaveCount(0)
    await expect(
      modal.getByRole('button', { name: 'Editar a mano' }),
    ).toHaveCount(0)
    await expect(
      modal.getByRole('button', { name: 'Dejarlo como está' }),
    ).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/h2-vin-vacio.png` })
  })
})

test.describe('lote repetido', () => {
  test('cambiar el lote al de otro vehículo vivo de la misma plataforma da el mensaje del conflicto', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, conflictA.lot)
    await expect(drawer.getByText(conflictA.name).first()).toBeVisible()

    const modal = await linkAndEdit(page, drawer)
    await modal.locator('input[name="lot"]').fill(conflictB.lot)
    await modal.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(
      alertWith(
        page,
        'Ya existe otro vehículo con ese lote y esa plataforma. Revisá el lote antes de guardar.',
      ),
    ).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/lote-repetido.png` })
  })
})

test.describe('el lookup del lote', () => {
  test('un lote que existe en Copart y en IAAI pide la URL en vez de «no se pudo comprobar»', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, twinCopart.lot)

    await expect(
      drawer.getByText('Ese lote existe en Copart y en IAAI.'),
    ).toBeVisible()
    await expect(
      drawer.getByText('Pegá el enlace del lote para elegir cuál.'),
    ).toBeVisible()
    await expect(
      drawer.getByText('No se pudo comprobar si el lote ya está en la base.'),
    ).toHaveCount(0)
    await expect(drawer.getByRole('button', { name: 'Limpiar' })).toBeVisible()
    await expect(
      drawer.getByRole('button', { name: 'Crear manualmente' }),
    ).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/lote-en-las-dos-subastas.png` })

    // Con la URL se elige cuál.
    await paste(drawer, `https://www.copart.com/lot/${twinCopart.lot}`)
    await expect(drawer.getByText(twinCopart.name).first()).toBeVisible()
    await expect(drawer.getByText(twinIaai.name)).toHaveCount(0)
    await page.screenshot({
      path: `${SHOTS}/lote-en-las-dos-subastas-con-url.png`,
    })
  })

  test('una fila sin plataforma se encuentra con la URL y se avisa', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, `https://www.copart.com/lot/${legacy.lot}`)

    await expect(drawer.getByText(legacy.name).first()).toBeVisible()
    await expect(
      drawer.getByText(/No tiene plataforma registrada/),
    ).toBeVisible()
    await expect(drawer.getByText('No está en la base todavía.')).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/sin-plataforma.png` })
  })
})

test.describe('la clave de origen en IAAI', () => {
  test('una URL con http, sin www, en minúsculas, con ~US y query encuentra la fila por su listado', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    // La fila guardó https://www.iaai.com/VehicleDetail/45862440~US y su lote es 91900101.
    await paste(drawer, 'http://iaai.com/vehicledetail/45862440~US?rd=1')

    await expect(drawer.getByText(iaaiScraped.name).first()).toBeVisible()
    await expect(drawer.getByText('No está en la base todavía.')).toHaveCount(0)
    // Es suya: se puede actualizar.
    await expect(
      drawer.getByRole('button', { name: /^Actualizar/ }),
    ).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/iaai-url-con-sufijo.png` })
  })

  test('un itemID que es el lot_number de OTRO vehículo no lo encuentra', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    // iaaiOtherLot tiene lot = 45870001; este listado (itemID 45870001) no está en la base.
    await paste(drawer, 'https://www.iaai.com/VehicleDetail/45870001~US')

    await expect(drawer.getByText('No está en la base todavía.')).toBeVisible()
    await expect(drawer.getByText(iaaiOtherLot.name)).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/iaai-itemid-no-es-lote.png` })
  })

  test('una fila de IAAI sin plataforma se encuentra por su URL y se avisa', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, 'https://www.iaai.com/VehicleDetail/45863000')

    await expect(drawer.getByText(iaaiNoPlatform.name).first()).toBeVisible()
    await expect(
      drawer.getByText(/No tiene plataforma registrada/),
    ).toBeVisible()
  })

  test('el mismo listado guardado dos veces: se dice y se elige la que no lleva el itemID como lote', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, 'https://www.iaai.com/VehicleDetail/45862999~US?rd=1')

    await expect(drawer.getByText(iaaiCanonical.name).first()).toBeVisible()
    await expect(drawer.getByText(iaaiSeeded.name)).toHaveCount(0)
    await expect(
      drawer.getByText(/Hay 1 más guardado con este mismo listado/),
    ).toBeVisible()
    await expect(
      drawer.getByRole('button', { name: /^Actualizar/ }),
    ).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/iaai-listado-repetido.png` })
  })

  test('el alta manual desde una URL de IAAI deja el Lote vacío y guarda la plataforma y la clave', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    // Sin esquema a propósito: antes quedaba sin source_url ni plataforma.
    const url = `iaai.com/VehicleDetail/${FREE_ITEM_ID}~US`
    await paste(drawer, url)
    await expect(drawer.getByText('No está en la base todavía.')).toBeVisible()
    await drawer.getByRole('button', { name: 'Crear manualmente' }).click()

    const modal = page.locator('form').filter({
      has: page.getByRole('button', { name: 'Guardar y vincular' }),
    })
    await expect(
      modal.getByRole('button', { name: 'Guardar y vincular' }),
    ).toBeVisible()
    // El número de la URL es el itemID, no el lote: el campo no se siembra con él.
    const lot = modal.locator('input[name="lot"]')
    await expect(lot).toHaveValue('')
    await expect(
      modal.getByText('En IAAI es el Stock #, no el número del enlace.'),
    ).toBeVisible()
    await expect(modal.locator('input[name="source_url"]')).toHaveValue(
      `https://${url}`,
    )
    await page.screenshot({ path: `${SHOTS}/iaai-alta-manual.png` })

    const name = `${MOTIVOS_PREFIX} IAAI alta manual`
    await lot.fill('91900105')
    await modal.locator('input[name="name"]').fill(name)
    await modal.getByRole('button', { name: 'Guardar y vincular' }).click()
    await expect(modal).toBeHidden()

    expect(motivosVehicleRow(name)).toEqual({
      lot: '91900105',
      platform: 'iaai',
      sourceUrl: `https://${url}`,
      sourceKey: `iaai:${FREE_ITEM_ID}`,
    })
  })
})
