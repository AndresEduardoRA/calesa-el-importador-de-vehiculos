import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupMotivos,
  createMotivosPhase,
  createMotivosVehicle,
  motivosLotCount,
  motivosTrashState,
  motivosVehicleColumns,
  motivosVehicleName,
  motivosVehicleRow,
  reassignMotivosVehicle,
  seedMotivosRestoreChildren,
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
 *    papelera; con el modal ya abierto, guardar da el motivo `trashed`;
 *  - un lote pegado que está en la papelera (P4): el panel lo dice en vez de «No está en la
 *    base todavía.» (que terminaba en un duplicado). Admin y el creador del lote de la papelera
 *    ven «Sacar de la papelera y reintentar», un modal con lo que vuelve (texto de la vista
 *    previa) y, restaurado, el lote se busca solo y aparece como «Ya existe»; un asesor sin
 *    acceso (y el creador del vehículo cuando lo borró el dueño) ve sólo «Pedile a un admin que
 *    lo restaure», sin datos del vehículo ni botones de alta; y con un vivo de la misma
 *    plataforma y lote (§8.1 de la papelera) el modal lo dice y no escribe nada;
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
 * Actualizar POR SCRAPE (P2 del plan «actualizar vehículo USA»): el scrape se mezcla sobre lo
 * guardado y el modal muestra qué cambia. El scrape de apibara es pago, así que el servidor
 * compilado del e2e corre en modo fixture (`vehiculos/lib/vehicle-auction/fixture.ts`, lo activa
 * `playwright.config.ts`): respuestas grabadas, y `parse`, el chequeo por VIN y el guardado
 * son los de verdad. Se prueba que el diff se ve (guardado → nuevo), que se puede conservar lo
 * guardado campo por campo, que un campo vacío del scrape no pisa nada (ni dispara H2 con el VIN),
 * el aviso de un cambio de VIN en una fase que lo pide y que ninguna foto guardada se pierde.
 *
 * Los botones «Editar a mano» / «Dejarlo como está» de H2 sólo existen en una importación que
 * actualiza y H2 ya no se dispara por un VIN vacío del scrape: los cubre el test unitario de
 * `resolveUpdateFailureActions`.
 */

test.use({ storageState: { cookies: [], origins: [] } })

const SHOTS = 'e2e/.screenshots/vehiculo-actualizar-motivos'

