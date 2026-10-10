import { expect, test, type Page } from '@playwright/test'
import {
  profileFormFacts,
  restoreProfiles,
  snapshotProfiles,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * La barra «N cambios sin guardar» de `/perfil`. El guardado siempre llegó a la base; lo
 * que fallaba era todo lo demás (diagnóstico del 2026-10-10): la barra no se iba nunca
 * tras un `ok`, el «Guardado» y los errores quedaban al pie de la tarjeta (tapados por la
 * propia barra o fuera de pantalla), un avatar que no es del bucket propio —todos los del
 * seed, en `picsum.photos`— rechazaba cualquier guardado de Datos personales, un error
 * borraba lo tipeado, y la burbuja del chat tapaba un cuarto del botón.
 *
 * Lo que se mide es lo que guarda la BASE (`profileFormFacts`, como postgres) además de
 * lo que pinta la barra: una barra que desaparece sin escritura sería el fallo inverso.
 */
test.use({ storageState: { cookies: [], origins: [] } })

/** Diego Vargas: sin foto. */
const SIN_FOTO = 'asesor3@importadora.bo'
/** Miguel Torrez: `avatar_url` del seed, en `picsum.photos` (no es del bucket `avatars`). */
const FOTO_EXTERNA = 'asesor1@importadora.bo'

let snapshot: string

test.beforeAll(() => {
  snapshot = snapshotProfiles([SIN_FOTO, FOTO_EXTERNA])
})

// Cada test deja las dos filas como las encontró, `updated_at` incluido.
test.afterEach(() => {
  restoreProfiles(snapshot)
})

function saveBar(page: Page) {
  return page.getByTestId('perfil-save-bar')
}

function saveButton(page: Page) {
  return page.getByRole('button', { name: 'Guardar cambios' })
}

async function openPerfil(page: Page, email: string) {
  await loginAs(page, email)
  await page.goto('/perfil')
  // Hidratado: sin esto un `fill` temprano no dispara el `onChange` que enciende la barra.
  await page.waitForLoadState('networkidle')
  await expect(page.locator('#personal-form')).toBeVisible()
}

/** Cuenta los POST de server action que salen de la página. */
function countActionPosts(page: Page): () => number {
  let posts = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.headers()['next-action']) {
      posts += 1
    }
  })
  return () => posts
}

test('el asesor guarda Nombre: «Guardando…» con los botones deshabilitados y la barra se va sola', async ({
  page,
}) => {
  await openPerfil(page, SIN_FOTO)
  await expect(saveBar(page)).toBeHidden()

  await page.locator('[name=full_name]').fill('Diego Vargas E2E')
  await expect(saveBar(page)).toContainText('1 cambio sin guardar · Nombre')

  // La action tarda ~150 ms: se la demora para poder mirar la barra mientras guarda.
  await page.route('**/perfil', async (route) => {
    if (route.request().method() === 'POST') {
      await new Promise((resolve) => setTimeout(resolve, 1_000))
    }
    await route.continue()
  })
  await saveButton(page).click()
  await expect(
    saveBar(page).getByRole('button', { name: 'Guardando…' }),
  ).toBeDisabled()
  await expect(
    saveBar(page).getByRole('button', { name: 'Descartar' }),
  ).toBeDisabled()

  await expect(saveBar(page)).toBeHidden()
  expect(profileFormFacts(SIN_FOTO).fullName).toBe('Diego Vargas E2E')
  await expect(page.locator('[name=full_name]')).toHaveValue('Diego Vargas E2E')
})

test('un perfil con avatar externo guarda Nombre y la foto queda como estaba', async ({
  page,
}) => {
  const before = profileFormFacts(FOTO_EXTERNA)
  expect(before.avatarUrl).toContain('picsum.photos')

  await openPerfil(page, FOTO_EXTERNA)
  await page.locator('[name=full_name]').fill('Miguel Torrez E2E')
  await saveButton(page).click()

  await expect(saveBar(page)).toBeHidden()
  expect(profileFormFacts(FOTO_EXTERNA)).toEqual({
    ...before,
    fullName: 'Miguel Torrez E2E',
  })
})

test('un handle inválido: el error se lee en la barra, no se envía nada y lo tipeado sigue ahí', async ({
  page,
}) => {
  const before = profileFormFacts(SIN_FOTO)
  await openPerfil(page, SIN_FOTO)
  const posts = countActionPosts(page)

  await page.locator('[name=handle]').fill('AB')
  await page.locator('[name=address]').fill('Calle E2E 123')
  await saveButton(page).click()

  await expect(saveBar(page).getByRole('alert')).toHaveText(
    'Solo minúsculas, números, _ o -',
  )
  await expect(saveBar(page)).toContainText(
    '2 cambios sin guardar · Usuario, Dirección',
  )
  await expect(page.locator('[name=handle]')).toHaveValue('AB')
  await expect(page.locator('[name=address]')).toHaveValue('Calle E2E 123')
  expect(posts()).toBe(0)
  expect(profileFormFacts(SIN_FOTO)).toEqual(before)
})

