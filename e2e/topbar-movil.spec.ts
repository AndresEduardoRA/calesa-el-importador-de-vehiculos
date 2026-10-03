import { expect, test } from '@playwright/test'

/**
 * El topbar en celular no desborda: a 360, 375 y 390px el header entra en una
 * sola línea (sin scroll horizontal, sin cajas superpuestas) y cada control
 * táctil mide al menos 44px. Los dos tipos de cambio siguen visibles.
 */
const ANCHOS = [360, 375, 390] as const

for (const ancho of ANCHOS) {
  test(`topbar no desborda a ${ancho}px`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 800 })
    await page.goto('/dashboard')

    const header = page.locator('header').first()
    await expect(header).toBeVisible()

    const medidas = await header.evaluate((el) => {
      const h = el.getBoundingClientRect()
      const hijos = Array.from(el.querySelectorAll('button, a, span, p'))
        .filter((n) => (n as HTMLElement).offsetParent !== null)
        .map((n) => {
          const r = n.getBoundingClientRect()
          return {
            tag: n.tagName,
            texto: n.textContent?.trim() ?? '',
            x: r.x,
            y: r.y,
            w: r.width,
            h: r.height,
            right: r.right,
          }
        })
      return {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        docScroll: document.documentElement.scrollWidth,
        docClient: document.documentElement.clientWidth,
        headerHeight: h.height,
        hijos,
      }
    })

    expect(
      medidas.docScroll,
      'scroll horizontal de la página',
    ).toBeLessThanOrEqual(medidas.docClient)
    expect(medidas.scrollWidth, 'desborde del header').toBeLessThanOrEqual(
      medidas.clientWidth,
    )
    expect(
      medidas.headerHeight,
      'el header sigue en una sola altura de barra',
    ).toBeLessThanOrEqual(64)

    // Controles táctiles: ningún botón del header baja de 44px.
    const botones = medidas.hijos.filter((n) => n.tag === 'BUTTON' && n.w > 0)
    for (const b of botones) {
      expect(b.h, `alto de «${b.texto || 'botón'}»`).toBeGreaterThanOrEqual(44)
      expect(b.w, `ancho de «${b.texto || 'botón'}»`).toBeGreaterThanOrEqual(44)
    }

    // Sin superposición horizontal entre botones del header.
    const ordenados = [...botones].sort((a, b) => a.x - b.x)
    for (let i = 1; i < ordenados.length; i++) {
      expect(ordenados[i]!.x, 'botones superpuestos').toBeGreaterThanOrEqual(
        ordenados[i - 1]!.right - 0.5,
      )
    }

    // El botón de recargar y el de menú siguen visibles en móvil.
    await expect(
      page.getByRole('button', { name: 'Recargar página' }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Menú', exact: true }),
    ).toBeVisible()
    // Los dos tipos de cambio (oficial y paralelo) siguen en el DOM visibles.
    await expect(page.getByTitle(/tipo de cambio/)).toBeVisible()
  })
}
