import path from 'node:path'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    // `e2e/` son specs de Playwright (`test`/`expect` de `@playwright/test`,
    // no de vitest) — sin esto, vitest los recoge igual y los corre con
    // fixtures que no entiende.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      // 'server-only' solo existe en el entorno de build de Next.js — ver
      // test/stubs/server-only.ts.
      'server-only': path.resolve(
        import.meta.dirname,
        './test/stubs/server-only.ts',
      ),
    },
  },
})