/** Las dos fotos de COPART_RICH tal como las deja `parse.ts` (la `large`). */
const RICH_IMAGES = [
  'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/ba0f2571_hrs.jpg',
  'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/e3451e93_hrs.jpg',
]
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
let trashedOwn: MotivosVehicle
let trashedLocked: MotivosVehicle
let trashedConflict: MotivosVehicle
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
let scrapeDiff: MotivosVehicle
let scrapeSparse: MotivosVehicle
let scrapeNoVin: MotivosVehicle
let scrapeOtherVin: MotivosVehicle
let scrapePhotosKeep: MotivosVehicle
let scrapePhotosScrape: MotivosVehicle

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
  // P4. Lo borró el dueño; vuelve con una cotización, un documento, un pago y la web.
  trashedLot = createMotivosVehicle({
    label: 'ya en la papelera',
    lot: '91900003',
    createdBy: ASESOR,
    platform: 'copart',
    sourceUrl: 'https://www.copart.com/lot/91900003',
  })
  seedMotivosRestoreChildren(trashedLot.id, trashMotivosVehicle(trashedLot.id))
  // Lo borró el mismo asesor que lo creó: él puede restaurarlo.
  trashedOwn = createMotivosVehicle({
    label: 'en la papelera, lote propio',
    lot: '91900020',
    createdBy: ASESOR,
    platform: 'copart',
  })
  trashMotivosVehicle(trashedOwn.id, ASESOR)
  // Lo creó el asesor y lo borró el dueño: ni él ni otro asesor pueden restaurarlo.
  trashedLocked = createMotivosVehicle({
    label: 'en la papelera, lote ajeno',
    lot: '91900021',
    createdBy: ASESOR,
    platform: 'copart',
  })
  trashMotivosVehicle(trashedLocked.id)
  // §8.1: el de la papelera tiene el enlace; después se cargó a mano un vivo de la misma
  // plataforma y lote, sin enlace (la URL pegada no lo encuentra).
  trashedConflict = createMotivosVehicle({
    label: 'en la papelera con un vivo',
    lot: '45991234',
    createdBy: ASESOR,
    platform: 'iaai',
    sourceUrl: 'https://www.iaai.com/VehicleDetail/45990123~US',
  })
  trashMotivosVehicle(trashedConflict.id)
  createMotivosVehicle({
    label: 'vivo del mismo lote',
    lot: '45991234',
    createdBy: ADMIN,
    platform: 'iaai',
  })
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

  // ── Actualizar por scrape (fixture). Un listado propio por caso: con dos vehículos del mismo
  // listado el panel elige uno y avisa. 5101526x = COPART_RICH con ese lote.
  scrapeDiff = createMotivosVehicle({
    label: 'scrape diff',
    lot: '51015260',
    createdBy: ASESOR,
    platform: 'copart',
    sourceUrl: 'https://www.copart.com/lot/51015260',
    extra: {
      color: 'Rojo',
      location: 'Ciudad Vieja',
      mileage: 1000,
      year: 2014,
      engine_type: '6.2L 8',
      body_style: 'SUV',
      cylinders: '8',
      sale_status: 'SOLD',
      auction_note: 'Nota del asesor',
    },
  })
  // COPART_SPARSE: motor, transmisión, combustible, tracción, carrocería nulos y odómetro 0.
  scrapeSparse = createMotivosVehicle({
    label: 'scrape vacío',
    lot: '98436375',
    createdBy: ASESOR,
    platform: 'copart',
    sourceUrl: 'https://www.copart.com/lot/98436375',
    vin: '3UTVS2533S8449039',
    extra: {
      engine_type: 'V6 guardado',
      transmission: 'manual',
      body_style: 'SUV',
      fuel_type: 'gasolina',
      drivetrain: 'RWD',
      mileage: 5000,
      cylinders: '6',
      estimated_retail_value: 31000,
      yard_time_zone: 'America/Chicago',
      sale_status: 'SOLD',
      sale_flags: ['BUY_NOW'],
      auction_note: 'No tocar',
    },
  })
  // COPART_NO_VIN / COPART_OTHER_VIN: la respuesta de RICH sin VIN, y con otro.
  scrapeNoVin = createMotivosVehicle({
    label: 'scrape sin VIN',
    lot: '51015257',
    createdBy: ASESOR,
    platform: 'copart',
    sourceUrl: 'https://www.copart.com/lot/51015257',
    vin: 'E2EMOTIVOSVIN0002',
    phaseId: phase.id,
  })
  scrapeOtherVin = createMotivosVehicle({
    label: 'scrape otro VIN',
    lot: '51015258',
    createdBy: ASESOR,
    platform: 'copart',
    sourceUrl: 'https://www.copart.com/lot/51015258',
    vin: 'E2EMOTIVOSVIN0003',
    phaseId: phase.id,
  })
  for (const [label, lot] of [
    ['scrape fotos', '51015261'],
    ['scrape fotos solo scrape', '51015262'],
  ] as const) {
    const v = createMotivosVehicle({
      label,
      lot,
      createdBy: ASESOR,
      platform: 'copart',
      sourceUrl: `https://www.copart.com/lot/${lot}`,
      extra: {
        // La primera guardada también la trae el scrape; la segunda es propia.
        image_url: RICH_IMAGES[0]!,
        image_url_2: '/icon-192.png',
      },
    })
    if (lot === '51015261') {
      scrapePhotosKeep = v
    } else {
      scrapePhotosScrape = v
    }
  }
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
})

/** El panel de un lote en la papelera, y el botón que sólo ve quien puede restaurar. */
const TRASHED_TITLE = 'Este lote está en la papelera.'
const RESTORE = 'Sacar de la papelera y reintentar'

/** El contenido del modal «Sacar de la papelera» (el Modal compartido no lleva role="dialog"). */
function trashModal(page: Page): Locator {
  return page.locator('[data-trash-restore-modal]')
}

