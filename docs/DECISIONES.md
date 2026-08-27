# Decisiones de arquitectura y entorno

Registro de decisiones que no son obvias leyendo el código solo — el
"por qué", no el "qué" (eso ya está en el diff). Formato: una entrada por
decisión, fecha real del cambio, problema → qué se cambió → por qué esa
opción y no otra.

## 2026-08-26 — Separación de puertos de Supabase entre `ip` y `coramo`

**Commit**: `d1c19d0` — "fix: update Supabase URLs and ports in configuration
files".

**Problema**: este repo ("ip") comparte máquina de desarrollo con otro
proyecto Supabase local vecino ("coramo"), y se trabaja en los dos en
paralelo. `supabase/config.toml` no tenía `project_id` propio, así que la
CLI de Supabase nombraba los contenedores Docker con el ref del proyecto
**remoto** linkeado (`baursalbatwztsaevlef`, visible en el JWT de
`SUPABASE_SERVICE_ROLE_KEY` de `.env`) en vez de un nombre estable local, y
sin un rango de puertos propio ambos proyectos competían por los mismos
puertos default de la CLI (api `54321`, db `54322`, studio `54323`, inbucket
`54324`, analytics `54327`). Al levantar ambos a la vez, chocaban.

**Qué se cambió**:

- `supabase/config.toml`: `project_id = "ip"` + un puerto propio por
  servicio, todos con **offset +20** sobre el default de cada uno — `api`
  `54341`, `db` `54342` (`shadow_port` `54340`), `db.pooler` `54349`,
  `studio` `54343`, `local_smtp` `54344`/`54345`/`54346`, `analytics`
  `54347`, `edge_runtime.inspector_port` `8093`. El comentario en el propio
  archivo documenta el porqué del offset y el ref remoto que causaba el
  choque.
- `package.json` → `gen:types`: el `--db-url` hardcodeado pasó de
  `127.0.0.1:54322` a `127.0.0.1:54342` (el puerto nuevo de `db`).
- `.env`, `README.md` y `docs/rbac/02-verificacion-objetivo.md`:
  `NEXT_PUBLIC_SUPABASE_URL` actualizado de `http://127.0.0.1:54321` a
  `http://127.0.0.1:54341` (el puerto nuevo de `api`).

**Nota — `SUPABASE_PROJECT_ID` residual en `.env.example`**: ese archivo
(línea 11) sigue documentando `SUPABASE_PROJECT_ID` como "solo usado por
`npm run gen:types`". Es residual: el historial de `package.json` muestra
que `gen:types` usó `--project-id $SUPABASE_PROJECT_ID` en una versión
anterior, después pasó a `--local`, y hoy usa `--db-url` con el puerto fijo
de arriba — ya no lee esa variable de entorno para nada. No confundir con
`project_id` de `supabase/config.toml`, que sí es la pieza activa de esta
decisión (fija el nombre de los contenedores, no un ref remoto). Limpiar
`.env.example` queda pendiente y no es parte de esta decisión.

**Por qué aislar por puertos y no detener un proyecto para levantar el
otro**: ambos proyectos se usan a diario en paralelo en la misma máquina;
alternar "parar uno para levantar el otro" es fricción repetida cada vez que
se cambia de contexto, mientras que un offset de puertos fijo en
`config.toml` es una configuración de una sola vez que además queda
documentada y versionada junto al proyecto. Verificado en vivo el
2026-08-26 con `docker ps`: los contenedores `supabase_*_ip` y
`supabase_*_coramo` corren simultáneamente, cada set en su propio rango de
puertos, sin colisión.

## 2026-08-27 — Fórmula de cotización versionada, una por tipo de catálogo

**Commit**: sin commit de implementación todavía. Esta entrada registra el
diseño cerrado; el artefacto es
[`docs/formulas-versionadas.md`](formulas-versionadas.md), escrito antes de
tocar código, migraciones o `app_settings`.

**Problema**: la fórmula de cotización son hoy **33 columnas `quote_*`** de la
fila singleton `app_settings` (id=1), leídas por `defaultInputs` /
`defaultChinaInputs` / `defaultOfficeInputs` y escritas de a una clave por el
RPC `update_quote_constants` desde el ⚙ de cada celda del wizard. No hay
historial: poner `quote_ga_percent` en `0.5` es un `UPDATE` sobre esa fila, y
`audit_logs` guarda el valor **nuevo** pero no el anterior. No hay forma de
volver salvo que alguien lo recuerde. Tampoco hay separación por origen: los
tres catálogos (USA / China / Oficina) comparten un solo juego de constantes.

**Qué se decidió** (las siete decisiones están desarrolladas en el documento):

- **La fórmula es el juego de parámetros, no la estructura de cálculo.** Sin
  motor de expresiones: los tres motores no comparten estructura, corren en dos
  lados (browser para el preview, servidor para el recálculo autoritativo) y
  escriben columnas nombradas de `quotes` a las que un grafo de expresiones no
  tiene mapeo estable. Se reserva un `flags jsonb` vacío para la primera
  bandera real.
