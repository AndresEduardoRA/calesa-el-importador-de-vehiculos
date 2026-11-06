import type { Browser, FullProject, Page } from '@playwright/test'

/**
 * Los dos pasos de «invitar y abrir el enlace» que comparten los specs de auth (`auth-invitacion`, `auth-recuperar`):
 * el admin invita desde Equipo, y la persona abre el enlace en un navegador aparte, sin la sesión del admin.
 */

/** El admin invita desde Equipo, por la interfaz. Deja la ventana en «invitación enviada». */
export async function inviteViaUi(page: Page, email: string, roleName: string) {
  await page.goto('/configuracion/equipo')
  await page.getByTestId('invite-person').click()
  await page.getByTestId('invite-email').fill(email)
  await page.getByTestId('invite-role').selectOption({ label: roleName })
  await page.getByTestId('invite-submit').click()
}

/** Un navegador aparte (sin la sesión del admin), con la misma forma de pantalla que el proyecto. */
export async function inviteePage(browser: Browser, project: FullProject) {
  const use = project.use
  const context = await browser.newContext({
    ...(use.baseURL ? { baseURL: use.baseURL } : {}),
    ...(use.viewport ? { viewport: use.viewport } : {}),
    ...(use.isMobile != null ? { isMobile: use.isMobile } : {}),
    ...(use.hasTouch != null ? { hasTouch: use.hasTouch } : {}),
    storageState: { cookies: [], origins: [] },
  })
  return { context, page: await context.newPage() }
}