/** Lo que ve quien no puede restaurar: que está en la papelera, a quién pedírselo, y nada más. */
async function expectTrashedLocked(page: Page, drawer: Locator) {
  await expect(drawer.getByText(TRASHED_TITLE)).toBeVisible()
  await expect(
    drawer.getByText('Pedile a un admin que lo restaure.'),
  ).toBeVisible()
  await expect(drawer.getByRole('button', { name: RESTORE })).toHaveCount(0)
  await expect(
    drawer.getByRole('button', { name: 'Importar datos' }),
  ).toHaveCount(0)
  await expect(drawer.getByText(trashedLocked.name)).toHaveCount(0)
  expect(motivosTrashState(trashedLocked.id).inTrash).toBe(true)
}

test.describe('un lote pegado que está en la papelera (P4)', () => {
  test('admin: el modal dice qué vuelve, restaura y el lote se busca solo', async ({
    page,
  }) => {
    await loginAs(page, ADMIN)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, 'https://www.copart.com/lot/91900003')

    await expect(drawer.getByText(TRASHED_TITLE)).toBeVisible()
    await expect(drawer.getByText('No está en la base todavía.')).toHaveCount(0)
    await expect(drawer.getByText(trashedLot.name).first()).toBeVisible()
    await expect(
      drawer.getByRole('button', { name: 'Importar datos' }),
    ).toHaveCount(0)
    await expect(
      drawer.getByRole('button', { name: 'Crear manualmente' }),
    ).toHaveCount(0)
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${SHOTS}/papelera-panel-admin.png` })

    await drawer.getByRole('button', { name: RESTORE }).click()
    const modal = trashModal(page)
    await expect(modal.getByText('Vuelve con él:')).toBeVisible()
    for (const line of [
      '1 cotización',
      '1 documento',
      '1 pago',
      'Vuelve a publicarse en la web.',
    ]) {
      await expect(modal.getByText(line, { exact: true })).toBeVisible()
    }
    await expect(modal.getByText(`Lote ${trashedLot.lot}`)).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/papelera-modal-admin.png` })

    await modal.getByRole('button', { name: RESTORE }).click()
    await expect(modal).toHaveCount(0)
    await expect(
      drawer.getByText(`Ya existe · Lote ${trashedLot.lot}`),
    ).toBeVisible()
    await expect(drawer.getByText(TRASHED_TITLE)).toHaveCount(0)
    expect(motivosTrashState(trashedLot.id).inTrash).toBe(false)
    expect(motivosLotCount(trashedLot.lot)).toBe(1)
    await page.screenshot({ path: `${SHOTS}/papelera-restaurado-admin.png` })
  })

  test('el asesor que lo mandó a la papelera también puede restaurarlo', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, trashedOwn.lot)

    await expect(drawer.getByText(TRASHED_TITLE)).toBeVisible()
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${SHOTS}/papelera-panel-creador.png` })
    await drawer.getByRole('button', { name: RESTORE }).click()
    const modal = trashModal(page)
    await expect(
      modal.getByText('No tiene cotizaciones, documentos ni pagos.'),
    ).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/papelera-modal-creador.png` })
    await modal.getByRole('button', { name: RESTORE }).click()
    await expect(
      drawer.getByText(`Ya existe · Lote ${trashedOwn.lot}`),
    ).toBeVisible()
    expect(motivosTrashState(trashedOwn.id).inTrash).toBe(false)
  })

  test('otro asesor: sólo que está en la papelera y a quién pedírselo', async ({
    page,
  }) => {
    await loginAs(page, OTRO_ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, trashedLocked.lot)
    await expectTrashedLocked(page, drawer)
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${SHOTS}/papelera-panel-sin-acceso.png` })
  })

  test('el creador del vehículo, si lo mandó a la papelera el dueño, tampoco puede restaurarlo', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, trashedLocked.lot)
    await expectTrashedLocked(page, drawer)
  })

  test('§8.1: con un vivo de la misma plataforma y lote, el modal lo dice y no escribe nada', async ({
    page,
  }) => {
    await loginAs(page, ADMIN)
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, 'https://www.iaai.com/VehicleDetail/45990123~US')

    await expect(drawer.getByText(TRASHED_TITLE)).toBeVisible()
    await drawer.getByRole('button', { name: RESTORE }).click()
    const modal = trashModal(page)
    await expect(
      modal.getByText(
        'Ya hay otro vehículo vivo con esa plataforma y lote. Este no se puede restaurar; el resto del lote sí.',
      ),
    ).toBeVisible()
    await expect(
      modal.getByText(
        `No se restaura nada. Pegá el lote ${trashedConflict.lot} para encontrar el que está vivo y usalo.`,
      ),
    ).toBeVisible()
    await expect(modal.getByRole('button', { name: RESTORE })).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/papelera-modal-conflicto.png` })
    await modal.getByRole('button', { name: 'Cerrar' }).click()

    expect(motivosTrashState(trashedConflict.id)).toEqual({
      inTrash: true,
      batchStatus: 'trashed',
    })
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