- **Una tabla `quote_formula_versions`** con `import_source`, `version`
  asignado al publicar, `status draft|published|archived`, `params jsonb`,
  `note` obligatoria al publicar y `source_version_id`. Índices únicos
  parciales: una publicada y un borrador por origen.
- **`quotes.formula_version_id`** nullable con FK **compuesta**
  `(formula_version_id, import_source)`, que impide apuntar a la fórmula de
  otro origen. Editar una cotización vieja recalcula **con su propia versión**.
  `constants_snapshot` **no se reemplaza**: el snapshot dice qué valores se
  usaron (incluidos los overrides por cotización del `XCell`), la versión dice
  de qué juego publicado salieron.
- **Volver atrás = publicar una copia** (append-only). Volver a la v3 crea la
  v7. La v3 nunca se reactiva.
- **Gate en las tres capas** —RLS sin ninguna política de escritura, RPC
  `SECURITY DEFINER`, `checkAdminOrOwner()` en la action— **sin clave nueva del
  RBAC**.
- **La migración solo lee `app_settings`**: siembra 3 filas v1 publicadas y no
  la modifica. `update_quote_constants` no se toca y sigue gobernando las 5
  claves que no se versionan (3 de tipo de cambio + 2 de presentación).

**Por qué esa opción y no otra** — los tres puntos donde la alternativa era
defendible y perdió:

1. **Append-only y no reactivar la versión vieja**: reactivar le da a una
   versión dos intervalos de vigencia disjuntos, así que «¿qué fórmula estaba
   viva el 12 de agosto?» deja de tener respuesta única y
   `quotes.formula_version_id` deja de decir _cuándo_. Es además la forma que
   este repo ya eligió para lo mismo en `quote_revisions` (append-only, con
   `INSERT` prohibido para todos salvo el trigger).
2. **Sin mirror hacia `app_settings`**: mantener las columnas versionadas
   sincronizadas desde la versión publicada evitaría migrar a los lectores,
   pero son dos representaciones escribibles del mismo número para siempre —
   el modo de falla que este repo ya documentó tres veces (`ROLE_GATE`, el
   veredicto contra el token hook en `docs/rbac/00-diseno-rbac.md` §5.3, y
   `CHINA_CONSTANT_KEYS`). El riesgo del no-mirror es acotado y verificable:
   cambiar la firma de las tres `default*Inputs` hace que el typecheck enumere
   los lectores restantes.
3. **Sin clave de permiso nueva**: el catálogo RBAC tiene 11 claves, todas
   `logistics.*` y `rbac.*`, y las Fases 4–7 están diferidas a propósito.
   `docs/rbac/00-diseno-rbac.md` §2.5 ya reserva `config.quote.write` para
   `update_quote_constants`; sembrar una clave ahora dejaría dos escrituras
   vecinas del mismo dato gobernadas por dos mecanismos distintos. Migran
   juntas cuando llegue la Fase 4.

**Hallazgo que condicionó el diseño**: **12 de las 28 constantes versionables
las leen los dos motores (USA y China) de la misma columna** de `app_settings`
(`quote_flete`, `quote_sure_percent`, `quote_gto_*`, `quote_utility`,
`quote_gasoline_dp_factor`, `quote_transfer_percent` y los cinco
`quote_policy_*`). Eso hace «una fórmula por tipo de catálogo» **incompatible**
con que `app_settings` siga siendo la proyección viva, y es lo que fuerza la
decisión 2 de arriba. Efecto colateral deseable: hoy el flete desde China está
forzado a ser igual al de Estados Unidos; con una versión por origen dejan de
estar acoplados, partiendo del mismo valor para que la migración no cambie
ningún cálculo.

**Los tres motores no comparten la forma de parametrizar**, y el documento no
fuerza una abstracción común: son **tres esquemas de versión con la misma
mecánica y distinto contenido** — 21 parámetros USA, 19 China (12 compartidos)
y **0 Oficina**, que no tiene ninguna constante versionable porque una venta en
plaza no importa nada (el mismo hecho que ya explica por qué
`build-quote-office.ts` no tiene snapshot).

**Nota de conteo**: son **33** claves, no 31. Las 33 están en
`QUOTE_SETTING_TYPES` y en el `coalesce` del RPC, verificadas una por una. El
«31» de `src/features/configuracion/README.md` § «Escritura de `app_settings`»
quedó desactualizado y conviene corregirlo cuando se toque ese archivo.

## 2026-08-27 — Dos trampas de la migración de fórmulas versionadas

**Migración**: `supabase/migrations/20260827000000_quote_formula_versions.sql`.

Las dos están explicadas en la cabecera de esa migración, pero un `COMMENT` en
SQL no es donde alguien va a buscarlas: la primera se descubre cuando las
versiones desaparecen después de un `db reset` y la segunda cuando dejan de
aparecer del todo. Quedan acá.

### 1. `created_by` / `published_by` no llevan FK a `profiles`, a propósito

El boceto de `docs/formulas-versionadas.md` §3.1 sí las tiene
(`references public.profiles(id)`), pero es un boceto declarado "no ejecutable".

