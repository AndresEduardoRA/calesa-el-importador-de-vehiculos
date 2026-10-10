import 'server-only'
import { getAppSettingsRow } from '@/lib/app-settings'
import type { AppSettings } from '@/types/database'

export type ConfigHubData = {
  settings: AppSettings | null
}

export async function getConfigHubData(): Promise<ConfigHubData> {
  const { data: settings } = await getAppSettingsRow()

  return {
    settings: settings ?? null,
  }
}
