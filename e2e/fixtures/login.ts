import { expect, type Page } from '@playwright/test'

/**
 * Login real por UI como un usuario del seed local (password fija del seed;
 * `auth.setup.ts` ya garantiza que el stack es local). Para los specs que
 * corren como alguien distinto del owner del `storageState` por defecto.
 */
export async function loginAs(page: Page, email: string): Promise<void> {
  await page.goto('/auth/login')
  await page.getByPlaceholder('tu@correo.com').fill(email)
  await page.getByPlaceholder('••••••••').fill('password123')
  const submit = page.getByRole('button', { name: 'Ingresar' })
  await expect(submit).toBeEnabled()
  await submit.click()
  await page.waitForURL('**/dashboard')
}
