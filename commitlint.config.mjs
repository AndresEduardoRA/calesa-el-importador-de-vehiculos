// El mensaje de cada commit y el título de cada PR (que es el commit que queda en main): `tipo(scope): descripción`.
// Tipos en inglés (los de commitlint/config-conventional); descripción en español, que empieza en minúscula. A diferencia del
// kit, no se exige todo en minúscula: el historial de ip nombra USA, China o DUI (la regla de config-conventional alcanza).
// Scopes: una carpeta de src/features o uno de los transversales que ya usaba el historial.
import { readdirSync } from 'node:fs'

const ERROR = 2 // severidad de commitlint: 0 apagada, 1 aviso, 2 error

// Las features son las carpetas de src/features: una feature nueva es un scope nuevo sin tocar este archivo.
const FEATURES = readdirSync(new URL('./src/features/', import.meta.url), {
  withFileTypes: true,
})
  .filter((d) => d.isDirectory())
  .map((d) => d.name)

const TRANSVERSALES = [
  'ui',
  'db',
  'e2e',
  'rbac',
  'docs',
  'ci',
  'deps',
  'app',
  'flujo',
]

const config = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'subject-empty': [ERROR, 'never'],
    'subject-full-stop': [ERROR, 'never', '.'],
    'header-max-length': [ERROR, 'always', 72],
    'scope-enum': [ERROR, 'always', [...FEATURES, ...TRANSVERSALES]],
  },
}

export default config
