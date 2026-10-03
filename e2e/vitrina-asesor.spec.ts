import { expect, test, type Page } from '@playwright/test'
import {
  cleanupShowcaseFixture,
  createShowcaseFixture,
  setAdvisorShowcaseKey,
  showcaseRow,
  trashShowcaseVehicle,
  type ShowcaseFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * La pestaña Vitrina (`?vtab=vitrina`) de `/vehiculos/{usa,china,oficina}/[id]` se
 * abre con la clave `vehicles.showcase.write`, no con el rol. `asesor1` la tiene
 * (se la concede la migración al rol `advisor`) y NO creó ninguno de los tres
 * vehículos de prueba, que son del dueño: antes la RLS le devolvía cero filas y el
 * recálculo del precio público quedaba viejo sin error.
 *
 * Lo que se mide es lo que guarda la BASE (`showcaseRow`, como postgres), no lo que
 * pinta la pantalla: un toast de «Publicado» sin escritura es justo el fallo que
 * esta prueba tiene que atrapar.
 */
test.use({ storageState: { cookies: [], origins: [] } })

let fixture: ShowcaseFixture

test.beforeAll(() => {
  fixture = createShowcaseFixture()
})

test.afterAll(() => {
  // Pase lo que pase en los tests, el rol `advisor` vuelve a tener la clave.
  setAdvisorShowcaseKey(true)
  cleanupShowcaseFixture(fixture)
})

function toast(page: Page, text: string) {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

function vitrinaTab(page: Page) {
  return page.getByRole('tab', { name: 'Vitrina' })
}

async function openVitrina(page: Page, path: string) {
  await page.goto(`${path}?vtab=vitrina`)
  await page.waitForLoadState('networkidle')
  await expect(vitrinaTab(page)).toBeVisible()
}

/** El interruptor «Publicar en el sitio»: confirma el diálogo de publicar. */
async function publish(page: Page) {
  await page.getByRole('switch', { name: /Publicar en el sitio/ }).click()
  await page.getByRole('button', { name: 'Publicar', exact: true }).click()
  await expect(toast(page, 'Publicado en el sitio')).toBeVisible()
}

async function savePrice(page: Page, usd: number, note: string) {
  await page.getByPlaceholder('—').fill(String(usd))
  await page.getByPlaceholder('Ej. Puesto en Santa Cruz').fill(note)
  await page.getByRole('button', { name: 'Guardar precio' }).click()
  await expect(toast(page, 'Precio público guardado')).toBeVisible()
}

test.describe('un asesor que NO creó el vehículo', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, fixture.advisorEmail)
  })

  test('publica uno USA y uno China, y el precio público se recalcula cada vez que cambia el override', async ({
    page,
  }) => {
    // Punto de partida: ninguno es suyo, ninguno está publicado ni tiene precio.
    for (const row of [
      showcaseRow('vehicles', fixture.usaId),
      showcaseRow('catalog_vehicles', fixture.chinaId),
    ]) {
      expect(row.is_public).toBe(false)
      expect(row.public_price_from_usd).toBeNull()
      expect(row.created_by).not.toBeNull()
    }

    // ── USA ──────────────────────────────────────────────────────────────
    await openVitrina(page, `/vehiculos/usa/${fixture.usaId}`)
    await publish(page)
    await savePrice(page, 25000, 'Puesto en Santa Cruz')

    await expect
      .poll(() => showcaseRow('vehicles', fixture.usaId).public_price_usd)
      .toBe(25000)
    const usa1 = showcaseRow('vehicles', fixture.usaId)
    expect(usa1.is_public).toBe(true)
    expect(usa1.public_price_note).toBe('Puesto en Santa Cruz')
    expect(usa1.updated_by).not.toBe(usa1.created_by)
    // El recálculo corrió con la base nueva: el piso del rango es la base, el
    // techo está por encima, y los dos tipos de cambio quedaron sellados.
    expect(usa1.public_price_from_usd).not.toBeNull()
    expect(usa1.public_price_from_usd!).toBeLessThanOrEqual(25000)
    expect(usa1.public_price_from_usd!).toBeGreaterThanOrEqual(22500)
    expect(usa1.public_price_to_usd!).toBeGreaterThan(
      usa1.public_price_from_usd!,
    )
    expect(usa1.public_price_blue).not.toBeNull()

    // Otro override: el rango se mueve con él (no queda el viejo).
    await savePrice(page, 40000, 'Puesto en Santa Cruz')
    await expect
      .poll(() => showcaseRow('vehicles', fixture.usaId).public_price_usd)
      .toBe(40000)
    const usa2 = showcaseRow('vehicles', fixture.usaId)
    expect(usa2.public_price_from_usd!).toBeGreaterThan(
      usa1.public_price_to_usd!,
    )
    expect(usa2.public_price_from_usd!).toBeLessThanOrEqual(40000)

    // ── China ────────────────────────────────────────────────────────────
    await openVitrina(page, `/vehiculos/china/${fixture.chinaId}`)
    await publish(page)
    await savePrice(page, 18000, 'FOB + flete')

    await expect
      .poll(
        () => showcaseRow('catalog_vehicles', fixture.chinaId).public_price_usd,
      )
      .toBe(18000)
    const china = showcaseRow('catalog_vehicles', fixture.chinaId)
    expect(china.is_public).toBe(true)
    expect(china.public_price_note).toBe('FOB + flete')
    expect(china.updated_by).not.toBe(china.created_by)
    expect(china.public_price_from_usd).not.toBeNull()
    expect(china.public_price_from_usd!).toBeLessThanOrEqual(18000)
    expect(china.public_price_from_usd!).toBeGreaterThanOrEqual(16000)
    expect(china.public_price_to_usd!).toBeGreaterThan(
      china.public_price_from_usd!,
    )
    expect(china.public_price_blue).not.toBeNull()

    // Despublicar y destacar también guardan.
    await page.getByRole('switch', { name: /Destacado/ }).click()
    await expect(toast(page, 'Marcado como destacado')).toBeVisible()
    await expect
      .poll(
        () => showcaseRow('catalog_vehicles', fixture.chinaId).public_highlight,
      )
      .toBe(true)
    await page.getByRole('switch', { name: /Publicar en el sitio/ }).click()
    await expect(toast(page, 'Quitado del sitio')).toBeVisible()
    await expect
      .poll(() => showcaseRow('catalog_vehicles', fixture.chinaId).is_public)
      .toBe(false)
  })

  test('Oficina: publica y destaca, y la ficha sigue sin ofrecerle editar', async ({
    page,
  }) => {
    await openVitrina(page, `/vehiculos/oficina/${fixture.officeId}`)
    await publish(page)
    await page.getByRole('switch', { name: /Destacado/ }).click()
    await expect(toast(page, 'Marcado como destacado')).toBeVisible()

    await expect
      .poll(() => showcaseRow('office_vehicles', fixture.officeId).is_public)
      .toBe(true)
    expect(showcaseRow('office_vehicles', fixture.officeId)).toMatchObject({
      public_highlight: true,
    })
    // Oficina no tiene override de precio: el panel no lo ofrece.
    await expect(page.getByPlaceholder('Ej. Puesto en Santa Cruz')).toHaveCount(
      0,
    )

    // Publicar no es gestionar: la cabecera sigue sin «Editar» (eso es canManage).
    await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0)
  })

  test('China: tiene la vitrina pero no el editor de compra China y FOB ni el botón Editar', async ({
    page,
  }) => {
    await page.goto(`/vehiculos/china/${fixture.chinaId}`)
    await page.waitForLoadState('networkidle')
    await expect(vitrinaTab(page)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Editar precio' }),
    ).toHaveCount(0)
  })
})

