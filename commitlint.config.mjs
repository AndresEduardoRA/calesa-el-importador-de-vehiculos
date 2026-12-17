// El mensaje de cada commit y el título de cada PR (que es el commit que queda en main): `tipo(scope): descripción`, con los tipos de
// commitlint/config-conventional y los scopes de abajo (las carpetas de src/features y los transversales que fija la tarea I01).
// Lo demás se ajusta a cómo escribe el historial de ip, no al kit: la descripción puede empezar con mayúscula (nombra USA, China,
// DECISIONES, un id de plan como «H19») y ni el título ni las líneas del cuerpo tienen tope de largo (de los 300 commits anteriores a
// esta regla, 246 títulos pasan de 72 caracteres, 103 de 100, y 30 cuerpos tienen líneas de más de 100). Un tope ahora rechazaría la
// forma en que el repo ya escribe sin decir nada nuevo.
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
    'header-max-length': [0],
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
    'subject-case': [0],
    'scope-enum': [ERROR, 'always', [...FEATURES, ...TRANSVERSALES]],
  },
}

export default config
