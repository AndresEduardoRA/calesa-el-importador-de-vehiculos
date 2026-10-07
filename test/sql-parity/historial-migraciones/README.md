# Historial de migraciones (congelado)

Las 145 migraciones que corrieron hasta `20261007110000`, tal cual se escribieron. **La CLI no las aplica**: desde el aplastado del 2026-10-07,
`supabase db reset` construye la base con los tres archivos de `supabase/migrations/`, que dejan el mismo catálogo
([`docs/DECISIONES.md`](../../../docs/DECISIONES.md), 2026-10-07).

Están acá porque son la única fuente de «cómo era una función antes de que la redefinieran»: los tests que fijan una redefinición
(«sólo inserciones», «nadie la vuelve a definir después») las leen con `readMigration()` / `historyFiles()` de
[`../catalog.ts`](../catalog.ts).

- **No se editan ni se agregan archivos.** Un cambio de esquema nuevo es una migración nueva en `supabase/migrations/`.
- Las que todavía no están en producción se despliegan desde acá ([`docs/despliegue-repuestos.md`](../../../docs/despliegue-repuestos.md)),
  nunca desde `supabase/migrations/`.