test('control: quien gestiona la ficha (el dueño) sí ve Editar y el editor de precios (compra China, FOB)', async ({
  page,
}) => {
  await loginAs(page, 'owner@importadora.bo')
  await page.goto(`/vehiculos/china/${fixture.chinaId}`)
  await page.waitForLoadState('networkidle')
  await expect(
    page.getByRole('button', { name: 'Editar' }).first(),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Editar precio' }),
  ).toBeVisible()
})

test.describe('sin la clave', () => {
  test.beforeAll(() => {
    setAdvisorShowcaseKey(false)
  })
  test.afterAll(() => {
    setAdvisorShowcaseKey(true)
  })

  test('el asesor no ve la pestaña Vitrina en ninguno de los tres orígenes', async ({
    page,
  }) => {
    await loginAs(page, fixture.advisorEmail)
    for (const path of [
      `/vehiculos/usa/${fixture.usaId}`,
      `/vehiculos/china/${fixture.chinaId}`,
      `/vehiculos/oficina/${fixture.officeId}`,
    ]) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      await expect(page.getByRole('tablist').first()).toBeVisible()
      await expect(vitrinaTab(page)).toHaveCount(0)
    }
  })

  test('el dueño en perspectiva «asesor» ve lo mismo que el asesor: sin clave, sin pestaña', async ({
    page,
    context,
  }) => {
    await loginAs(page, 'owner@importadora.bo')
    await context.addCookies([
      {
        name: 'perspective',
        value: 'advisor',
        url: new URL(page.url()).origin,
      },
    ])
    await page.goto(`/vehiculos/china/${fixture.chinaId}`)
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('tab', { name: 'Resumen' })).toBeVisible()
    await expect(vitrinaTab(page)).toHaveCount(0)
  })
})

test('con la clave, el dueño en perspectiva «asesor» ve la pestaña, como el asesor', async ({
  page,
  context,
}) => {
  setAdvisorShowcaseKey(true)
  await loginAs(page, 'owner@importadora.bo')
  await context.addCookies([
    {
      name: 'perspective',
      value: 'advisor',
      url: new URL(page.url()).origin,
    },
  ])
  await page.goto(`/vehiculos/china/${fixture.chinaId}`)
  await page.waitForLoadState('networkidle')
  await expect(vitrinaTab(page)).toBeVisible()
  // …y, simulando asesor, tampoco gestiona la ficha.
  await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0)
})

// Va al final: manda el vehículo de prueba USA a la papelera.
test('un vehículo en la papelera no se publica: el mensaje dice qué hacer y no se escribe nada', async ({
  page,
}) => {
  await loginAs(page, fixture.advisorEmail)
  await openVitrina(page, `/vehiculos/usa/${fixture.usaId}`)
  const antes = showcaseRow('vehicles', fixture.usaId)

  // La ficha sigue abierta; en otra pestaña alguien manda el vehículo a la papelera.
  trashShowcaseVehicle('vehicles', fixture.usaId)

  // Despublicar no pide confirmación; publicar sí. Se hace lo que toque según
  // cómo esté la ficha, y la base lo rechaza igual.
  const interruptor = page.getByRole('switch', { name: /Publicar en el sitio/ })
  const estabaPublicado =
    (await interruptor.getAttribute('aria-checked')) === 'true'
  await interruptor.click()
  if (!estabaPublicado) {
    await page.getByRole('button', { name: 'Publicar', exact: true }).click()
  }
  await expect(
    toast(page, 'El vehículo está en la papelera: restauralo'),
  ).toBeVisible()
  expect(showcaseRow('vehicles', fixture.usaId).is_public).toBe(antes.is_public)
})
