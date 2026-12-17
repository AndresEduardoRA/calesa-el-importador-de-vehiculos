## Qué cambia y por qué

<!-- El título del PR es el mensaje del commit que queda en main (se integra con squash): `tipo(scope): descripción`. -->

## Cómo se verificó

- [ ] `pnpm lint`, `pnpm typecheck` y `pnpm test`
- [ ] e2e de lo tocado (en un carril: `pnpm test:e2e e2e/<spec>.spec.ts`)
- [ ] Si toca `supabase/`: `pnpm gen:types` y `pnpm gen:sql-snapshot` sin diff, `pnpm verify:leaks`

## Pendiente o fuera de alcance
