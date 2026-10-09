# Seed demo (sólo para `pnpm verify:demo`)

El seed de desarrollo (`supabase/seed/`) refleja la configuración de producción y
**no tiene datos operativos**. Estos nueve archivos son el seed anterior, tal cual
estaba en `878ec7ec^`: 70 vehículos, 60 leads, 53 cotizaciones, chat, agenda,
24 fases inventadas. No están en `[db.seed].sql_paths` de `config.toml`, así que
`supabase db reset` a secas **no los carga** y nunca llegan a producción.

Los usa un solo comando:

```bash
pnpm verify:demo            # reset con este seed → los siete verify:* → reset normal
pnpm db:reset:demo          # sólo el reset con este seed (sin verify:*); para volver: supabase db reset
KEEP_DEMO=1 pnpm verify:demo   # idem, pero deja la base con el demo (para depurar uno)
```

`scripts/verify-demo.sh` hace `supabase db reset --sql-paths ./seed-demo/…` (sin
pasar por el seed de prod: el demo asume que parte de «sólo migraciones»), corre
`verify:leaks`, `customs-tax`, `chat-visibility`, `document-tasks`, `inbox`,
`chain-scale` y `formulas` sin cortar al primer fallo, y al salir vuelve a
`supabase db reset`. Usa la CLI instalada y se niega a correr desde un worktree.

Esos siete scripts nombran filas por UUID (`c0000000-…` leads, `d0000000-…`
vehículos, `f0000000-…` cotización, `13000000-…` evento, `17000000-…` chats,
`19000000-…` tareas) o toman «la primera fila». Si uno falla con «no existe el
lead/vehículo X» sobre el seed normal, no es una regresión: falta cargar esto.

## Cuando cambie el esquema

Estos archivos son `INSERT` con columnas explícitas. Una columna nueva `NOT NULL`
sin default, o una borrada, hace fallar el reset de `verify:demo` con el error de
SQL a la vista (`supabase db reset --sql-paths …`). Se arregla en el `INSERT`
que lo dice, a mano, como cualquier otro SQL del repo. **No** se regeneran desde
prod ni se mezclan con `supabase/seed/`.

Usuarios y contraseña: los mismos del seed normal (`owner@importadora.bo`,
`password123`).
