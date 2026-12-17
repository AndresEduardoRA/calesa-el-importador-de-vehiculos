import path from 'node:path'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    // `e2e/` son specs de Playwright (`test`/`expect` de `@playwright/test`,
    // no de vitest) — sin esto, vitest los recoge igual y los corre con
    // fixtures que no entiende.
    // `scripts/diagnosticos/` guarda specs de Playwright de un diagnóstico
    // (se copian a `e2e/` para correrlos): por lo mismo, vitest no los toca.
    // `*.test.mjs` son del kit y corren con `node --test` (`pnpm test:kit`); `.claude/worktrees/` son los carriles: cada uno
    // corre sus propias pruebas. `.orquestador/` son los datos del orquestador (sus worktrees incluidos).
    exclude: [
      ...configDefaults.exclude,
      'e2e/**',
      'scripts/diagnosticos/**',
      '**/*.test.mjs',
      '.claude/worktrees/**',
      '.orquestador/**',
    ],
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
