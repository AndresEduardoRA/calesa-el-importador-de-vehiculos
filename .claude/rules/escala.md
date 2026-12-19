---
paths:
  - 'src/features/**/queries/**'
  - 'src/features/**/actions/**'
  - 'src/features/**/actions.ts'
  - 'src/features/**/hooks/**'
  - 'src/app/**/page.tsx'
  - 'src/lib/supabase/**'
  - 'supabase/migrations/**'
  - 'scripts/medicion-*.sql'
---

# Escala: toda búsqueda tiene un índice y ninguna respuesta se trunca en silencio

Vale para cualquier `query`, `action`, RPC o migración que busque o liste filas de una tabla que
puede crecer (vehículos, leads, cotizaciones, gastos, auditoría…). Lo que anda con 70 filas de
demo tiene que seguir andando con 50.000.

## 1. Ninguna búsqueda sin un índice que la sostenga

- Se busca por **igualdad o prefijo sobre una columna indexada**. Nada de `ILIKE '%x%'` (ni
  `.ilike()`, ni `.or()` con comodines) sobre una columna sin índice trigram: es un Seq Scan por
  cada tecla.
- Lo que hay que comparar **normalizado** (una URL, un teléfono, un VIN) se normaliza **al
  escribir**: columna derivada, trigger que la mantiene, índice, y se busca por igualdad. No se trae
  una lista y se compara en TypeScript. Ejemplo: `vehicles.source_key` (`docs/DECISIONES.md`,
  2026-10-30).
- Si la consulta lleva `deleted_at IS NULL` (la papelera), el índice es **parcial** con ese
  predicado y la consulta lo implica; se comprueba con `EXPLAIN`, no se supone.
- Una columna recién llenada no tiene estadísticas: después de un relleno, `ANALYZE tabla (col)`
  en la misma migración. Y un índice creado en la transacción que ya modificó filas no lo usa esa
  misma transacción (`indcheckxmin`): medir **después** del `COMMIT`, no dentro de la migración.

## 2. Ninguna respuesta truncada en silencio

- PostgREST corta en **1000 filas** (`PGRST_DB_MAX_ROWS`) sin avisar, y la URL falla con **414**
  por encima de ~8 KiB (≈ 208 uuids en un `.in()`/`.or()`).
- Una lectura que **puede** devolver más que eso hace una de tres cosas: pagina con `.range()`
  hasta agotar; pide `count: 'exact'` y **dice** que hay más; o se empuja a SQL (RPC, vista
  agregada). Nunca «trae lo que entre».
- Son truncar en silencio: un `.limit(n)` cuyo exceso no se informa; un `.maybeSingle()` sobre una
  columna que no es única (con 2 filas falla, y si el llamador ignora `error`, el aviso se apaga
  justo cuando hacía falta); ignorar el `error` de una lectura y tomarlo por «no hay».
- Cuando hay **varios candidatos**: la función devuelve cuántos son (`extraMatches`), elige con
  una regla **determinista y estable** (la más antigua; nunca `updated_at`, que cambia al editar) y
  la interfaz lo dice. La regla de elección es una función pura con test.
- Un `.in()` de seguimiento se acota con los ids de la página ya paginada (CLAUDE.md, «Acotar una
  query de seguimiento…»).
- Excepción: una tabla acotada **por diseño** (un catálogo de decenas de filas). La cota se escribe
  en el código, junto a la query.

## 3. Cómo se prueba

1. Un script `scripts/medicion-*.sql` que siembra volumen con `generate_series` **dentro de
   `BEGIN … ROLLBACK`**: ≥ 50.000 filas (o 10× lo esperado en producción), con las formas reales
   de los datos (no 50.000 filas iguales). `ANALYZE`. Se mide como el rol que la usa
   (`set local role authenticated` + claims), no como `postgres`.
2. `EXPLAIN (ANALYZE, BUFFERS)` de la consulta tal como la manda PostgREST (con su `LIMIT`, su
   `ORDER BY` y el conteo exacto si lo pide). Criterio de aprobado: **Index Scan / Index Only /
   Bitmap sobre el índice esperado**, sin Seq Scan, **`Rows Removed by Filter` ausente o 0**, filas
   leídas ≈ filas devueltas, buffers de una decena de páginas.
3. Se reporta **antes y después**: filas leídas, buffers, bytes que viajan (`octet_length(to_jsonb)`)
   y, si había un tope, cuántos de una muestra de filas **que existen** encuentra la búsqueda. El
   «antes» se mide **antes** de tocar el código.
4. Para truncamiento: sembrar más que `max_rows` y comprobar que el elemento 1001 se encuentra.
5. El relleno de una migración se ensaya con ese mismo volumen: tiempo, que no escriba en
   `audit_logs`, y que una segunda pasada no cambie nada.

Precedentes en el repo: el `414` de logística (`src/features/logistica/README.md`,
`scripts/verify-chain-scale.ts`), los 628 leads (`docs/DECISIONES.md`, 2026-10-12,
`e2e/leads-ambito-volumen.spec.ts`), `scripts/medicion-a3-vehicle-transport.sql` y
`scripts/medicion-lookup-origen.sql`.
