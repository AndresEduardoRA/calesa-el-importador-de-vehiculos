---
paths:
  - 'src/features/**/queries/**'
  - 'src/features/**/actions/**'
  - 'src/features/**/actions.ts'
  - 'src/features/**/hooks/**'
  - 'src/app/**/page.tsx'
  - 'src/lib/supabase/**'
---

# Capa de datos

Índices y truncamiento: [`escala.md`](escala.md).

## Regla de la capa de datos (dura)

**Ningún componente, hook o página consulta Supabase directamente.**

- Lecturas → `queries/` (`import 'server-only'`), o `*.client.ts` para fetch/realtime desde el browser.
- Mutaciones → `actions/` (`'use server'`).
- Las páginas de `src/app/` obtienen todo vía `queries/` y lo bajan por props.
- **No hacer barrels de server actions.** Importar cada archivo `'use server'` directamente; un `index.ts` que re-exporta acciones
  rompe el tree-shaking de `'use server'`.

## `router.refresh()` tras mutar

**La action revalida y el cliente no vuelve a refrescar.** `revalidatePath(...)` en la action ya re-renderiza la pantalla actual
completa dentro del mismo POST (de _cualquier_ ruta: Next marca `pathWasRevalidated` sin mirar el path), así que un
`router.refresh()` a continuación repite el render entero.

- `router.refresh()` **sólo cuando la action invocada NO revalida en el camino de éxito.** Si revalida, se quita. No se agrega un
  `revalidatePath` a una action para poder quitar un refresh.
- **Se queda** en: (a) una mutación hecha desde el browser (`*.client.ts`, Storage, `supabase` directo) o una action sin
  `revalidatePath`; (b) el camino de **error o conflicto** que no revalidó (un rechazo que obliga a releer, el botón «Recargar» tras un
  PT409); (c) una action que revalida sólo en **algunas ramas** del éxito: se deja el refresh y se anota; (d) lo que no sigue a una
  action (realtime, efectos).
- Devolver `{ error }` o `{ duplicate }` sin revalidar no cuenta como éxito: el refresh de un `onSuccess` que sólo corre tras un `ok`
  igual se quita. Una rama `ok` temprana sin revalidar («ya estaba hecho», un lote vacío) sí cuenta como (c).
- Si una action cambia a revalidar (o deja de hacerlo), revisar los `router.refresh()` de sus consumidores en el mismo cambio.

## Acotar una query de seguimiento a los ids de una página ya paginada

Cuando una query trae una página de filas (`.range()`, o un `.eq()` ya acotado) y necesita datos de otra tabla para esas mismas
filas, la segunda query se acota **con los ids de la página**, nunca con un filtro sin cota:

```ts
const { data: rows } = await query.range(from, to) // página ya acotada
const ids = rows.map((r) => r.id)
await supabase.from('otra_tabla').select('*').in('fk_id', ids) // acotado a la página
```

Un `.in()`/`.or()` armado con todos los ids accesibles devuelve `414 URI Too Long` pasado cierto tamaño y, por debajo, las lecturas
que lo alimentan truncan en silencio.

**No aplica a datos agregados.** Una vista pre-agregada (una fila por categoría, no por entidad: `logistics_state_durations`) se
consulta entera: la agregación se empuja a SQL una vez, no se recalcula por página.

## La papelera y el cliente de servicio

`createAdminClient()` (`@/lib/supabase/admin`) **no lee las cuatro tablas raíz de la papelera** (`vehicles`, `catalog_vehicles`,
`office_vehicles`, `quotes`). Bypasea RLS, así que vería filas en la papelera que todo el resto del sistema esconde. Si hace falta
leerlas sin RLS, es una RPC `SECURITY DEFINER` explícita (como `trash_preview`/`trash_vehicles`), no un
`createAdminClient().from(...)` suelto.

## Conflictos de edición concurrente: `PT409`, nunca `40001`

Un `p_expected_*` que ya no coincide se levanta con `using errcode = 'PT409'`. PostgREST reintenta toda transacción que termina en
`40001`, y un valor esperado viejo no se resuelve reintentando: la petición colgaba 60 s con un 504. `PT409` sale como HTTP 409 en
milisegundos; la action lo reconoce con `conflictFlag` de `@/lib/db-conflict` (no leyendo la redacción del mensaje).
`test/sql-parity` falla si una función de `public` levanta `40001`.

## Tipos generados

Los 4 clientes de Supabase pasan `Database` como genérico: si un tipo generado contradice el código, el código probablemente está mal.
