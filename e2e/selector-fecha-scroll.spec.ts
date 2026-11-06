import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDocumentoVencidoFixture,
  createDocumentoVencidoFixture,
  type DocumentoVencidoFixture,
} from './fixtures/db'

/**
 * El calendario del `DateTimePicker` no se cierra por un scroll que no le quita el campo de la vista.
 *
 * Causa (e2e/documentos-vencidos.spec.ts:99, corrida 20261106-194001): el cuerpo del cajón se
 * desplazaba unos píxeles justo antes del clic —lo hacía el reintento de Playwright, que fuerza
 * `scrollIntoView` cuando el campo aún se movía; lo haría la inercia de un trackpad— y el evento
 * `scroll` llegaba un frame DESPUÉS de abrir el calendario. El selector se cerraba con el scroll de
 * cualquier elemento. No depende de reintentos ni de la carga: el cajón se espera quieto, el
 * desplazamiento y el clic van en una sola tarea, y después se miran dos frames.
 *
 * Viewport bajo para que el cuerpo del cajón siempre tenga por dónde desplazarse.
 */
test.use({ viewport: { width: 1280, height: 600 } })

/** Dos frames: el `scroll` pendiente se despacha en el primero. */
function twoFrames(page: Page): Promise<unknown> {
  return page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  )
}

/** El cajón ya llegó a su lugar: sin transición en curso y pegado al borde derecho. */
async function waitDrawerStill(drawer: Locator): Promise<void> {
  await expect
    .poll(() => drawer.evaluate((el) => el.getBoundingClientRect().right))
    .toBe(1280)
  await drawer.evaluate((el) =>
    Promise.all(el.getAnimations().map((a) => a.finished)),
  )
}

test.describe('DateTimePicker dentro de un cajón con scroll', () => {
  let fixture: DocumentoVencidoFixture
  let drawer: Locator
  let trigger: Locator

  test.beforeEach(async ({ page }) => {
    fixture = createDocumentoVencidoFixture()
    await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: /^Documentos/ }).click()
    drawer = page.getByRole('dialog')
    const history = drawer.getByRole('heading', {
      name: 'Historial de documentos',
    })
    await history
      .locator('xpath=following::select[1]')
      .selectOption({ label: fixture.documentTypeName })
    trigger = drawer
      .locator('label:text-is("Vence el (opcional)")')
      .locator('xpath=..')
      .locator('button[aria-haspopup="dialog"]')
    await waitDrawerStill(drawer)
    // Campo en el centro del cuerpo del cajón y quieto, para que lo que sigue lo mueva sólo el test.
    await trigger.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await twoFrames(page)
  })
  test.afterEach(() => cleanupDocumentoVencidoFixture(fixture))

  test('un scroll del cuerpo del cajón en la misma tarea que el clic no cierra el calendario', async ({
    page,
  }) => {
    // Un solo evaluate: desplaza el cuerpo (precondición: se movió) y hace clic. El `scroll` se
    // despacha en el frame siguiente, con el calendario ya abierto.
    const moved = await trigger.evaluate((btn) => {
      let body: HTMLElement | null = btn.parentElement
      while (body && getComputedStyle(body).overflowY !== 'auto') {
        body = body.parentElement
      }
      if (!body) {
        throw new Error('el campo no está en un contenedor con scroll')
      }
      const before = body.scrollTop
      body.scrollTop = before >= 10 ? before - 10 : before + 10
      const after = body.scrollTop
      ;(btn as HTMLButtonElement).click()
      return { before, after }
    })
    expect(moved.after).not.toBe(moved.before)
    expect(moved.after).toBeGreaterThan(0)

    await twoFrames(page)
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await expect(
      page.getByRole('button', { name: /mes anterior/i }),
    ).toBeVisible()
  })

  test('camino de una persona: la rueda sigue girando (inercia) cuando entra el clic en el campo', async ({
    page,
  }) => {
    const body = drawer
      .locator('xpath=.//div[contains(@class,"overflow-y-auto")]')
      .first()
    const scrollTop = () => body.evaluate((el) => el.scrollTop)
    const before = await scrollTop()
    const box = (await trigger.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y - 60)
    // Inercia: varias vueltas de rueda seguidas, sin esperar, y el clic en medio.
    const wheels = (async () => {
      for (let i = 0; i < 12; i++) {
        await page.mouse.wheel(0, -3)
      }
    })()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await wheels

    // La rueda llegó a mover el cuerpo (si no, la prueba no dice nada).
    await expect.poll(scrollTop).not.toBe(before)
    await twoFrames(page)
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await expect(
      page.getByRole('button', { name: /mes anterior/i }),
    ).toBeVisible()
  })
})
