import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

export default defineConfig([
  ...nextVitals,
  ...nextTs,

  globalIgnores([
    '.next/**',
    '.next-e2e/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'coverage/**',
    'dist/**',
    'docs/**',
    // Los carriles (worktrees de .claude/worktrees): cada uno se revisa en el suyo.
    '.claude/worktrees/**',
  ]),

  {
    rules: {
      // React Compiler
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',

      // JS
      curly: ['error', 'all'],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'error',
      'object-shorthand': 'error',
      'prefer-template': 'error',
      'prefer-arrow-callback': 'error',
      'no-duplicate-imports': 'error',
      'no-unreachable': 'error',
      'no-constant-condition': 'error',
      'no-debugger': 'error',
      'no-alert': 'error',

      // TypeScript
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],

      // Console
      'no-console': [
        'error',
        {
          allow: ['warn', 'error'],
        },
      ],
    },
  },

  // RBAC — una sola puerta (docs/rbac/00-diseno-rbac.md §6.4).
  //
  // La Fase 3 borró ROLE_GATE, la copia en TypeScript del CASE de SQL. Esta
  // regla es lo que impide que la duplicación vuelva por la ventana: resolver
  // permisos es llamar a getEffectivePermissions(), no invocar la fachada a
  // mano y combinar el resultado con el rol.
  //
  // Alcance deliberadamente acotado a las RPC de permisos, no a `profile.role`:
  // ~20 páginas todavía comparan el rol para decidir qué muestran, y sus claves
  // de permiso llegan con las Fases 4–7, hoy diferidas. Prohibirlo hoy sería
  // una lista blanca de 20 archivos que no enseña nada.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/features/auth/lib/permissions.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.property.name='rpc'][arguments.0.value='has_permission']",
          message:
            'No llames has_permission() desde el frontend. Los permisos se resuelven en un solo lugar: getEffectivePermissions() de @/features/auth/lib/permissions, que ya intersecta con la perspectiva en SQL.',
        },
        {
          selector:
            "CallExpression[callee.property.name='rpc'][arguments.0.value='my_permissions']",
          message:
            'my_permissions() ignora la perspectiva. Usá getEffectivePermissions() de @/features/auth/lib/permissions.',
        },
        {
          selector:
            "CallExpression[callee.property.name='rpc'][arguments.0.value='my_effective_permissions']",
          message:
            'Llamá a getEffectivePermissions() de @/features/auth/lib/permissions, que la cachea por request. Es el único lugar que invoca esta RPC.',
        },
        {
          // Un conteo con `head: true` hace un HEAD, y PostgREST cierra la conexión
          // TCP tras responderlo (200 sin Content-Length ni `Connection: close`).
          selector:
            "ObjectExpression:has(> Property[key.name='count']) > Property[key.name='head'][value.value=true]",
          message:
            "No cuentes con `head: true`: PostgREST cierra la conexión después de un HEAD sin avisarlo, el gateway la devuelve a su pool y un POST (toda RPC) que la toma recibe 502. Contá con `{ count: 'exact' }` + `.limit(0)`. Ver docs/DECISIONES.md#2026-11-04--contar-sin-head-postgrest-cierra-la-conexión-tras-un-head.",
        },
      ],
    },
  },

  // Convención de tipos: components/, lib/ y las features ya refactorizadas
  // (cotizaciones, leads, vehiculos). Acotado a estos árboles para no
  // disparar ruido en el resto del proyecto todavía sin refactorizar.
  {
    files: [
      'src/components/**/*.{ts,tsx}',
      'src/lib/**/*.{ts,tsx}',
      'src/features/cotizaciones/**/*.{ts,tsx}',
      'src/features/leads/**/*.{ts,tsx}',
      'src/features/vehiculos/**/*.{ts,tsx}',
    ],
    rules: {
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-import-type-side-effects': 'error',
      // no-duplicate-type-constituents requiere linting type-aware
      // (parserOptions.project), que el proyecto no tiene configurado hoy —
      // activarlo es un cambio de infraestructura aparte, fuera de esta tarea.
    },
  },
])