**Problema**: `supabase/seed/01_base.sql` hace
`TRUNCATE ... public.profiles ... CASCADE`, y `TRUNCATE CASCADE` arrastra a
**cualquier** tabla con una FK hacia la truncada **sin mirar el `ON DELETE`** —
no hay `ON DELETE SET NULL` que lo evite, porque no es un `DELETE`. Con la FK
puesta, cada `supabase db reset` local borraría las tres versiones v1 que la
propia migración acababa de sembrar, y el cotizador arrancaría sin fórmula
publicada.

**Qué se hizo**: `created_by` y `published_by` son `uuid` sueltos (guardan
`auth.uid()`), sin FK. Es la misma razón, palabra por palabra, por la que
`20260824040743_rbac_catalog_seed.sql` dejó `permissions`, `roles` y
`role_permissions` sin FK hacia `profiles`.

**Por qué esa opción y no otra**: la alternativa era sumar
`quote_formula_versions` a la lista de tablas que trunca el seed y volver a
sembrarla ahí. Eso ataría el modelo de datos al orden interno de un archivo de
seed —cada tabla nueva con FK a `profiles` habría que acordarse de agregarla— y
además convertiría un catálogo de configuración en dato de seed, que es
justamente lo que el catálogo RBAC ya decidió no ser. Se pierde la integridad
referencial del autor: un `profile` borrado deja un `uuid` que no resuelve a
nadie. Es aceptable —es un dato de auditoría, no una relación del dominio— y es
exactamente el mismo trade-off ya aceptado para el RBAC.

### 2. La semilla de las v1 vive DUPLICADA, y las dos copias se mueven juntas

El mismo `INSERT ... SELECT ... FROM public.app_settings` está en la migración
(paso 7) **y** en `supabase/seed/01_base.sql` (paso 1b).

**Por qué**: `supabase db reset` corre las **migraciones antes que el seed**. En
ese momento `app_settings` todavía no tiene la fila `id = 1` —la inserta el
propio seed, y `remote_schema.sql` es un dump schema-only con cero `INSERT`—,
así que el `FROM s` de la migración queda vacío y no siembra nada. Eso es
intencional y seguro (`WHERE NOT EXISTS` + `FROM` la fila real), no un bug: en
local, quien realmente puebla las tres versiones es el seed. En producción es al
revés, porque nunca corre un seed: ahí la migración encuentra la fila real, con
los valores reales, y siembra sobre ellos.

**La consecuencia operativa**: **tocar una copia y no la otra rompe uno de los
dos entornos, y el que se rompe no es el que estás mirando.** Cambiar sólo la
migración deja el local sin versiones tras el próximo `db reset`; cambiar sólo
el seed deja producción sin ellas en el próximo deploy. Es el mismo criterio
—y el mismo riesgo— que `02_catalogos.sql` ya tiene con
`quote_depreciation_factors`.

**Por qué se aceptó la duplicación**: la alternativa era una función SQL
`seed_quote_formula_versions()` creada por la migración y llamada por los dos
lados. Son ~40 líneas de `jsonb_build_object` que existen una sola vez en la
vida del proyecto —la v1 se siembra y nunca más— a cambio de dejar en el schema
una función de seed permanente que nadie vuelve a llamar. Se eligió la
duplicación explícita, con el comentario de "espejo" en los dos archivos.

**Cómo se nota si se desincronizan**: `getPublishedFormulaVersions()` devuelve
`null` cuando falta una de las tres versiones o le falta una clave, y las
páginas del cotizador muestran la tarjeta "No se encontró la configuración de
costos" en vez de calcular. Falla visible, no un total silenciosamente
distinto.

### 3. Los `computed_*` del seed están escritos a mano

`supabase/seed/06_comercial.sql` planta ~53 cotizaciones de ejemplo con valores
en las columnas `computed_cif`, `computed_total_usd`, `computed_total_bob`, etc.
Esos valores son **aproximaciones manuales** (`computed_cif = auction + 285 + 950`),
**no salida del motor**. Les falta factor DP, seguro, gastos generales,
utilidades y las docenas de pequeñas lógicas que el motor suma. El `china_snapshot`
del seed ni siquiera tiene `purchase_china`, así que las cotizaciones China del
seed recalculan en 0 si alguien las metiera por el motor.

**Por qué existe esa diferencia**: cuando vino alguien a verificar que los
totales del motor no se hubieran movido tras cambios, comparó las cotizaciones
guardadas contra las columnas persistidas y encontró 136 diferencias. Son todas
preexistentes — el código no cambió. Las columnas `computed_*` **no son para
reproducibilidad**, son para mostrar el total que el usuario vio al crear la
cotización, congelado en el snapshot. El motor solo se usa en escritura,
server-side.

**Qué relevancia tiene acá**: `scripts/verify-formula-parity.ts` (chequeo B)
verifica que los `params` de las versiones publicadas no se desviaron de las
columnas de `app_settings` de las que salieron, y que la separación USA/China
es real y no nominal. Para eso no compara contra `computed_*` persistidas
(que son irrelevantes), sino que recalcula por su cuenta desde cero. El día
que se borren las columnas inertes de `app_settings` (§5.5 de
`docs/formulas-versionadas.md`), B pierde su referencia y el script entero
se borra.
