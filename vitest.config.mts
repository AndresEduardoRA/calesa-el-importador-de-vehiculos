import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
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