test.describe('actualizar por scrape (fixture)', () => {
  /** Pega el enlace, pide «Actualizar» y abre el modal «Revisar y actualizar». */
  async function openUpdateModal(
    page: Page,
    lot: string,
  ): Promise<{ drawer: Locator; modal: Locator }> {
    const drawer = await openVehicleDrawer(page)
    await paste(drawer, `https://www.copart.com/lot/${lot}`)
    await drawer
      .getByRole('button', { name: 'Actualizar', exact: true })
      .click()
    await drawer
      .getByRole('button', { name: 'Revisar y actualizar', exact: true })
      .click()
    const modal = page.locator('form').filter({
      has: page.getByRole('button', { name: 'Actualizar y vincular' }),
    })
    await expect(
      modal.getByRole('button', { name: 'Actualizar y vincular' }),
    ).toBeVisible()
    return { drawer, modal }
  }

  const row = (modal: Locator, field: string) =>
    modal.locator(`[data-testid="diff-row"][data-field="${field}"]`)
  const save = (modal: Locator) =>
    modal.getByRole('button', { name: 'Actualizar y vincular' }).click()

  test('el diff se ve, el nombre está protegido y lo que el scrape no trae no se borra', async ({
    page,
  }) => {
    // Alto de sobra para que la captura del diff entre entera.
    await page.setViewportSize({ width: 1280, height: 1500 })
    await loginAs(page, ASESOR)
    const { modal } = await openUpdateModal(page, scrapeDiff.lot)

    const diff = modal.getByTestId('scrape-diff')
    await expect(diff).toBeVisible()
    // Guardado → nuevo, campo por campo.
    await expect(row(modal, 'color')).toContainText('Rojo')
    await expect(row(modal, 'color')).toContainText('Black')
    await expect(row(modal, 'location')).toContainText('Ciudad Vieja')
    await expect(row(modal, 'location')).toContainText('Windham (ME)')
    await expect(row(modal, 'color')).toHaveAttribute('data-choice', 'new')
    // El nombre guardado difiere del título de la subasta: protegido por defecto.
    await expect(row(modal, 'name')).toHaveAttribute('data-choice', 'saved')
    await expect(row(modal, 'name')).toContainText('Protegido')
    // Lo igual no es un cambio; lo que el scrape no trajo se conserva y se dice.
    await expect(row(modal, 'engine_type')).toHaveCount(0)
    await expect(modal.getByTestId('diff-unchanged')).toContainText('Motor')
    await expect(modal.getByTestId('diff-missing')).toContainText('Carrocería')
    // El formulario muestra el resultado: lo nuevo, lo protegido y lo que el scrape nunca trae.
    await expect(modal.locator('input[name="color"]')).toHaveValue('Black')
    await expect(modal.locator('input[name="name"]')).toHaveValue(
      scrapeDiff.name,
    )
    await expect(modal.locator('input[name="cylinders"]')).toHaveValue('8')
    await expect(modal.locator('input[name="body_style"]')).toHaveValue('SUV')
    await expect(modal.locator('input[name="sale_status"]')).toHaveValue('SOLD')
    await expect(modal.locator('textarea[name="auction_note"]')).toHaveValue(
      'Nota del asesor',
    )
    // Los campos que sólo se completan (nada que perder) van plegados.
    await expect(modal.getByTestId('diff-fills')).toContainText('VIN')
    await expect(row(modal, 'vin')).toBeHidden()
    await diff.screenshot({ path: `${SHOTS}/scrape-diff.png` })
    await modal.getByTestId('diff-fills').locator('summary').click()
    await expect(row(modal, 'vin')).toBeVisible()
    await diff.screenshot({ path: `${SHOTS}/scrape-diff-completados.png` })
    await page.screenshot({ path: `${SHOTS}/scrape-modal.png` })
  })

  test('conservar lo guardado campo por campo, sin perder lo que ya se escribió', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const { modal } = await openUpdateModal(page, scrapeDiff.lot)

    // Algo escrito a mano ANTES de cambiar una elección: tiene que sobrevivir al remonte.
    await modal.locator('input[name="location"]').fill('Escrito a mano')
    await row(modal, 'color').getByRole('radio', { name: 'Guardado' }).click()
    await expect(row(modal, 'color')).toHaveAttribute('data-choice', 'saved')
    await expect(modal.locator('input[name="color"]')).toHaveValue('Rojo')
    await expect(modal.locator('input[name="location"]')).toHaveValue(
      'Escrito a mano',
    )
    await page.screenshot({ path: `${SHOTS}/scrape-conservar-color.png` })

    await save(modal)
    await expect(modal).toBeHidden()
    expect(
      motivosVehicleColumns(scrapeDiff.id, [
        'name',
        'color',
        'location',
        'mileage',
        'body_style',
        'cylinders',
        'sale_status',
        'auction_note',
        'engine_type',
      ]),
    ).toEqual({
      name: scrapeDiff.name,
      color: 'Rojo',
      location: 'Escrito a mano',
      mileage: 269624,
      body_style: 'SUV',
      cylinders: '8',
      sale_status: 'SOLD',
      auction_note: 'Nota del asesor',
      engine_type: '6.2L 8',
    })
  })

  test('un campo vacío del scrape no pisa lo guardado', async ({ page }) => {
    await loginAs(page, ASESOR)
    const { modal } = await openUpdateModal(page, scrapeSparse.lot)

    const missing = modal.getByTestId('diff-missing')
    for (const label of ['Motor', 'Transmisión', 'Carrocería', 'Kilometraje']) {
      await expect(missing).toContainText(label)
    }
    await save(modal)
    await expect(modal).toBeHidden()

    expect(
      motivosVehicleColumns(scrapeSparse.id, [
        'engine_type',
        'transmission',
        'body_style',
        'fuel_type',
        'drivetrain',
        'mileage',
        'cylinders',
        'estimated_retail_value',
        'yard_time_zone',
        'sale_status',
        'sale_flags',
        'auction_note',
        'vin',
      ]),
    ).toEqual({
      engine_type: 'V6 guardado',
      transmission: 'manual',
      body_style: 'SUV',
      fuel_type: 'gasolina',
      drivetrain: 'RWD',
      mileage: 5000,
      cylinders: '6',
      estimated_retail_value: 31000,
      yard_time_zone: 'America/Chicago',
      sale_status: 'SOLD',
      sale_flags: ['BUY_NOW'],
      auction_note: 'No tocar',
      vin: '3UTVS2533S8449039',
    })
  })

  test('un scrape sin VIN no vacía el guardado ni dispara H2 en una fase que lo pide', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const { modal } = await openUpdateModal(page, scrapeNoVin.lot)

    await expect(modal.getByTestId('diff-missing')).toContainText('VIN')
    await expect(modal.locator('input[name="vin"]')).toHaveValue(
      'E2EMOTIVOSVIN0002',
    )
    await expect(modal.getByTestId('vin-warning')).toHaveCount(0)
    await save(modal)
    await expect(modal).toBeHidden()
    expect(motivosVehicleColumns(scrapeNoVin.id, ['vin'])).toEqual({
      vin: 'E2EMOTIVOSVIN0002',
    })
  })

  test('un VIN distinto en una fase que lo pide avisa antes de guardar y pide confirmar', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const { modal } = await openUpdateModal(page, scrapeOtherVin.lot)

    const warning = modal.getByTestId('vin-warning')
    await expect(warning).toContainText('E2EMOTIVOSVIN0003')
    await expect(warning).toContainText('1GYS4KEF1ER999999')
    await expect(warning).toContainText(h2Phase)
    await expect(row(modal, 'vin')).toContainText('Identidad')
    await page.screenshot({ path: `${SHOTS}/scrape-vin-aviso.png` })

    // Cancelar la confirmación no guarda nada.
    await save(modal)
    const confirm = page.getByRole('button', { name: 'Actualizar igual' })
    await expect(confirm).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/scrape-vin-confirmar.png` })
    await page.getByRole('button', { name: 'Cancelar' }).last().click()
    await expect(confirm).toBeHidden()
    expect(motivosVehicleColumns(scrapeOtherVin.id, ['vin'])).toEqual({
      vin: 'E2EMOTIVOSVIN0003',
    })

    // Aceptarla guarda el VIN nuevo (la base sólo rechaza vaciarlo).
    await save(modal)
    await page.getByRole('button', { name: 'Actualizar igual' }).click()
    await expect(modal).toBeHidden()
    expect(motivosVehicleColumns(scrapeOtherVin.id, ['vin'])).toEqual({
      vin: '1GYS4KEF1ER999999',
    })
  })

  test('las fotos guardadas se conservan y las nuevas llenan los slots libres', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const { modal } = await openUpdateModal(page, scrapePhotosKeep.lot)

    const photos = row(modal, 'photos')
    await expect(photos).toBeVisible()
    await expect(photos.getByTestId('photo-summary')).toContainText(
      'Se suma 1 foto nueva',
    )
    await expect(photos.getByTestId('photo-summary')).toContainText(
      'No se descarta ninguna guardada',
    )
    await expect(modal.locator('input[name="image_url"]')).toHaveValue(
      RICH_IMAGES[0]!,
    )
    await expect(modal.locator('input[name="image_url_2"]')).toHaveValue(
      '/icon-192.png',
    )
    await expect(modal.locator('input[name="image_url_3"]')).toHaveValue(
      RICH_IMAGES[1]!,
    )
    await photos.screenshot({ path: `${SHOTS}/scrape-fotos-por-defecto.png` })

    await save(modal)
    await expect(modal).toBeHidden()
    expect(
      motivosVehicleColumns(scrapePhotosKeep.id, [
        'image_url',
        'image_url_2',
        'image_url_3',
      ]),
    ).toEqual({
      image_url: RICH_IMAGES[0],
      image_url_2: '/icon-192.png',
      image_url_3: RICH_IMAGES[1],
    })
  })

  test('«sólo las del scrape» muestra la guardada que se descarta antes de guardar', async ({
    page,
  }) => {
    await loginAs(page, ASESOR)
    const { modal } = await openUpdateModal(page, scrapePhotosScrape.lot)

    const photos = row(modal, 'photos')
    await photos.getByRole('radio', { name: 'Sólo las del scrape' }).click()
    await expect(photos.getByTestId('photo-summary')).toContainText(
      'Se descarta 1 guardada',
    )
    await expect(photos.getByTestId('photo-dropped')).toBeVisible()
    await expect(modal.locator('input[name="image_url_2"]')).toHaveValue(
      RICH_IMAGES[1]!,
    )
    await expect(modal.locator('input[name="image_url_3"]')).toHaveValue('')
    await photos.screenshot({ path: `${SHOTS}/scrape-fotos-solo-scrape.png` })

    await save(modal)
    await expect(modal).toBeHidden()
    expect(
      motivosVehicleColumns(scrapePhotosScrape.id, [
        'image_url',
        'image_url_2',
        'image_url_3',
      ]),
    ).toEqual({
      image_url: RICH_IMAGES[0],
      image_url_2: RICH_IMAGES[1],
      image_url_3: null,
    })
  })
})