test('un handle que ya usa otro: mensaje en español en la barra, nada se pierde y al corregirlo guarda', async ({
  page,
}) => {
  const before = profileFormFacts(SIN_FOTO)
  const taken = profileFormFacts(FOTO_EXTERNA).handle
  expect(taken).not.toBeNull()

  await openPerfil(page, SIN_FOTO)
  await page.locator('[name=full_name]').fill('Diego Vargas E2E')
  await page.locator('[name=handle]').fill(taken!)
  await saveButton(page).click()

  const alert = saveBar(page).getByRole('alert')
  await expect(alert).toHaveText(
    'Ese usuario (handle) ya lo usa otra persona. Probá con otro.',
  )
  await expect(saveBar(page)).not.toContainText('duplicate key')
  await expect(saveBar(page)).toContainText(
    '2 cambios sin guardar · Nombre, Usuario',
  )
  await expect(page.locator('[name=full_name]')).toHaveValue('Diego Vargas E2E')
  await expect(page.locator('[name=handle]')).toHaveValue(taken!)
  expect(profileFormFacts(SIN_FOTO)).toEqual(before)

  await page.locator('[name=handle]').fill('diego-vargas-e2e')
  await saveButton(page).click()
  await expect(saveBar(page)).toBeHidden()
  expect(profileFormFacts(SIN_FOTO)).toEqual({
    ...before,
    fullName: 'Diego Vargas E2E',
    handle: 'diego-vargas-e2e',
  })
})

test('guardan las dos tarjetas y una falla: la barra queda sólo con lo que falló', async ({
  page,
}) => {
  const before = profileFormFacts(SIN_FOTO)
  const taken = profileFormFacts(FOTO_EXTERNA).handle

  await openPerfil(page, SIN_FOTO)
  await page.locator('[name=handle]').fill(taken!)
  await page.locator('[name=social_fb]').fill('diego.e2e')
  await expect(saveBar(page)).toContainText(
    '2 cambios sin guardar · Usuario, Facebook',
  )
  await saveButton(page).click()

  // Redes guardó y salió de la barra; Datos personales sigue pendiente, con su error.
  await expect(saveBar(page)).toContainText('1 cambio sin guardar · Usuario')
  await expect(saveBar(page)).not.toContainText('Facebook')
  await expect(saveBar(page).getByRole('alert')).toHaveText(
    'Ese usuario (handle) ya lo usa otra persona. Probá con otro.',
  )
  await expect(saveButton(page)).toBeEnabled()
  expect(profileFormFacts(SIN_FOTO)).toEqual({
    ...before,
    socialFb: 'diego.e2e',
  })
})

test.describe('a 1366×768, con la burbuja del chat', () => {
  test.use({ viewport: { width: 1366, height: 768 } })

  test('todo «Guardar cambios» recibe el clic, también su borde derecho; de 1024 a 1920 la burbuja no lo pisa', async ({
    page,
  }) => {
    await openPerfil(page, SIN_FOTO)
    const bubble = page.getByRole('button', { name: /^Abrir chat/ })
    await expect(bubble).toBeVisible()

    await page.locator('[name=full_name]').fill('Diego Vargas E2E')
    const button = saveButton(page)
    await expect(button).toBeVisible()

    // Una grilla de puntos sobre el botón: ninguno cae sobre otro elemento. (En las
    // esquinas redondeadas el punto da con la barra, que lo contiene: eso no es taparlo.)
    // La burbuja existe desde 1024 px: se miden los dos extremos y se termina en 1366.
    for (const viewport of [
      { width: 1024, height: 768 },
      { width: 1920, height: 1080 },
      { width: 1366, height: 768 },
    ]) {
      await page.setViewportSize(viewport)
      await expect(bubble).toBeVisible()
      const covered = await button.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        const hits: string[] = []
        for (let i = 0; i < 40; i++) {
          for (let j = 0; j < 8; j++) {
            const x = rect.left + ((i + 0.5) * rect.width) / 40
            const y = rect.top + ((j + 0.5) * rect.height) / 8
            const top = document.elementFromPoint(x, y)
            if (top !== el && !el.contains(top) && !top?.contains(el)) {
              hits.push(top?.getAttribute('aria-label') ?? top?.tagName ?? '∅')
            }
          }
        }
        return hits
      })
      expect(covered, `${viewport.width}×${viewport.height}`).toEqual([])
    }

    // El clic en el borde derecho, donde antes estaba la burbuja, guarda (y no abre el chat).
    const box = await button.boundingBox()
    await button.click({ position: { x: box!.width - 4, y: box!.height / 2 } })
    await expect(saveBar(page)).toBeHidden()
    await expect(bubble).toBeVisible()
    expect(profileFormFacts(SIN_FOTO).fullName).toBe('Diego Vargas E2E')
  })
})
