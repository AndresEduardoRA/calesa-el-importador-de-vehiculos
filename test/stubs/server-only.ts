// Stub de `server-only` para vitest: el paquete real solo existe en el
// entorno de build de Next.js (lanza si un archivo que lo importa se cuela
// en un bundle de cliente). Vitest corre en Node puro y no lo resuelve —
// este alias (ver `vitest.config.mts`) le da un módulo vacío para que los
// archivos con `import 'server-only'` sean testeables directamente.
export {}
