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

## 2026-08-28 — Buscador global: cinco consultas invoker, nunca un índice único

**Commit**: sin commit de implementación todavía. Esta entrada registra el
diseño cerrado; el artefacto es
[`docs/buscador-global.md`](buscador-global.md), escrito antes de tocar
código, migraciones o índices.

**Problema**: hace falta un buscador en el header que busque en toda la app,
con resultados acotados a lo que cada usuario puede ver. La dificultad no es
buscar: es que **la visibilidad en este repo no es uniforme**, y un buscador
es una sola pregunta hecha contra ocho reglas distintas a la vez. El
inventario (§1 del documento) encontró cuatro formas de visibilidad que
conviven: catorce tablas con `SELECT ... USING (true)` (incluidas `quotes`,
`vehicles`, `office_vehicles` y `catalog_vehicles`); diecisiete acotadas por
RLS por fila; ocho privadas por usuario; y **dos campos protegidos únicamente
por la lista de columnas del `SELECT` en `queries/`**, sin ningún piso en la
base. Encima, el acotamiento de leads tiene un bypass de `admin`/`owner` que
la perspectiva simulada **no puede tocar**, porque la cookie de perspectiva no
llega a la BD.

**Qué se decidió** (las seis decisiones están desarrolladas en el documento):

- **Cinco consultas paralelas, una por entidad, todas `SECURITY INVOKER`**, en
  un `Promise.all` desde una server action. Sin índice único, sin vista
  materializada, sin RPC con `UNION`, **sin ninguna función `SECURITY DEFINER`
  nueva**.
- **v1 = leads, vehículos, cotizaciones, catálogo China, catálogo Oficina.**
  Fuera: seguimientos (bloqueados por una fuga preexistente), logística (única
  familia con dos ejes de visibilidad), perfiles, configuración y
  `audit_logs`.
- **Tres capas con roles no intercambiables**: RLS es el piso siempre; la capa
  de consulta agrega sólo lo que la RLS estructuralmente no puede saber (la
  perspectiva simulada y las columnas publicables de Oficina); la presentación
  **no filtra nada** — lo que no se debe ver no llega al cliente.
- **Bajo perspectiva simulada, el buscador muestra lo que vería el asesor**,
  con una línea de aviso **incondicional** mientras dure la simulación.
- **Agrupado por tipo, sin ranking global entre tipos**, máximo 5 por sección,
  sin contadores. Única excepción: un identificador exacto que resuelva a un
  solo resultado salta arriba.
- **El teléfono no es buscable, para nadie** — ni admin, ni owner.

**Por qué esa opción y no otra** — los tres puntos donde la alternativa era
defendible y perdió:

1. **Ni índice único ni vista materializada.** Las dos materializan en una
   tabla filas de entidades cuyas reglas de visibilidad son incompatibles, y
   obligan a reimplementar cada predicado de RLS _adentro_ del índice: una
   **segunda representación escribible de la autorización**, el modo de falla
   que este repo ya rechazó tres veces (`ROLE_GATE`, el veredicto contra el
   token hook en `docs/rbac/00-diseno-rbac.md` §5.3, y `CHINA_CONSTANT_KEYS`).
   Con un agravante: cuando se desincronizan las constantes de una fórmula, el
   cotizador muestra una tarjeta de error; cuando se desincroniza un índice de
   permisos, **el buscador devuelve de más y funciona perfecto**. La vista
   materializada suma lo suyo: se refresca, y `lead_advisors` cambia con cinco
   RPC distintas — entre dos refrescos muestra un lead que el usuario perdió
   hace diez minutos.
2. **Nada de `SECURITY DEFINER` con `UNION`.** Sería la superficie de fuga más
   grande de la app: una función que lee ocho tablas con privilegios de
   `postgres` y devuelve un conjunto que el llamante no nombró. La regla que
   sale de acá, y que el repo ya sigue sin haberla escrito: **`DEFINER` está
   bien para decidir un permiso** (`can_access_lead`, `has_permission`) **o
   para operar sobre una fila que el llamante nombró por id**
   (`get_lead_phone`, `get_vehicle_margin`), **nunca para devolver un conjunto
   que el llamante no nombró**. `get_vehicle_margin()` es el contraejemplo que
   la confirma: es `DEFINER`, pero recibe un id concreto, chequea
   `has_permission('logistics.margin.read')` adentro y devuelve un solo
   objeto. Los dos buscadores que ya existen —`search_leads` y
   `search_quote_vehicles`— son **invoker**, y el buscador global es su
   composición, no una pieza nueva.
3. **El teléfono fuera del `WHERE`.** `get_lead_phone()` devuelve enmascarado
   a todo el que no esté en `lead_advisors`, **incluidos admin y owner**. Si
   el teléfono participara del `WHERE`, escribir el número entero y ver
   aparecer una ficha lo confirma: fuga de un dato personal completo, con
   verificación binaria y sin rastro distinguible de una búsqueda normal. De
   ahí sale la regla dura del documento: **un campo es buscable sólo si el
   que busca puede VER ese campo en el resultado**; un campo que filtra pero
   no se muestra convierte el buscador en un oráculo.

**Hallazgo que condicionó el diseño**: **los tres tipos de columna
denormalizada de `leads_safe` se comportan distinto frente a la visibilidad,
y uno ya filtra.** `is_favorite_by_me` / `is_struck_by_me` son subconsultas
correlacionadas contra `auth.uid()`: se recalculan por lector, no se pueden
desincronizar y son inmunes a la perspectiva simulada. `origin_label` sale de
un `LEFT JOIN` a una tabla `USING (true)`: no hay nada que arrastrar. Pero
**`last_follow_up_summary` es una copia escrita por un trigger `SECURITY
DEFINER` que no mira `follow_ups.visibility`** —cuyo default es `private`—, y
`leads_safe` la expone a cualquier co-asesor del lead. La regla general que
sale: **una columna correlacionada contra `auth.uid()` conserva la regla de su
origen; una columna copiada por un trigger `DEFINER` la pierde.** No depende
de qué tabla la origina, sino de si el dato se recalcula por lector o se
escribió una vez para todos.

**Siete fugas preexistentes encontradas en el inventario**, ninguna
introducida por este diseño y todas condicionándolo — el detalle está en §11
del documento. Las tres que importan: **`check_lead_phone()`** es un oráculo
teléfono → identidad ya explotable (`SECURITY DEFINER`, `GRANT` a
`authenticated`, sin control de alcance: devuelve nombre del lead y de su
asesor para cualquier teléfono, y `is_mine: false` te avisa que no tenés
acceso mientras te lo da igual); **`acquire_inactive_lead()`** deja
auto-asignarse cualquier lead sin seguimiento en 3 meses invocándola directo
por PostgREST, y los ids son enumerables porque `"quotes: leer"` es
`USING (true)` y `quotes.lead_id` es un catálogo de ids; y **F2**, el
`last_follow_up_summary` de arriba. Las tres llevan a un teléfono completo de
un lead ajeno, hoy, sin buscador. **El orden de trabajo pone las tres antes
que el buscador**: F1 y F3 valen más que la feature entera, y F2 bloquea parte
de su alcance.

**El término de búsqueda no viaja en la URL** — excepción explícita y
consciente a la regla del repo de que el estado de filtros vive en la URL con
nuqs. Esa regla existe para que un enlace reproduzca una pantalla; acá el
"enlace" sería un nombre completo o un teléfono en el historial del navegador,
en el `Referer` y en el access log. El panel es un overlay sin ruta propia y
el término viaja en el cuerpo de un POST. Tampoco se loguea nunca: el contador
anti-barrido registra _que hubo_ un barrido, jamás qué se buscó.

**Piso de tres caracteres, y no es preferencia de UX**: los índices son GIN
`gin_trgm_ops` con patrón `LIKE '%q%'`, y un trigrama necesita 3 caracteres —
con 1 o 2 el índice no se usa y cae a seq scan sobre `leads` y `vehicles`
enteras por cada pulsación. La misma decisión cubre la enumeración (barrer
"a", "b", "c" devuelve casi todo). Y por el mismo motivo **no hay ningún
`count: 'exact'`** en el buscador: un contador exacto es simultáneamente el
problema de costo y el canal de fuga por existencia — una sola decisión
resuelve los dos.

## 2026-08-28 — Cierre de F1, F2, F3 y F5: la regla de `SECURITY DEFINER`

**Migraciones**: `20260828030000_lead_duplicate_scope.sql`,
`20260828040000_acquire_inactive_lead_guardrails.sql`,
`20260828050000_follow_up_preview_por_lector.sql`,
`20260828060000_search_escape_wildcards.sql`.

**Problema**: las cuatro fugas que el inventario del buscador global
(`docs/buscador-global.md` §11) marcó como bloqueantes. Dos llevaban al
teléfono completo de un lead ajeno y una publicaba el texto de seguimientos
privados, todas invocables por PostgREST sin pasar por ninguna pantalla.

**La regla que gobierna los tres arreglos de `DEFINER`**, escrita en el
`COMMENT ON FUNCTION` de cada función tocada:

> `SECURITY DEFINER` sirve para **decidir un permiso**, o para **operar sobre
> una fila que el llamante nombró por id**. Nunca para **devolver un conjunto
> que el llamante no nombró**.

De ella sale el corolario que faltaba y que F2 hizo evidente: **un trigger
`DEFINER` no devuelve nada al llamante, pero puede escribir en un lugar más
visible que el origen — que es la misma fuga por la otra punta.** Un trigger
`DEFINER` no denormaliza un campo cuya visibilidad depende de una policy.

**F1 — el payload se acota, la función no se borra.** `check_lead_phone()`
existe para evitar leads duplicados, que es un problema real. Se le aplica una
sola regla: **no devolver nada que el llamante no pudiera leer por su cuenta
de `leads_safe`**, con `can_access_lead()` como corte (que ya trae el bypass
de admin/owner, así que para ellos no cambia nada). Para un lead fuera de
alcance quedan el hecho de que el teléfono está tomado y el **nombre del
asesor a cargo** — no el id, no el nombre del lead, no el tipo.

El nombre del asesor se queda a propósito: `profiles` es `SELECT USING (true)`,
así que no es dato nuevo; lo que revela es la **asociación** teléfono → asesor,
y se acepta a cambio de que el asesor sepa a quién pedirle el lead en vez de
escribirle a un admin por cada duplicado. Residuo aceptado y documentado en el
`COMMENT`: la función sigue confirmando que un teléfono está registrado, que es
exactamente el trabajo que la justifica.

**Y `create_lead()` era la misma puerta.** Acotar sólo `check_lead_phone()`
habría sido teatro: intentar crear un lead con un teléfono ajeno devolvía, vía
`notify_duplicate_lead_attempt()`, el nombre del lead más el teléfono y el
email de su asesor. El mismo corte se aplica ahí (anclado en `p_caller`, no en
`auth.uid()`, por el contrato de esa función). La notificación al creador
original no cambia: va al dueño, que ya ve todo eso.

**F2 — se elimina la copia, no se la gatea.** El documento ofrecía dos
opciones y ninguna sirve:

- **(b) literal** —columnas nuevas en `leads` + expresión por lector en
  `leads_safe`— **no cierra la fuga**: `GRANT ALL ON TABLE public.leads TO
authenticated` deja leer el texto crudo con
  `GET /rest/v1/leads?select=last_follow_up_summary` a cualquier co-asesor que
  pase `"leads: leer"`. Y no se puede tapar con un `REVOKE` por columna, porque
  `leads_safe` es `security_invoker`: la vista lee con los privilegios del
  llamante y el `REVOKE` la rompería a ella también. Gatear en la vista sólo
  esconde el dato de los consumidores de la vista.
- **(a)** —que el trigger copie sólo lo público— sí cierra la fuga, pero
  `follow_ups.visibility` tiene default **`private`**: la card quedaría en
  blanco casi siempre, incluso para el autor de su propia nota. Vacía la
  funcionalidad que la columna existe para dar.

Lo que se hizo: **no hay copia**. Las dos columnas se DROPean de `leads` —eso
es también la limpieza de lo que los triggers ya habían escrito— y `leads_safe`
las expone como **subconsulta correlacionada** al seguimiento vigente más
reciente. Como la vista es `security_invoker`, la policy `"follow_ups: leer"`
se evalúa **por lector**: el autor ve la suya aunque sea privada, un co-asesor
ve la última pública, admin/owner ven todas. Una sola definición de quién ve un
seguimiento, la de su propia tabla.

Efecto colateral buscado: **el bug de `resync_last_follow_up()` desaparece en
vez de arreglarse.** Borrar el más reciente ya no necesita recalcular nada —
la próxima lectura devuelve el siguiente visible. El trigger y su función se
eliminan enteros.

Costo medido con `EXPLAIN ANALYZE` sobre la forma real de `getLeadsList`
(`select *` + `count: 'exact'` + `range`): los dos subplans corren con
`loops = 20`, o sea **sólo para las filas que se devuelven**, usando el índice
nuevo `idx_fu_lead_recent`; y la consulta de sólo `count` los poda por
completo (`Aggregate → Seq Scan on leads`, sin subplans).

**F3 — se mantiene la capacidad, se cierran el sigilo y la escala.**
`acquire_inactive_lead()` sigue recibiendo un `p_lead_id` arbitrario porque
cae del lado bueno de la regla: opera sobre una fila que el llamante nombró.
Lo que se agregó: aviso a todos los que lo tenían (creador ∪ asesores
vigentes) por `notifications`, rastro con `new_data` en el `audit_logs` que ya
escribía, y un techo de **5 adquisiciones por asesor en 24 h** contado sobre
`lead_advisors` — un barrido de 60 leads pasa de un minuto a 12 días y deja 60
notificaciones. La regla de los 3 meses pasa a verificarse contra `follow_ups`
(la fuente) en vez de contra la columna denormalizada, y **sin seguimientos la
referencia es `leads.created_at`**: antes, `last_follow_up_at IS NULL` hacía
adquirible un lead creado cinco minutos atrás.

**F5 — comodines.** `%`, `_` y `\` escapados en `search_leads` y
`search_quote_vehicles`. No era inyección de SQL (el término va como parámetro
ligado) sino **de patrón**: un término de `%` devolvía el ámbito entero y
eludía cualquier piso de caracteres. En el camino PostgREST del combobox
(`searchLeads`, un `.ilike`) son **cuatro** caracteres y no tres: PostgREST
traduce `*` a `%` como alias propio, verificado contra el stack local.

**Verificación**: todo atacado por PostgREST con JWT de asesor real contra la
base local, no por la UI. Y prueba de que no se aflojó ninguna RLS: el volcado
de `scripts/rbac-smoke.sh` con y sin estas cuatro migraciones sobre una base
recién resembrada es **byte a byte idéntico**, políticas incluidas.

## 2026-08-28 — Regla: no denormalizar valores con reglas de visibilidad en una tabla con `GRANT` abierto a `authenticated`

**Problema**: no es una nota de la migración de F2 (`20260828050000`), es la
causa raíz de esa fuga y va a volver la próxima vez que alguien quiera
ahorrarse una consulta. `leads` tiene `GRANT ALL ... TO authenticated`, como
toda tabla base de este repo con RLS: es lo que hace que `leads_safe` pueda
ser `security_invoker` y evaluar las policies del lector en vez de las del
dueño de la vista. Cuando `last_follow_up_summary`/`last_follow_up_type` eran
columnas reales de `leads` (escritas por un trigger `SECURITY DEFINER`,
`resync_last_follow_up()`), esa copia **heredaba el `GRANT` de `leads`, no la
policy de `follow_ups`**: `leads_safe` filtraba bien, pero
`GET /rest/v1/leads?select=last_follow_up_summary` directo sobre la tabla
base se lo entregaba en crudo a cualquier co-asesor con acceso al lead, sin
pasar por la vista ni por `"follow_ups: leer"`.

**Qué se decide, como criterio del repo y no como excepción puntual**: no se
denormaliza dentro de `leads` —ni de ninguna otra tabla con `GRANT` abierto a
`authenticated`, que es la norma acá, no la excepción— ningún valor que
tenga reglas de visibilidad propias (`visibility`, un `deleted_at` con su
propia policy, cualquier columna cuya policy de origen sea más estricta que
la de la tabla destino). Una vista de solo lectura como `leads_safe` no
protege lo que la tabla base ya entrega crudo: gatear en la vista sólo
esconde el dato de los consumidores de la vista, no de quien pega
directo a la tabla con PostgREST.

**Por qué esa opción y no otra**:

1. **Revocar el `GRANT` por columna no sirve** — ya se probó al diseñar el
   arreglo de F2 (ver la entrada de arriba): rompería a `leads_safe` también,
   porque al ser `security_invoker` lee con los privilegios de quien llama,
   no con los de quien define la vista.
2. **Auditar denormalizaciones existentes caso por caso no alcanza** — es
   exactamente lo que dejó pasar F2 durante `20260827050000`: el trigger que
   escribía la copia pasó revisión porque la vista que la exponía sí
   filtraba bien; nadie miró el `GRANT` de la tabla base por separado.
3. La alternativa que sí funciona, y la que usa `leads_safe` hoy para estas
   dos columnas, es la **subconsulta correlacionada**: la vista no copia el
   valor, lo vuelve a pedir a su tabla de origen en el momento de leer, así
   que la policy de esa tabla se evalúa una sola vez, por lector, sin una
   segunda definición de quién puede ver qué.

## 2026-08-28 — Buscador global implementado: cuatro entidades, y tres desvíos del diseño

**Migración**: `20260828080000_search_global.sql`. **Feature**:
`src/features/buscador/` (sólo capa de datos; el header no se tocó).

**Problema**: el diseño cerrado en
[`docs/buscador-global.md`](buscador-global.md) —entrada del 2026-08-28 más
arriba— llegó a implementación con F1, F2, F3 y F5 ya cerradas. Al construirlo,
cuatro de sus decisiones no sobrevivieron al contacto con la base. Las cuatro
están marcadas «⚠ AL IMPLEMENTAR» en el documento; acá va el porqué.

### 1. Cotizaciones quedan fuera de la v1

El §10.2 las metía pesando «`quotes` es `USING (true)`, así que el buscador no
filtra nada» (cierto) contra «normaliza mostrar cotizaciones ajenas de un
vistazo» (también cierto). **Lo que faltaba en esa balanza**: el buscador no
puede heredar el recorte de `/cotizaciones` porque **ese recorte no existe en la
base** — vive sólo en la consulta de esa pantalla (`getQuotesList`, con su cap
de 500 y su filtro en memoria; es la fragilidad que F4 ya documenta). Un
buscador que las incluyera serviría por otra puerta exactamente lo que esa
pantalla recorta, y `"quotes: leer"` es además la policy que hace enumerables
los ids de leads en F3.

Entran cuando la regla esté en la base, no antes. Es el paso 7 nuevo del §12.

### 2. El ámbito de leads es un booleano, no un `uuid` — el §9.2 abría una sonda

El §9.2 proponía `search_leads_scoped(p_q, p_advisor_id uuid, p_limit)` y lo
defendía con «sólo puede restringir». Restringir sí, pero **un uuid ajeno
convierte el RPC en una sonda**: `p_advisor_id = <otro asesor>`, AND-eado con la
RLS del llamante, devuelve la **intersección** — «cuáles de mis leads los tiene
también B». Hoy eso no se puede averiguar: `"lead_advisors: leer"` sólo deja ver
la fila propia salvo que uno sea dueño del lead.

Y el uuid nunca hacía falta. `getLeadsListScope()` deriva
`advisorScopeId = isAdmin ? null : profile.id`: **siempre el id del propio
llamante**, nunca el de un tercero. Un `p_own_only boolean` expresa eso y nada
más, con `default true` para que olvidarlo recorte de más y nunca de menos (un
admin vería sólo lo suyo: bug visible, no fuga).

El predicado **no usa `can_access_lead()`**, que trae adentro el bypass de
admin/owner — justo lo que la perspectiva simulada quiere recortar. Es el mismo
`EXISTS` crudo sobre `lead_advisors` que ya reproduce `getOwnedLeadIds()`.
Ventaja colateral: al ser predicado de la consulta, evita el `.in('id', …)` sin
cota que ese helper marca con un aviso de escala, y aplica el ámbito **antes del
`limit`**, que es la fuga por existencia del §8.1.

### 3. El gate de columnas se mueve de `queries/` a la base

El §4.3 decía que la única defensa de `min_price_usd` / `note` sería la capa de
consulta, y proponía reusar `PUBLIC_COLUMNS` de TypeScript. **No es reusable
desde SQL**, y sobre todo no hace falta: los cuatro RPC declaran un `RETURNS
TABLE` con las columnas enumeradas, así que la lista vive en el schema.

La diferencia es verificable desde afuera: `POST
/rpc/search_office_vehicles?select=id,min_price_usd` responde
`column pgrst_call.min_price_usd does not exist`. Una lista de columnas en
`queries/` no puede dar esa respuesta. Efecto colateral medido: el plan de
`search_leads_scoped` tiene **1 subplan contra los 5 de `search_leads`** — se
van los de `lead_favorites`, `lead_strikethroughs` y las **dos** subconsultas a
`follow_ups`; el único que queda es el `EXISTS` sobre `lead_advisors` del propio
ámbito. `get_lead_phone()` no aparece en ninguno de los dos planes porque es una
llamada del target list, no un nodo: lo que garantiza que no se evalúe es que
`primary_phone` no está en la lista de columnas.

### 4. Un índice, no cinco — y el §9.1 pedía dos que no sirven y uno que no compila

`docs/buscador-global.md` §9.1 pedía cinco índices. Se midieron todos con
`EXPLAIN (ANALYZE, BUFFERS)` sobre tablas infladas dentro de una transacción
revertida, antes de escribir ninguno.

- **`idx_vehicles_vin_trgm` — creado, y no es opcional.** Sobre 100.000
  vehículos: un término que pega en `name || ' ' || lot` tarda **361 ms sin él y
  45 ms con él**. El número sorprendente es ése, no el del VIN (371 → 2,9 ms):
  sin este índice, agregar `or … vin …` al `WHERE` no deja el VIN sin indexar,
  deja **sin usar también a `idx_vehicles_search_trgm`** —Postgres no resuelve
  por índice un `OR` cuya otra rama no tiene ninguno— y manda todo a `Parallel
Seq Scan`. O sea: hacer el VIN buscable sin el índice habría hecho 8× más
  lenta la búsqueda por nombre, que hoy anda bien.
- **Los dos de catálogo — no creados, y además estaban mal especificados.** El
  índice del §9.1 (sobre `description || ' ' || model`) **no sirve para el
  `WHERE` del §7.3** (columnas ORadas): 172 ms _con_ índice contra 175 ms sin él,
  a 50.000 filas. Sólo sirve si el `WHERE` usa la misma expresión concatenada,
  donde baja a 0,083 ms. Las funciones se escribieron con la expresión
  concatenada —que además es 3× más rápida aun sin índice, porque llama a
  `f_unaccent` una vez y no cuatro—, pero **el índice no se creó**: las dos
  tablas son catálogos curados a mano, con 12 y 20 filas (0,27 y 0,40 ms), y el
  cruce está en las ~5.000. Crearlos el día que hagan falta es una migración de
  una línea y ningún cambio de consulta.
- **Los dos de `quotes` — no creados** (entidad fuera). Y
  `idx_quotes_title_trgm`, tal como el §9.1 lo escribe, **habría hecho fallar la
  migración**: lleva `WHERE deleted_at IS NULL` y `quotes` no tiene esa columna.

**Lección que vale más allá de estos índices**: un índice de expresión sólo
sirve si el `WHERE` repite la expresión **carácter por carácter**. Cambiar
`name || ' ' || lot` por `coalesce(name,'') || ' ' || coalesce(lot,'')` deja el
índice inservible y nada falla — la consulta sigue devolviendo lo correcto, más
lento. Por eso `search_vehicles_global` reusa la expresión de
`idx_vehicles_search_trgm` verbatim, con el comentario al lado.

**El escapado de comodines se factoriza, no se repite.** El §9.2 cerraba con
«los cinco escapan `%`, `_` y `\` del término»: seis copias del mismo triple
`replace` anidado, contando las dos que F5 dejó inline. Se extrajo a
`search_pattern()`, que `search_leads` y `search_quote_vehicles` también pasan a
usar. La copia que se olvide de actualizarse no falla ruidosamente: devuelve de
más. Son **tres** caracteres ahí y **cuatro** en `escapeLikePattern` de
`features/leads/actions.ts`, y no es inconsistencia — el cuarto es el asterisco,
que PostgREST traduce a `%` en **su** sintaxis de filtros, así que aplica sólo a
un `.ilike()`/`.or()`. El buscador no tiene ninguno.

**Verificación**: atacado por PostgREST con JWT reales de GoTrue (asesor y
admin), no por la UI ni por impersonación de GUC. Un asesor no obtiene el lead
ajeno con `p_own_only` en `true`, en `false` ni omitido; `%`, `%a%`, `_a_`,
`*a*` y `a%b_c` devuelven 0 en las cuatro consultas; un término de 2 caracteres
devuelve 0 (el piso vive también en SQL, no sólo en TypeScript). **Los dos casos
que no se pueden poder distinguir se midieron**: «0 filas porque el lead existe
pero es ajeno» = 5,86 ms contra «0 filas porque no existe» = 5,68 ms sobre 40
corridas — dentro del ruido, y por construcción, porque el ámbito es un `AND` de
la misma consulta y no una rama aparte.

Un hallazgo del propio ataque: los cuatro RPC nacían con `EXECUTE` para `anon`,
por privilegios por defecto, igual que `search_leads` y `search_quote_vehicles`.
No filtraba nada —las policies de lectura son `TO authenticated`, así que anon
recibía `[]` o `permission denied`— pero esa garantía se apoya en una policy que
**en este repo ya fue `TO public` una vez**: el `COMMENT` de `"vehicles: leer
todos autenticado"` documenta que antes dejaba a anon leer lote, VIN y precios
sin autenticarse. Se agregó un `REVOKE ALL … FROM anon` explícito a los cinco.
No se tocaron las dos funciones viejas: cambiarles los grants es una decisión
aparte, y su exposición no cambió con esto.

`scripts/leak-guardrails-smoke.sql` suma el bloque **BG** con 18 aserciones,
**probadas en las dos direcciones**: neutralizar el predicado de ámbito o hacer
que un RPC devuelva `min_price_usd` las pone en rojo. En el camino se corrigió
un defecto del propio arnés: el bloque nuevo leía los nombres de fixture como
`authenticated` **antes** de fijar `request.jwt.claims`, así que dependía de las
claims que dejaba el bloque F5 anterior — funcionaba, pero un reordenamiento lo
habría dejado buscando `NULL` y pasando por vacuidad. Ahora los lee como
`postgres` y hay un assert que verifica que la fixture no vino vacía.

## 2026-08-28 — Unificación del escapado de término de búsqueda, y el piso que tapaba el identificador exacto

**Problema**: la entrada de F5 de arriba ya dejaba `search_pattern()` (SQL) y
`escapeLikePattern()` (`features/leads/actions.ts`) como las dos
implementaciones legítimas — una por camino (parámetro ligado vs. sintaxis de
filtros PostgREST). Lo que no quedó resuelto entonces es que
`escapeLikePattern` era **privada de un solo llamador**, y el resto del
código que arma `.ilike()`/`.or()` en TypeScript había seguido creciendo con
lo que hubiera a mano: `normalizeSearch` (sólo acentos, ningún comodín),
`sanitizeTerm` (dos copias + una inline, reemplaza `, ( ) * \ %` por espacio
y **no** toca `_`), o nada. El peor caso, `vehiculos/actions/search.ts`,
armaba un `.or()` con el término crudo.

**El caso más grave, verificado contra el stack local**:
`vehiculos/queries/vehicles-list.ts` construye `.or(name.ilike.%${nq}%,
lot.ilike.%${nq}%)` con `nq` sólo pasado por `normalizeSearch`. Un término
con coma (`"Toyota, Corolla"`) no amplía el resultado — **rompe el parseo**:
PostgREST devuelve `PGRST100 "failed to parse logic tree"`. La tabla no
filtra nada (`vehicles` es `USING (true)`), así que hoy el único efecto es un
error en vez de una lista — pero eso es propiedad de esa tabla, no del
código, y `sanitizeTerm` ya mostraba el mismo problema en catálogo/China
antes de esta migración, contra tablas con la misma forma A.

**Por qué escapar el patrón no alcanza para un `.or()`**: `escapeLikePattern`
vuelve literales los comodines de `LIKE` (`\ % _ *`), pero la coma no es un
comodín de `LIKE` — es el separador de cláusulas de la sintaxis de `.or()`
de PostgREST. Son dos problemas en capas distintas (semántica de `LIKE` vs.
sintaxis de combinador) y escapar la primera no toca la segunda. La
solución, documentada en la gramática de URL de PostgREST ("Reserved
characters": `, . : ( )`): envolver el valor entero en comillas dobles,
escapando `\` y `"` adentro. Verificado con `curl` directo contra
PostgREST local (JWT de `service_role` local, no anon): sin comillas, el
mismo término con coma pasa de `PGRST100` a `Content-Range: */0` (sin
resultados, sin error) con comillas; un término normal (`"Toyota"`) devuelve
el mismo `Content-Range: 0-9/20` con y sin el cambio; un término de un solo
`%` pasa de `70/70` (todo el universo — el mismo bug de F5, del lado
PostgREST) a `*/0` una vez escapado y citado.

**Consolidación**: `escapeLikePattern` se mueve a `@/lib/search-pattern.ts`
(nuevo módulo, sin dominio, importable por cualquier feature) y se suma
`quoteFilterValue`, la función de citado de arriba. Un `.ilike()` de una
sola columna sólo necesita `escapeLikePattern` — el valor ocupa todo su
propio parámetro de query, no hay sintaxis de combinador que lo parta.
`.or()` necesita las dos, una por cláusula. Los ~20 llamadores existentes se
migran a la categoría que les toca; ninguno gana normalización de acento que
no tuviera antes (`sanitizeTerm` no acentuaba, y sigue sin hacerlo). Para
un término sin `% _ * \ , ( ) . :` las dos funciones son no-ops por
construcción, así que ningún resultado existente cambió — verificado
comparando `Content-Range` antes/después con el mismo término real.

**El piso de 3 caracteres tapaba el identificador exacto.** De las 6
funciones de búsqueda, `search_leads_scoped` (la única que usa el buscador
global para leads) es la única con piso de longitud. Su `WHERE` tenía la
rama de identificador (`#312` → `creator_seq`, igualdad exacta) **anidada**
dentro del `AND` que exige `char_length(p.raw) >= 3`, así que `#1`..`#9` (2
caracteres con el `#`) nunca llegaban a evaluarse. El piso existe por costo
del `LIKE` sin índice (§8.4), no por seguridad — y una igualdad sobre
`creator_seq` no paga ese costo. `search_leads` (sin `_scoped`, usada por
`/leads`) nunca tuvo este bug porque nunca tuvo piso.

`20260828100000_search_leads_scoped_identifier_floor.sql` saca la rama de
identificador de abajo del piso, agrupando explícitamente `(texto-con-piso
OR identificador) AND ámbito` — el mismo tipo de bug de precedencia que
`or ... and` sin paréntesis (`A or B and C` es `A or (B and C)` en SQL, no
`(A or B) and C`) que este documento ya señaló como riesgo real en la
sección del buscador global de arriba. Probado deliberadamente: quitando
los paréntesis exteriores, el ámbito deja de alcanzar a la rama de texto
libre y una búsqueda de nombre completo por un admin simulando vuelve a
filtrar leads fuera de su alcance — el arnés lo detecta (ver abajo). El
mismo bypass se replica del lado TypeScript en
`features/buscador/lib/search-term.ts` (`isExactIdentifier`), porque
`normalizeSearchTerm` corta antes de llamar a ningún RPC si no lo hace.

**Arnés**: 4 aserciones nuevas en el bloque BG de
`scripts/leak-guardrails-smoke.sql` (35 en total). Localizan un lead con
`creator_seq` de un dígito dinámicamente (sin fixture hardcodeada) y
verifican, por presencia del `id` puntual en el resultado — no por
`count(*)` a secas, porque `creator_seq` es único por `(created_by,
creator_seq)` y **no globalmente** (confirmado contra el seed: cada valor
1-10 lo repiten 5-6 asesores distintos, así que un `count(*) = 0` ingenuo
daría falso rojo si el asesor de prueba tiene su propio lead con el mismo
número): (1) un identificador de un dígito por debajo del piso encuentra el
lead propio; (2) el mismo identificador de un lead ajeno no lo encuentra,
con `p_own_only=true`; (3) sin recorte de ámbito sí lo encuentra —confirma
que (2) es el ámbito y no un bypass roto—; (4) un término genérico de 2
caracteres sin `#` sigue en 0. Probado en las dos direcciones: revertir la
migración entera pone (1) y (3) en rojo; quitar sólo los paréntesis
exteriores (reintroducir el bug de precedencia) pone en rojo las
aserciones preexistentes de ámbito simulado de la sección BG.2 (la fuga
sale por el lado del texto libre, no del identificador, con ese error
puntual — por eso las dos pruebas de regresión importan, cada una cubre una
forma distinta de romperlo).

## 2026-08-29 — «Convertir en venta»: qué se marca, cuál fuente manda, y por qué la venta no toca logística

**Commit**: sin commit de implementación todavía. Esta entrada registra el
diseño cerrado; no se tocó nada bajo `src/` ni `supabase/`.

**Problema**: el botón primario de la card de cotizaciones existe y está
**muerto a propósito**. `actionEnabled.convert_to_sale` es `false` fijo con su
`TODO(convert_to_sale)` al lado
(`src/features/cotizaciones/lib/quote-card-vm.ts:204-216`), y
`handlePrimaryAction` sale por `return` temprano
(`src/features/cotizaciones/components/quote-card.tsx:201-213`), con
`title="Próximamente"` (`:195-199`). La razón es real y no es pereza: **no
existe ninguna mutación que pase `quotes.kind` de `'preliminary'` a
`'final'`**. `kind` sólo se escribe al crear, desde el tab del wizard
(`office/hooks/use-office-quote.ts:74`, `usa/components/quote/index.tsx:597`), y
`docs/INVENTARIO-COTIZACIONES.md` §9 ya lo tenía anotado como «NO EXISTE».
Cablear el botón obliga a decidir antes seis cosas que cruzan tres tablas de
vehículo, dos fuentes de verdad de «vendido», el patrón de RPC del repo y el
módulo de logística.

**Decisiones de partida** (dadas, no revisadas acá): la acción marca la
cotización **y** el vehículo; no se crea ninguna tabla `sales` nueva —la que ya
existe (`remote_schema.sql:6623-6642`) sigue siendo lo que es, la base de la
ficha de cliente que sólo leen dos queries del dashboard—; no cambia fases de
logística; y **no es admin/owner-only**, a diferencia de `set_quote_status`.
Sobre esa última, la lectura que se adopta de «su cotización» es la misma que
`delete_quote` ya aplica: **autor o admin/owner**.

### 1 · Qué significa «marcar el vehículo» — la FK manda, no `import_source`

| Vínculo de la fila de `quotes`                    | Qué se marca                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------------ |
| `vehicle_id` (USA)                                | **Nada en `vehicles`.**                                                  |
| `office_vehicle_id` (Oficina, y China con unidad) | `office_vehicles.status = 'sold'` + `sold_at = coalesce(sold_at, now())` |
| sólo `catalog_vehicle_id` (China modelo)          | **Nada.**                                                                |

El criterio **no** es el origen. El CHECK `quotes_final_requires_vehicle`
(`remote_schema.sql:6394`) acepta `import_source = 'china'` con
`office_vehicle_id` NOT NULL, así que una cotización China puede apuntar a una
unidad física real y ahí se marca igual que Oficina. Lo que decide es qué FK
trae la fila: si hay unidad, se marca; si no la hay, no hay nada que marcar.

**USA — no se marca nada, y es una decisión.** `vehicles` no tiene ninguna
columna de estado comercial. La candidata evidente, `sale_status`
(`remote_schema.sql:5526`), es del **scraper**: su propio COMMENT (`:5585`) la
define como «Estado del ciclo de venta de **Copart**», así que poner `SOLD` ahí
significaría «se remató en Copart», no «se lo vendimos a un cliente» — sería
corromper el dato de un sistema externo, y encima el próximo scrape lo pisaría
(`last_scraped_at`). La otra candidata, `current_state_id`, **es** la fase
logística, y eso está resuelto en el punto 6. `current_lead_id` no es un estado
sino un puntero, y ya lo escribe el flujo de reservas. Para USA la marca es la
cotización misma: `kind='final' AND status='active'` sobre una fila con
`vehicle_id` es exactamente lo que `getSoldVehicleInfo`
(`queries/sold-vehicles.ts:14-16`) y `getDeliveredQuoteForVehicle`
(`usa/actions/quotes.ts:155-176`) ya tratan como «vendido», y el CHECK garantiza
que un `final` USA siempre tenga vehículo.

**Oficina — sí se marca**, con la regla de `sold_at` que ya existe en el repo:
«se estampa solo al pasar a `sold` sin fecha … Nunca se borra ni se pisa una
fecha existente» (`catalogo/actions/office-actions.ts:130-138`). Se reusa
verbatim en vez de inventar otra.

**`sold_price_usd` no se toca**, a propósito. `docs/INVENTARIO-COTIZACIONES.md`
§11 ya cerró que no hay un monto canónico: hay cuatro `computed_*` y es
`exchange_mode` el que decide cuál manda. Persistir uno de ellos en
`sold_price_usd` congelaría una elección que el dato no sostiene, y no hace
falta: el FK `office_vehicle_id` deja recuperar el monto **con su modo** desde
la cotización. El campo sigue siendo del editor de catálogo, que es donde
siempre se editó. Tampoco se tocan `reserved_for_lead_id` ni `is_active`:
`status` es el estado comercial y `is_active` es «se publica» (`:5979`), son
ortogonales, y un vendido sigue en la vitrina con su chip hasta que alguien lo
despublique.

**China — no se marca nada**, por el mismo argumento que el docblock de
`sold-vehicles.ts:18-25` ya deja escrito: una fila de `catalog_vehicles` es un
**modelo** del que se venden muchos. La tabla no tiene columna de estado ni de
stock, sólo `is_active` (`remote_schema.sql:5022`), que despublica la ficha del
modelo entero. Marcarlo «vendido» retiraría del catálogo algo que se sigue
vendiendo — sería la misma falsedad que ese docblock evita en el aviso.

### 2 · Dos fuentes de verdad: manda la cotización

`getSoldVehicleInfo` **no cambia de criterio** y no aprende a leer
`office_vehicles.status`. `status = 'sold'` es un **espejo** de la venta, no su
fuente.

Por qué la cotización y no la tabla: (a) es la única fuente que existe para USA
y para China-sin-unidad, así que hacer mandar a la tabla daría **dos
definiciones distintas de «vendido» según el origen**, que es justo lo que el
resto de la feature evita (una sola tabla `quotes`, un solo `QuoteDetail`);
(b) `office_vehicles.status` lo edita a mano admin/owner desde el editor de
catálogo, sin ninguna cotización de por medio (`office-actions.ts:165`): si
mandara la tabla, un `withdrawn` puesto a mano «des-vendería» una venta cerrada.

Las dos contradicciones posibles tienen respuestas **distintas**:

- **Cotización final + `status <> 'sold'`** → gana la cotización, el aviso «ya
  se vendió» sale igual (es lo que ya pasa hoy). Es el estado normal de toda
  venta anterior a esta función, y también el que deja un admin que cambió el
  estado a mano. **No se repara en lectura**: reparar en lectura es escribir
  desde un `SELECT`, y la capa de queries no muta.
- **`status = 'sold'` sin cotización final** → no hay aviso, y la conversión de
  una preventa hermana **se bloquea** (punto 5c). Es la venta cargada a mano por
  el admin: un camino legítimo y preexistente. Bloquear en vez de dejar pasar
  evita fabricar una segunda verdad; el desbloqueo es del admin, en el editor.

La RPC escribe las dos tablas en **una sola transacción** (una función plpgsql
es atómica por defecto), así que «cotización final sin vehículo marcado» sólo
puede venir de una venta anterior a esta función o de una edición manual —
nunca de una conversión a medias.

### 3 · La forma de la mutación: RPC `SECURITY DEFINER`, pero **no** por la trampa de `deleted_at`

Hay que decirlo explícito porque es el reflejo natural leyendo `docs/PLAN.md`
(sección «Tres cosas que aparecieron cerrando F1–F5», líneas 180-198) y la
migración `20260828070000`: esa trampa —Postgres combina con `AND` la policy de
`SELECT` con la de `UPDATE`, así que la de `SELECT` se aplica también a la fila
**nueva**, y escribir `deleted_at` deja a la fila fuera de su propia policy—
**no aplica a este caso**. Las dos policies de lectura involucradas son
`USING (true)`: `"quotes: leer"` (`remote_schema.sql:9918`) y
`"office_vehicles: leer autenticado"` (`:9641`). No filtran por ninguna
columna, así que ninguna escritura puede autoexcluir la fila. El contraste está
al lado y confirma que la distinción es real: `"vehicles: leer todos
autenticado"` **sí** filtra (`USING (deleted_at IS NULL)`, `:10222`) y caería en
la trampa si esta función escribiera ahí — pero el punto 1 decide no escribir en
`vehicles`, así que tampoco entra.

Las tres razones que **sí** obligan al `SECURITY DEFINER`:

1. **`office_vehicles` es admin/owner-only para escribir.**
   `"office_vehicles: admin/owner gestionar"` (`:9637`) es su única policy de
   escritura, `FOR ALL`, con `USING` y `WITH CHECK` = `get_my_role() IN
('admin','owner')`. Un asesor **no puede escribir esa tabla en absoluto**.
   Con la decisión tomada (no es admin/owner-only), sin DEFINER la mitad
   Oficina/China-con-unidad es directamente imposible. Esta es la razón
   principal, y es distinta de la de `20260828070000`.
2. **Autorización explícita, no heredada.** `"quotes: editar"` (`:9910`) ya deja
   al autor o a admin/owner, pero la regla tiene que estar escrita y repetida en
   SQL porque PostgREST es una puerta abierta — el mismo criterio con el que
   `delete_quote` repite su chequeo (`:1041-1043`) en vez de apoyarse en la
   policy.
3. **Atomicidad sobre dos tablas** (punto 2).

Dos detalles que conviene dejar anotados para que nadie los «arregle» de
vuelta: `"quotes: editar"` **no declara `WITH CHECK`**, así que Postgres reusa
la expresión del `USING` como chequeo de la fila nueva; como la conversión no
toca `created_by`, la fila nueva pasa — la ausencia de trampa depende de eso, no
de suerte. Y `quotes_final_requires_vehicle` es un **CHECK, no RLS**: se dispara
igual dentro de una función `SECURITY DEFINER`, así que la RPC lo adelanta con
un mensaje legible en vez de dejar salir el error de constraint crudo (5f).

**Firma**: `convert_quote_to_sale(p_quote_id uuid) RETURNS void`, plpgsql,
`SECURITY DEFINER`, `SET search_path TO 'public'`, con `assert_authenticated()`
**antes** de `assert_not_blocked()` (el orden que exige el COMMENT de la primera,
`:366`), y `REVOKE ALL … FROM PUBLIC` + `GRANT … TO authenticated, service_role`
— el patrón de `set_quote_status` (`:11086-11088`). El `REVOKE` explícito no es
opcional: la entrada del 2026-08-28 de este mismo documento encontró que los RPC
nuevos nacían con `EXECUTE` para `anon` por privilegios por defecto.

**No usa `has_permission()`**, a propósito: no existe ninguna clave `quotes.*`
en el catálogo RBAC — las 11 claves sembradas son de logística y RBAC, y
`advisor` no tiene ninguna (`20260824040743_rbac_catalog_seed.sql:176-201`).
Llevar cotizaciones a claves de permiso son las Fases 4–7, diferidas
(`docs/PLAN.md:34-40`). Hasta entonces el gate es rol/autoría en SQL, igual que
en `delete_quote`.

### 4 · La matriz del botón primario, y el rol simulado

Primero el rol simulado, porque el hallazgo cambia la pregunta.
`app/(dashboard)/cotizaciones/page.tsx:39,167` pasa `currentUserRole={role}`
donde `role` viene de `getPerspective()` — o sea **la perspectiva, no el rol
real** (`src/lib/layout/perspective.ts:56`). Pero `getPerspective` clampea la
cookie a los roles con `is_selectable` (`:42-56`), que es la regla de dominancia
`permisos(R) ⊆ permisos(yo)` calculada en SQL por `my_role_context()`
(`remote_schema.sql:1936-1941`). Con el seed vigente `advisor` tiene **cero**
claves y `admin` tiene 8 (`rbac_catalog_seed.sql:190-199`), así que **un asesor
no puede simular admin**: la cookie no pasa el clampeo y cae a su rol real. La
simulación que sí existe es la contraria — **admin/owner mirando como
«Asesor»**, y esa es la celda a decidir.

**Decisión: se muestra el control, con la etiqueta y el estado que le tocan al
rol simulado, y la RPC decide.** Cuatro razones:

- Para `convert_to_sale` la pregunta es **inerte**: la acción no mira el rol en
  ninguna celda, así que un admin simulando asesor ve exactamente el mismo botón
  que ve de verdad un asesor. Eso es precisamente lo que la perspectiva existe
  para mostrar, y no hay ninguna capacidad que ganar ni perder.
- Ocultar el control bajo simulación sería un **contador de existencia**: la
  ausencia del botón le diría al que mira «acá hay algo que un asesor no puede
  hacer». Es la misma objeción que el buscador global ya cerró en su §8.1
  (`docs/PLAN.md:216-223`).
- El módulo ya convive con dos criterios —el tablero de logística resuelve
  `canDrag` con el rol **real** y su visibilidad de filas es perspective-blind
  (`features/logistica/README.md`, §«Alcance por vehículo»), mientras el VM
  deriva `isAdminOrOwner` de la **perspectiva** (`quote-card-vm.ts:192-193`)—.
  Agregar un tercero («ocultar bajo simulación») empeora, no aclara.
- El invariante de seguridad no depende de esta elección: `get_my_role()` lee
  `profiles.role` (`:1340-1345`), y la perspectiva **no llega a SQL** salvo como
  parámetro explícito de `my_effective_permissions()`. La UI de perspectiva
  nunca fue la que autoriza.

Filas = `quoteValidationLevel(status, reports_count)` (`quote-card-vm.ts:24-35`);
columnas = rol **efectivo** (el de la perspectiva).

| Nivel      | Asesor (real o simulado)                                                                                        | Admin / dueño                                                                               |
| ---------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `valid`    | **«Convertir en venta»**, habilitado, sin tooltip — salvo que aplique uno de los seis frenos por datos de abajo | **«Convertir en venta»**, habilitado, con los mismos seis frenos                            |
| `reported` | «Revisar y autorizar», **deshabilitado** · _Solo un admin o el dueño puede hacer esto_                          | «Revisar y autorizar», habilitado → abre el drawer en Moderación (`quote-card.tsx:209-212`) |
| `invalid`  | «Reactivar para corregir», **deshabilitado** · mismo tooltip                                                    | «Reactivar para corregir», habilitado → `ConfirmActionModal` → `reactivateQuote`            |

**Sólo cambia la fila `valid`.** Las otras dos quedan exactamente como están
hoy: cambiar quién convierte una cotización reportada o inválida sería redefinir
el semáforo, no cablear un botón, y la decisión tomada dice «convertir su
cotización», no «saltarse el semáforo».

Consecuencia honesta que también se registra: un admin simulando asesor ve
`reported` e `invalid` deshabilitadas aunque la RPC se las aceptaría (el rol
real llega intacto a SQL). Es el comportamiento de hoy
(`quote-card-vm.ts:212-216` + `quote-card.tsx:195-199`) y no se cambia acá —
quitar la simulación es un clic.

Dentro de la celda `valid` hay frenos por **datos**, no por rol: mismo botón,
mismo texto, tooltip propio (los seis del punto 5). Forma propuesta:
`primaryAction` gana `disabledReason: string | null` y `enabled` pasa a ser
`disabledReason == null`. Un solo lugar para el texto, fijable desde
`quote-card-vm.test.ts` sin renderizar, y `primaryActionTitle`
(`quote-card.tsx:195-199`) deja de ser un ternario de dos ramas.

### 5 · Estados no felices

| #   | Estado                                               | Card                                                                                                                          | RPC                                                                                                    |
| --- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| a   | La cotización ya es `final`                          | Label **«Venta»**, deshabilitado · _Esta cotización ya es una venta_ (`identity.kind.isFinal`, `quote-card-vm.ts:230`)        | **No-op idempotente** si ya es `final` + `active`: vuelve sin escribir y sin error                     |
| b   | Ya existe otra `final` + `active` del mismo vehículo | Deshabilitado · _Este vehículo ya se vendió en otra cotización_ (`ctx.soldElsewhere`, ya pintado en `quote-card.tsx:337-343`) | `raise 'Este vehículo ya tiene una venta registrada'`                                                  |
| c   | La unidad ya está en `status = 'sold'`               | Deshabilitado · _Este vehículo ya figura vendido en el catálogo_ (`quote.office?.status`, ya en el SELECT)                    | mismo chequeo                                                                                          |
| d   | La cotización está reportada o inválida              | La fila del semáforo ya se llevó el botón (punto 4)                                                                           | `status = 'active'` **y** `reports_count = 0` — las dos condiciones                                    |
| e   | No es tu cotización                                  | Deshabilitado · _Solo el autor o un admin puede convertirla_                                                                  | `v_uid <> v_owner AND v_role NOT IN ('owner','admin') → raise`, calco de `delete_quote` (`:1041-1043`) |
| f   | La cotización no tiene vehículo enlazado             | Deshabilitado, reusando `assertFinalVehicleLink` (`lib/quote-validation.ts:25-55`) en vez de reescribir la regla              | Adelanta el CHECK `quotes_final_requires_vehicle` con una frase en español                             |

Cada freno vive **en los dos lados a propósito**. El de la card es UX; el de la
RPC es la defensa — mismo criterio que ya deja escrito `assertFinalVehicleLink`:
«el chequeo en TypeScript es de UX, la seguridad la aplica la base»
(`quote-validation.ts:17-23`).

Tres notas que no son obvias:

- **(b) sólo aplica cuando hay unidad física.** Dos cotizaciones `final` sobre
  el mismo **modelo** de China son dos ventas legítimas, y `getSoldVehicleInfo`
  ya no devuelve nada para esas filas (`sold-vehicles.ts:18-25`). Y hay una
  asimetría real: el aviso de la card se calcula **sobre la página**
  (`page.tsx:79-93`, acotado por los ids de la página según la regla de
  `CLAUDE.md`), así que si la venta hermana no entró en la página el botón se ve
  habilitado y el freno llega como `toast.error`. Es aceptable, y es exactamente
  la razón por la que el chequeo tiene que estar también en SQL. **Ninguna
  cotización hermana se toca**: lo dice ya `page.tsx:76-78` («Las preventas
  hermanas NO se tocan — sólo se avisa»), y esto no lo cambia.
- **(c) no incluye `reserved` ni `withdrawn`.** `reserved` es justamente el paso
  previo a vender, y `withdrawn` («se sacó de la vitrina») es información vieja
  si el asesor igual cerró la venta. Los dos se sobrescriben a `'sold'`.
- **(d) mira `reports_count`, no sólo `status`.** `status = 'reported'` es un
  valor del CHECK (`remote_schema.sql:6397`) que **hoy no se escribe nunca**: el
  semáforo deriva «reportada» de `reports_count > 0` (`quote-card-vm.ts:31-33`,
  y `docs/INVENTARIO-COTIZACIONES.md` §6). Un gate SQL que mirara sólo el status
  dejaría pasar por PostgREST exactamente lo que la UI niega.

**Reversibilidad: la conversión es de ida.** No se construye «deshacer venta».

1. `kind = 'final'` habilita la tab Comprobantes
   (`components/quote-quick-drawer/comprobantes-tab.tsx:23`,
   `invoice-actions.ts:64`), y un comprobante emitido es un documento con número
   entregado — tanto que `delete_quote` se niega a borrar una cotización que
   tenga alguno **incluso anulado** (`remote_schema.sql:1046-1053` y su COMMENT:
   «un comprobante anulado sigue siendo un documento con número entregado»).
   Revertir `final → preliminary` dejaría un comprobante colgando de una
   preventa. Qué hacer con él (¿anularlo? ¿conservarlo?) es una decisión de
   negocio, no un `UPDATE`.
2. La conversión **ya es un traspaso, no un flag**: una `final` sólo la edita
   admin/owner (`quote-card-vm.ts:195-198`), así que el asesor pierde la edición
   de su propia cotización al convertirla.
3. **La salida ya existe**: admin/owner invalida
   (`set_quote_status → 'invalid'`, `actions.ts:39-50`), lo que saca la fila de
   `getSoldVehicleInfo` —que exige `status = 'active'`
   (`sold-vehicles.ts:60-61`)— y con eso libera al vehículo para otra venta. Lo
   que **no** revierte es `office_vehicles.status`: eso lo corrige el admin desde
   el editor de catálogo, que es donde ese campo siempre se editó. Asimetría
   conocida y anotada, no un olvido.

Si el negocio pide un «deshacer venta» de verdad, es una decisión propia con
tres preguntas ya identificadas: qué pasa con los comprobantes, quién puede, y
si revierte o no el catálogo.

### 6 · Logística: la venta **no** toca ninguna fase, y eso es una decisión

- La fase de un vehículo es `vehicles.current_state_id` → `vehicle_states`, y su
  única puerta es `change_vehicle_state()`, que valida el grafo
  `vehicle_state_transitions`, los requisitos documentales
  `vehicle_state_requirements` y `vehicle_states.allowed_roles` — «el rechazo de
  `change_vehicle_state()` sigue siendo la fuente de verdad»
  (`features/logistica/README.md`, §«Drag & drop con requisitos»). Una
  conversión que empujara la fase tendría que **o** pasar por esa función —y
  entonces puede **fallar** por un documento faltante, dejando la venta a
  medias— **o** saltársela, que es exactamente lo que el módulo entero está
  construido para impedir.
- **No hay a dónde ir.** El tablero muestra `is_logistics_phase AND is_active
AND NOT is_final` (`logistica/lib/board-phases.ts:29-31`), y el COMMENT de
  `is_logistics_phase` (`remote_schema.sql:5649`) dice textual que «los estados
  comerciales posteriores a la entrega física (Reservado → Entregado) … van en
  false». «Vendido» no es una fase de importación: un vehículo se vende estando
  en origen, en tránsito o en patio, y la cadena sigue igual de larga después.
  Los estados comerciales que sí existen —«Reservado» (`seed/01_base.sql:343`),
  «Entregado» (`:347`, `is_final = true`)— viven fuera del tablero a propósito.
- Los dos vectores van en sentidos distintos: vender es un evento **comercial**
  que puede ocurrir en cualquier punto de la cadena; la cadena avanza por hechos
  **físicos** (embarque, DUI, patio). Acoplarlos haría que un asesor moviera el
  tablero de operaciones desde la lista de cotizaciones, sin ver requisitos ni
  bloqueos.
- **Consecuencia explícita, para que nadie la lea como bug**: después de
  convertir, `deriveLogisticsSteps()` (`logistica/lib/stepper-status.ts:28-78`)
  devuelve los mismos 12 pasos con los mismos estados — el stepper del vehículo
  no cambia ni un pixel, y el tablero de operaciones no se entera. La venta se ve
  en la cotización y, si hay unidad, en el catálogo. Está bien así.
- Si algún día el negocio quiere «vendido» en el tablero, el camino ya está
  trazado y **no es este**: marcar un `vehicle_states` con `is_logistics_phase`
  —«agregar una fase al tablero es marcar un booleano»
  (`board-phases.ts:22-25`)— y darle transición y requisitos. Sigue siendo
  `change_vehicle_state()` disparado por una persona, no un efecto secundario de
  esta RPC.

### Plan de implementación

Los pasos 1-2 son migración/RPC y los 3-6 son UI; se pueden ejecutar por
separado (con el 3 dependiendo del 2 sólo para los tipos generados).

1. **[MIGRACIÓN/RPC]** `supabase/migrations/<ts>_convert_quote_to_sale.sql`.
   `assert_authenticated()` → `assert_not_blocked()`; carga la fila; gates en
   orden: autoría/rol (5e) → `status='active' AND reports_count=0` (5d) → FK de
   vehículo presente (5f) → no-op si ya es `final` (5a) → unidad no `sold` (5c)
   → sin otra `final`+`active` del mismo vehículo (5b). Después
   `UPDATE quotes SET kind='final', updated_at=now()`, y si
   `office_vehicle_id IS NOT NULL`,
   `UPDATE office_vehicles SET status='sold', sold_at=coalesce(sold_at, now()),
updated_by=auth.uid(), updated_at=now()`. `COMMENT ON FUNCTION` dejando
   escrito que el `SECURITY DEFINER` es por la policy admin/owner de
   `office_vehicles` y por la atomicidad de dos tablas, **no** por la trampa de
   `deleted_at` (punto 3). `REVOKE ALL … FROM PUBLIC` + `GRANT` a
   `authenticated` y `service_role`.
2. **[MIGRACIÓN/RPC]** `pnpm gen:types` → alias en `src/types/database.ts` si
   hace falta → `pnpm typecheck` (`CLAUDE.md`, §«Tras un cambio de schema»).
3. **[UI · server action]** `convertQuoteToSale(quoteId)` en
   `src/features/cotizaciones/actions.ts`, junto a `reactivateQuote` y con su
   misma forma (`rpc(...)` → `{ error }` → `revalidatePath` → `{ ok: true }`).
   Sin barrel (`CLAUDE.md`, §«Errores comunes»). Revalida `/cotizaciones`, y
   también `/catalogo` cuando la conversión tocó una unidad de oficina.
4. **[UI · view-model]** `lib/quote-card-vm.ts`: agregar `disabledReason`,
   derivar `enabled`, borrar el `TODO(convert_to_sale)` y el `false` fijo. **No
   necesita entradas nuevas de contexto ni queries nuevas**: usa `quote.kind`,
   `quote.vehicle`, `quote.office_vehicle_id`, `quote.catalog_vehicle_id`,
   `quote.office?.status` (ya viene en `QUOTE_DETAIL_SELECT`,
   `queries/quote-select.ts:60`), `quote.created_by`, `ctx.currentUserId` y
   `ctx.soldElsewhere`. Reusar `assertFinalVehicleLink` para (5f). `ctx.live`
   también deshabilita: el modo presentación no muta, mismo criterio que
   `canEdit`.
5. **[UI · tests]** `lib/quote-card-vm.test.ts`: una aserción por celda de la
   matriz del punto 4 y una por cada uno de los seis tooltips del punto 5. Es el
   archivo que ya fija esta lógica (`:329-396`).
6. **[UI · card]** `components/quote-card.tsx`: `primaryActionTitle` pasa a leer
   `vm.primaryAction.disabledReason`; `handlePrimaryAction` rutea
   `convert_to_sale` → `openConfirm('convert')`. `ConfirmAction` suma
   `'convert'` en `list/hooks/use-quote-item-actions.ts` (con su entrada en
   `ACTION_SUCCESS`) y `list/components/quote-item/confirm-action-modal.tsx`
   suma su título y su párrafo, incluyendo que la conversión es de ida.

**Fuera de alcance, anotado**: el mismo botón en el footer del drawer
(`components/quote-quick-drawer/quote-quick-drawer-footer.tsx`), que es donde
vive el resto de las acciones de una cotización
(`docs/INVENTARIO-COTIZACIONES.md` §9). Esta entrega cablea la **card de la
lista**, que es lo que se pidió.

## 2026-08-30 — Fichas completas de China y Oficina: el inventario primero, y qué se descarta de la ficha de USA

**Commit**: sin commit de implementación todavía. Esta entrada registra el
diseño cerrado; no se tocó nada bajo `src/`.

**Problema**: `/vehiculos` tiene tres orígenes conmutados por `?origen=`
(`catalogo/types.ts:60-77`) pero sólo uno tiene ficha completa. USA la tiene en
`app/(dashboard)/vehiculos/[id]/page.tsx`; China y Oficina se agotan en su
drawer, y por eso el footer del `VehicleQuickDrawer` ofrece «Ver página
completa» (`vehicle-quick-drawer.tsx:59-64`) y los dos de catálogo no. El
reflejo evidente —clonar la ficha de USA dos veces— produce **dos copias
degradadas**: la mitad de las secciones de USA cuelgan de tablas cuya FK apunta
a `public.vehicles` y no existen para los otros dos orígenes. Así que la
decisión de partida no es «qué secciones ponemos» sino «qué hay realmente en
cada tabla que el drawer todavía no muestra», y recién después qué se descarta.

**Rutas dadas** (no revisadas acá): `/vehiculos/china/[id]` y
`/vehiculos/oficina/[id]`. `/vehiculos/[id]` sigue siendo USA.

### 1 · Inventario: qué existe en la tabla y sus relaciones que HOY el drawer no muestra

#### China — `catalog_vehicles`: casi nada más que el drawer

La tabla tiene 19 columnas y el drawer ya pinta 11 en sus tres tabs (Resumen ·
Fotos · Ficha técnica). Lo que queda afuera:

| Columna / relación                                  | Estado hoy                                                     |
| --------------------------------------------------- | -------------------------------------------------------------- |
| `category_id` → `catalog_categories`                | **No se ve en ningún lado** (ni card ni drawer)                |
| `custom_fields` (Json)                              | **No se ve**. El drawer de Oficina sí lo pinta; el de China no |
| `is_active`                                         | No se ve; el listado filtra `is_active=true` duro              |
| `sort_order`                                        | No se ve. Dato de gestión de vitrina, sin valor de lectura     |
| `created_at`/`created_by`/`updated_at`/`updated_by` | No se ven                                                      |
| `catalog_vehicle_images`                            | Ya: tab Fotos                                                  |
| `catalog_vehicle_files`                             | Ya: tab Ficha técnica                                          |
| `quotes.catalog_vehicle_id`                         | **No lo lista nadie desde el vehículo**                        |

**Veredicto explícito: para China la respuesta es «casi nada más que el
drawer», y eso cambia la ambición de la ficha.** Salvo la categoría, cuatro
campos de gestión/auditoría y `custom_fields`, la tabla ya está en pantalla. La
única superficie voluminosa que no cabe en un drawer es la lista de
cotizaciones, y ésa es la que justifica que la página exista. La ficha de China
es, a propósito, **el drawer en ancho de página + una tab nueva**. No se
inventan secciones para llenarla.

Dos asimetrías observadas que **no** se tocan acá, para que no se lean como
olvidos:

- `catalog_vehicles.note` **no es interno** en China: el drawer ya lo pinta
  (`china-quick-drawer/resumen-tab.tsx:137-141`) y el fetcher hace `select('*')`
  (`catalog-vehicles.client.ts:8`). En Oficina, `note` sí es interno. Son dos
  decisiones distintas ya tomadas; unificarlas es otra entrada.
- China no tiene columna de estado comercial ni de stock — sólo `is_active`. Es
  el mismo hecho que el docblock de `sold-vehicles.ts:11-27` ya deja escrito: una
  fila de `catalog_vehicles` es un **modelo del que se venden muchos**, no una
  unidad. Todo el punto 2 depende de esto.

#### Oficina — `office_vehicles`: hay material de sobra

| Columna / relación                    | Estado hoy                                                                  |
| ------------------------------------- | --------------------------------------------------------------------------- |
| `status` (4 valores)                  | **La card lo muestra, el drawer NO.** Hueco visible                         |
| `sold_at`, `sold_price_usd`           | **No se ven en ningún lado**                                                |
| `reserved_for_lead_id` → `leads_safe` | **No se ve.** Relación real a un lead                                       |
| `source_vehicle_id` → `vehicles`      | **No se ve.** Relación real al vehículo importado del que salió             |
| `is_active`, `published_at`           | La card muestra «Sin publicar»; el drawer no. `published_at` no lo ve nadie |
| `sort_order`, auditoría (4 columnas)  | No se ven                                                                   |
| `note`, `min_price_usd`               | Internos: sólo los trae `getOfficeVehicleForEdit` al pulsar Editar          |
| `office_vehicle_images`               | Ya: tab Fotos                                                               |
| `quotes.office_vehicle_id`            | **No lo lista nadie desde el vehículo**                                     |

**Veredicto: Oficina sí justifica una ficha con columna principal + sidebar.**
Hay un estado comercial con fecha y precio de venta, dos relaciones salientes,
publicación, auditoría y dos campos internos con su propio gate. Y hay algo más
que sólo esta ficha puede mostrar, que aparece en el punto 6: **la
contradicción** entre `office_vehicles.status` y la cotización que cerró la
venta. Hoy no hay ninguna pantalla donde las dos se vean juntas.

Un hallazgo que ahorra trabajo: `getOfficeVehicle` (`office-vehicles.ts:130-152`)
**ya existe**, ya es `server-only`, ya omite los campos internos y —a diferencia
del listado— **no lleva `.limit(1)` en el embed de imágenes**, así que devuelve
la galería completa ordenada por `sort_order`. La ficha de Oficina no necesita
ninguna query de lectura nueva para Resumen y Fotos, ni el fetch cliente que el
drawer hace en `fetchOfficeVehicleImageUrls`.

China no tiene equivalente: sólo existe `fetchCatalogVehicleById`, que es
**cliente** (`catalog-vehicles.client.ts:85-103`). Como la página es un Server
Component y la regla dura de `CLAUDE.md` es que las páginas leen por `queries/`,
hace falta una `getCatalogVehicle` `server-only` nueva. Es la única query de
lectura nueva del diseño, aparte de la de cotizaciones.

### 2 · Secciones, y qué se descarta de la ficha de USA

La parte importante es el descarte. Sección por sección de
`vehiculos/[id]/page.tsx`:

| Sección de USA                                                               | China                    | Oficina                                | Por qué                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------- | ------------------------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **StateChanger** (`change_vehicle_state`)                                    | ✗                        | ✗ (pero sí un chip de estado)          | No hay grafo. `catalog_vehicles` no tiene estado; `office_vehicles.status` es un `text` con CHECK, sin `vehicle_state_transitions`, sin `vehicle_state_requirements`, sin `allowed_roles` y **sin tabla de historial**         |
| **LeadLinker** (`current_lead_id` + 2 actions)                               | ✗                        | ✗ (pero sí «Reservado para», lectura)  | China no tiene columna: un modelo no tiene cliente. Oficina tiene `reserved_for_lead_id`, pero no existe ninguna acción que lo escriba fuera del editor completo                                                               |
| **Intereses** (`vehicle_interests`)                                          | ✗                        | ✗                                      | FK a `public.vehicles`. No hay tabla equivalente; inventarla es un cambio de schema, no una página                                                                                                                             |
| **Reservas** (`vehicle_reservations` + 4 actions)                            | ✗                        | ✗                                      | Misma FK. Y la semántica es de subasta (reservar para pujar un lote). En Oficina la reserva **ya está modelada**, plana: `status='reserved'` + `reserved_for_lead_id`. Eso es todo el modelo, y se muestra como lectura        |
| **Pagos** (`vehicle_payments`)                                               | ✗                        | ✗                                      | Misma FK. Sin equivalente                                                                                                                                                                                                      |
| **Referencia Logística** (stepper + requisitos)                              | ✗                        | ✗ (pero sí link a `source_vehicle_id`) | China es lo **no importado todavía**; Oficina es lo que **ya está en plaza** —la cadena terminó, o nunca existió si se compró acá. Lo único legítimo es el cross-link a la ficha USA de origen, que es la que sí tiene stepper |
| **Tab Cotizaciones**                                                         | ✓ (con otro significado) | ✓                                      | `quotes.catalog_vehicle_id` y `quotes.office_vehicle_id` son FKs reales y **nadie las lista desde el vehículo**. Es la única sección voluminosa que no cabe en un drawer                                                       |
| **Tab Seguimientos** (`vehicle_follow_ups`)                                  | ✗                        | ✗                                      | Misma FK a `vehicles`. Y para una venta en plaza el hogar natural del seguimiento es el **lead**, que ya los tiene                                                                                                             |
| **Specs de subasta** (`VehicleAuctionSummaryCard`, `VehicleSpecsAccordions`) | ✗                        | ✗                                      | Ninguna de esas columnas existe (lote, daño primario/secundario, run&drive, title code, `auction_end_at`), y `get_vehicle_estimate` es una RPC sobre `vehicles`                                                                |
| **Metadatos** (created/updated)                                              | ✓                        | ✓                                      | Las dos tablas tienen las cuatro columnas y ninguna se ve hoy. Los nombres salen por embed a `profiles`, sin viaje extra                                                                                                       |

**La tab Cotizaciones significa cosas distintas en cada origen, y la UI lo tiene
que decir.** En Oficina es un registro de venta: la unidad es física, y la
cotización `final`+`active` que la apunta es la que cerró la venta. En China es
una señal de demanda: se rotula **«Cotizaciones de este modelo»** y **no lleva
ningún aviso de «ya se vendió»**, exactamente por lo que dice
`sold-vehicles.ts:18-25` — decirlo sería sencillamente falso.

**La tab lista y enlaza; no embebe el detalle de la cotización.**
`CotizacionesTab` de USA no se reutiliza: recibe `vehicle: Vehicle` y se lo
inyecta a cada fila (`vehicle-quotes.client.ts:50-58`), y monta
`QuoteMasterDetail`/`QuoteMiniDetail`, que giran alrededor de un vehículo de
subasta en contexto. Acá el contexto es otra tabla. La tab nueva es una lista
paginada (título, tipo, estado, total, autor, fecha) donde cada fila enlaza a
`/cotizaciones?quote={id}`, que es el patrón que ya usan media docena de sitios
(`quote-quick-drawer-body.tsx:408`, `moderacion-tab.tsx:142`, los tres wizards).
Tipos: `QuoteWithLinks.vehicle` es nullable (`cotizaciones/types.ts:135`), así
que la fila compila con `vehicle: null` sin tocar el tipo.

#### Layout — Oficina (columna principal + sidebar, `lg:grid-cols-3`)

Cabecera fija (misma forma que USA, `sticky card top-20`): chips
`[Oficina] [estado] [Sin publicar]` → `<h1>` = `title` → a la derecha,
**Editar**.

Columna principal (`DetailTabs`, `urlParam="vtab"`, default `resumen`):

- **Resumen** — portada, precio USD/BOB con «Negociable»/«Acepta permuta»,
  `description`, la `<dl>` de specs del drawer con más columnas, `custom_fields`.
- **Fotos** — galería completa, **sin fetch cliente** (ver punto 1).
- **Cotizaciones** — nueva, `quotes.office_vehicle_id`.

Sidebar (`AccordionSection`, cada uno sólo si tiene qué decir):

- **Venta** — la cotización que cerró (`getSoldVehicleInfo`), `sold_at`,
  `sold_price_usd`, y el aviso de contradicción del punto 6.
- **Reserva** — sólo si `reserved_for_lead_id != null`: nombre del lead desde
  `leads_safe` + link a `/leads/{id}`. Si la RLS no devuelve el lead,
  «Reservado» a secas: nunca un uuid pelado.
- **Origen del vehículo** — sólo si `source_vehicle_id != null`: link a
  `/vehiculos/{id}` con nombre y lote. Hoy ninguna UI setea esa columna
  (`catalogo/README.md`, «Puntos de extensión»), así que en la práctica casi
  nunca se pinta. Va igual porque es la única puerta a logística y cuesta un
  embed.
- **Interno — no mostrar al cliente** 🔒 — `note` y `min_price_usd`. Triple
  gate: `canManage` **y** `!(await getLiveMode())` **y** colapsado por defecto.
  Es la única lectura de la app fuera del editor que los trae, así que la página
  llama a `getOfficeVehicleForEdit` **sólo** cuando los tres se cumplen; con
  cualquiera en falso, la ficha se queda con `getOfficeVehicle` y los campos no
  existen ni en el payload. El argumento del README («la ficha se abre delante
  del cliente», §Campos internos) se respeta con el gate de Modo Live, que es
  literalmente ese escenario. Sigue siendo ocultamiento de app y no un límite de
  seguridad, con la misma nota que ya lleva ese README.
- **Publicación** (`canManage`) — `is_active`, `published_at`, `sort_order`.
- **Metadatos** — creado/actualizado, con nombres.
- **Acciones** (`canManage`) — Eliminar, con el gate del punto 3.

#### Layout — China (mismo esqueleto, sidebar corto a propósito)

Cabecera: chips `[China] [categoría] [Sin publicar]` → `<h1>` = `description` →
**Editar**.

Columna principal: **Resumen** (portada, `purchase_price_china`/`fob_usd` con
`PriceEditor` inline si `canManage`, la `<dl>` del drawer, **`custom_fields`** —
el hueco del punto 1 —, `note`) · **Fotos** · **Ficha técnica** ·
**Cotizaciones de este modelo**.

Sidebar: **Catálogo** (categoría con link a
`/vehiculos?origen=china&categoria={id}`, `is_active`, `sort_order`) ·
**Metadatos**. **Sin accordion «Acciones»**: ver el punto 3.

### 3 · CTAs, por rol, con el gate exacto

`canManage = role === 'admin' || role === 'owner'` sale de `getPerspective()`,
que es la **perspectiva simulada**, no el rol real — igual que en el listado y
en la ficha de USA. Un owner mirando «como asesor» no ve Editar ni Eliminar, y
está bien: el gate real lo aplican `checkAdminOrOwner()`/`requireRole()` en las
actions y la RLS.

| CTA           | China                                                                  | Oficina                                                              | Gate                                                                                                                           |
| ------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Cotizar**   | `chinaQuoteHref(v, returnTo)` en `QuoteButton`                         | `officeQuoteHref(v, returnTo)` en `QuoteButton`                      | **Todos los roles.** Único gate: `quoteReady = await isQuotingReady()` — global y todo-o-nada, no por origen (ver su docblock) |
| **Editar**    | `CatalogVehicleModal` (necesita `getCatalogCategories()` en la página) | `OfficeVehicleModal` + `fetchOfficeVehicleForEdit(id)` on-demand     | `canManage`. `updateVehicle` hace `requireRole('admin','owner')`; `updateOfficeVehicle` hace `checkAdminOrOwner()`             |
| **Eliminar**  | **No existe en la ficha**                                              | `deleteOfficeVehicle(id)` + `useConfirm`, en el accordion «Acciones» | `canManage` **y** el gate del CHECK, abajo                                                                                     |
| Precio inline | `PriceEditor` + `updateVehicle` (dos campos)                           | `PriceEditor` + `updateOfficeVehiclePrice`                           | `canManage`. Se conserva tal cual del drawer                                                                                   |

`returnTo` de «Cotizar» lo da `useCurrentReturnTo()` sobre la URL de la propia
ficha, así que guardar la cotización vuelve **a la ficha**, no al listado —
mismo patrón que el drawer. **Eliminar va en el sidebar y no en la cabecera
fija**, calcando a USA (`DeleteVehicleButton` dentro de la `AccordionSection`
«Acciones»): una acción destructiva no comparte fila con el título.

**China no lleva Eliminar, y es una decisión.** La action existe y está gateada
(`catalog-actions.ts:227`, `requireRole('admin','owner')`), pero **ninguna
superficie del origen China la ofrece hoy** — ni la card ni el drawer. Borrar un
modelo hace `SET NULL` en `quotes.catalog_vehicle_id` de **todas** sus
cotizaciones históricas (`remote_schema.sql:8830`) y borra su bucket de ficha
técnica sin refcount. Estrenar la acción más destructiva del origen en su
superficie más nueva y menos probada es exactamente el orden equivocado.

#### Una unidad de Oficina en `status = 'sold'`

Desde ayer eso lo escribe `convert_quote_to_sale`
(`20260829010000_convert_quote_to_sale.sql`), no sólo el editor a mano.

- **Cotizar: habilitado, con un aviso.** Bloquearlo sería frenar sobre un
  **espejo**: la entrada del 2026-08-29 §2 ya cerró que la fuente de verdad de
  «vendido» es la cotización y `office_vehicles.status` sólo la refleja. Además
  el repo ya tomó esta decisión en el selector del cotizador: «No filtra por
  `status`: se puede cotizar un vehículo reservado, y ver el estado ahí mismo es
  justamente lo útil» (`office-vehicles.client.ts:16-26`). Y el freno real ya
  está donde corresponde: `convert_quote_to_sale` levanta _«Este vehículo ya
  figura vendido en el catálogo»_ (5c). Cotizar un vendido es legítimo —rehacer
  números, dejar una preventa por si la venta se cae—; **convertirla** en venta
  no. Bajo el botón, una línea: «Este vehículo figura vendido en el catálogo.»
- **Editar: sí.** Es justamente donde se corrige un `sold` mal puesto, y es lo
  que la entrada del 2026-08-29 §5 ya dejó anotado como la salida asimétrica
  («eso lo corrige el admin desde el editor de catálogo, que es donde ese campo
  siempre se editó»).
- **Precio inline: sí**, sin ceremonia. `price_usd` es el precio de vitrina;
  `sold_price_usd` es otro campo. Cambiar uno no cambia lo vendido.
- **Eliminar: deshabilitado, con motivo.** Y no por gusto: **hoy falla en la
  base**. `quotes.office_vehicle_id` es `ON DELETE SET NULL`
  (`remote_schema.sql:8845`), y ese `SET NULL` re-evalúa el CHECK
  `quotes_final_requires_vehicle` (`:6394`), que exige que una `kind='final'` de
  `import_source='office'` tenga `office_vehicle_id NOT NULL`. Una unidad
  vendida por la RPC tiene por definición una cotización así, de modo que el
  `DELETE` aborta con un `23514` y `deleteOfficeVehicle` lo devuelve crudo, en
  inglés (`office-actions.ts:350-353`). Ofrecer un botón que siempre falla con
  un error de Postgres es peor que no ofrecerlo.

  **Gate exacto**: `EXISTS (SELECT 1 FROM quotes WHERE office_vehicle_id = $1 AND kind = 'final')`,
  **sin** filtrar por `status`. Y ahí está la diferencia deliberada con
  `getSoldVehicleInfo`, que sí exige `status='active'`
  (`sold-vehicles.ts:60-61`): una `final` invalidada **ya no es una venta** —para
  el chip «Vendido» no cuenta— pero **sigue teniendo la FK**, así que sigue
  rompiendo el `DELETE`. Son dos preguntas distintas y por eso son dos consultas
  distintas. Motivo del tooltip: «Este vehículo tiene una cotización final; no se
  puede eliminar.»

  **Esta trampa ya existe hoy en el drawer**, que ofrece Eliminar sin ese
  gate. (Corrección: la card, `office-vehicle-card.tsx`, no tiene ningún
  Eliminar — se le quitaron los botones de acción en un encargo previo y las
  acciones viven en el drawer; una versión anterior de esta entrada decía lo
  contrario.) El diseño la corrige donde vive el botón compartido —el
  drawer— y en `deleteOfficeVehicle`, no sólo en la ficha nueva (ver el plan,
  paso 8).

### 4 · El tag de origen en las tres fichas, incluida la de USA

`OriginTag` (`components/ui/origin-tag.tsx`) ya existe y los tres drawers lo
pasan como `headerExtra` del `Drawer`. Una página no tiene `headerExtra`, pero
la cabecera fija de USA ya tiene el lugar: la fila de badges sobre el `<h1>`
(`vehiculos/[id]/page.tsx:187-189`), que hoy contiene sólo `Lote {vehicle.lot}`.

**El tag va en esa misma fila, como primer chip, y CONVIVE con el badge de
lote.** No lo reemplaza: dicen cosas distintas. El origen dice de qué inventario
es la ficha —y por lo tanto qué acciones tiene y a qué listado vuelve—; el lote
es el identificador de la unidad en Copart, el número que el asesor lee en voz
alta. Y `vehicles.lot` es NOT NULL (`catalogo/README.md`, «Qué NO es»), así que
el badge de lote nunca está vacío: reemplazarlo perdería información en el 100%
de los casos.

La fila queda, por origen:

- USA: `[USA] [Lote 1234]`
- China: `[China] [<categoría>] [Sin publicar]`
- Oficina: `[Oficina] [<estado comercial>] [Sin publicar]`

El segundo chip es, en cada caso, el identificador secundario propio del origen:
en China la **categoría** es la clasificación por la que se navega el catálogo
—y es dato nuevo, no está en el drawer—; en Oficina es el **estado comercial**,
que el drawer tampoco muestra y que desde ayer escribe la RPC de venta.

**Retoque acotado que arrastra el chip de estado**: `STATUS_LABEL`/`STATUS_CLASS`
viven hoy dentro de `office-vehicle-card.tsx:15-27` y hay que extraerlos a
`catalogo/lib/` para que la ficha no los duplique. Al extraerlos se migran de
`bg-emerald-500/15 text-emerald-600` / `text-amber-600` a las clases del repo:
`available` **sin color** (es el estado por defecto), `reserved` →
`badge badge-copper`, `sold` → `badge badge-pine`, `withdrawn` →
`badge badge-rust`. No es cosmética: `emerald-600`/`amber-600` son colores de
Tailwind literales, no tokens del tema, y como **color de texto** son
exactamente lo que la regla `-ink` de `CLAUDE.md` señala como bug —no conmutan
con el tema y se caen por debajo de 4.5:1 en oscuro. Mapea limpio al semántico
(4 valores con un default claro), que es el alcance que esa misma regla define.

### 5 · Las dos integraciones que rompen algo visible

#### `MarkVisited` — el `kind` tiene que ser el del listado, no uno nuevo

| Ficha   | `kind`           | Quién lo tiene que espejar                                      |
| ------- | ---------------- | --------------------------------------------------------------- |
| USA     | `vehicle`        | ya, `vehiculos/[id]/page.tsx:180`                               |
| China   | `catalog-china`  | `china-catalog-client.tsx:160` (`at`) y `:170` (`markVisited`)  |
| Oficina | `catalog-office` | `office-catalog-client.tsx:138` (`at`) y `:147` (`markVisited`) |

Los tres valores **ya están** en la unión `VisitedKind`
(`lib/visited-store.ts:24-32`): no hay que tocar el store. Y la trampa tiene una
forma específica que conviene nombrar: un `kind` **inventado**
(`'office-vehicle'`, `'catalog'`) no compila, porque la unión es cerrada; pero
un `kind` **existente del otro listado** compila perfecto y falla en silencio —
la ficha escribe `catalog-china:{id}`, la card de Oficina lee
`catalog-office:{id}`, y el chip «Visto» que acabamos de arreglar simplemente no
se enciende al volver. El compilador no ayuda ahí; la tabla de arriba, sí.

#### `BackLink` — el `href` es el fallback, y es el que se ve mal si falta

`BackLink` hace `router.back()` cuando hay historial y sólo cae al `href` en
llegada directa, recarga o enlace externo (`components/ui/back-link.tsx`). Ese
caso de borde es justo el que importa acá, porque los tres orígenes viven ahora
bajo `/vehiculos?origen=`:

| Ficha   | `href`                      | `label`              |
| ------- | --------------------------- | -------------------- |
| USA     | `/vehiculos` (sin cambios)  | Inventario           |
| China   | `/vehiculos?origen=china`   | Catálogo China       |
| Oficina | `/vehiculos?origen=oficina` | Vehículos en oficina |

USA no cambia porque `asCatalogOrigin(undefined) === 'usa'`
(`catalogo/types.ts:69-77`): `/vehiculos` **ya es** el listado USA. Los otros dos
sí necesitan el param: sin él, abrir `/vehiculos/china/{id}` desde un WhatsApp y
tocar «volver» aterriza en el inventario de subastas, que es un origen distinto
del que se estaba mirando. Los labels son los mismos títulos que el `PageHeader`
de cada rama de `vehiculos/page.tsx`, para que el enlace diga a dónde va.

Nota sobre el camino feliz: cuando sí hay historial, `router.back()` restaura la
URL de origen entera —filtros de nuqs incluidos— y por lo tanto **reabre el
drawer** si se venía de él (`?ovid=`/`?cvid=` viven en la URL). Es lo que ya hace
USA y se deja igual. Tampoco hace falta la restauración de scroll que `leads`
implementó (`lib/list-scroll-restore.ts`): estos listados son grillas paginadas
de 10-12 ítems, no una lista larga.

### 6 · Permisos y estados no felices

| Caso                                               | Respuesta                                 |
| -------------------------------------------------- | ----------------------------------------- |
| Ficha de Oficina despublicada, deep-link de asesor | **Se muestra**, con dos marcas. Nunca 404 |
| Id que no existe                                   | `notFound()`                              |
| Id de un origen en la ruta de otro                 | `notFound()`, sin redirección cruzada     |
| `status='sold'` sin cotización final, o al revés   | Se muestran **las dos** y no se repara    |

**Despublicada por deep-link: se muestra en lectura, no 404.** Tres razones. (1)
La query ya lo decidió: el docblock de `getOfficeVehicle` dice textual que va
«**sin** filtro `is_active`: un enlace directo a una ficha despublicada debe
seguir abriendo para quien pueda verla» (`office-vehicles.ts:130-134`). (2) Un
404 sería ocultamiento de UI sobre un dato que la base entrega igual: la policy
`"office_vehicles: leer autenticado"` es `USING (true)`, así que el asesor puede
leer esa fila por PostgREST — es el mismo autoengaño contra el que el propio
README advierte para `note`/`min_price_usd`. (3) El caso es real y benigno: el
asesor tiene el link de una ficha que un admin despublicó mientras él negociaba,
y «no existe» sería falso.

Las dos marcas: el chip **«Sin publicar»** en la cabecera —para el asesor es
información **nueva**, porque el listado le pasa `includeInactive: canManage` y
esas cards nunca le llegan— y una línea bajo el CTA: «Este vehículo no está
publicado en el catálogo.» **Cotizar sigue habilitado**, con la asimetría
anotada: el selector del cotizador sí excluye `is_active=false`
(`office-vehicles.client.ts:37`) mientras que `fetchOfficeVehicleById`, que es
quien rehidrata el vínculo, no filtra. El criterio es el que
`fetchCatalogVehicleById` ya deja escrito para China: buscar y ofrecer son
distintos de **seguir un vínculo deliberado**.

**Id de otro origen: 404 seco.** Los tres ids son uuid, así que la ruta no puede
discriminar por forma; pero la query de cada ruta consulta **su** tabla y un id
ajeno no aparece → `null` → `notFound()`. No se intenta adivinar buscando en las
otras dos tablas y redirigiendo: costaría dos lecturas extra en **todos** los
404 legítimos, convertiría cada ficha en un buscador de ids ajenos, y el caso
«tengo un id y no sé de qué origen es» ya tiene dueño — el buscador global
(`features/buscador`).

**Colisión de rutas, que es el reflejo equivocado**: `/vehiculos/china/[id]`
**no** compite con `/vehiculos/[id]` — en el App Router un segmento estático
gana al dinámico. Lo que sí queda es que `/vehiculos/china` **a secas** sigue
entrando por `/vehiculos/[id]` con `id='china'`; hoy eso degrada bien (uuid
inválido → `22P02` → `data` null → `notFound()`), así que no es un bug. Si
molesta, un `redirect('/vehiculos?origen=china')` en un `page.tsx` de ese
segmento lo cierra; va como paso opcional en el plan.

**Las dos fuentes de «vendido» se muestran juntas, y no se reparan.** La ficha
de Oficina es la primera pantalla de la app donde `office_vehicles.status` (el
espejo, que edita el admin a mano) y la cotización `final`+`active` (la fuente,
según la entrada del 2026-08-29 §2) se ven en el mismo lugar. Por eso el
accordion «Venta» lee las dos: el chip de la cabecera pinta `status`; el
accordion pinta la cotización vía
`getSoldVehicleInfo({ vehicleIds: [], officeVehicleIds: [id] })` —que ya está
armado con `.in()` y acepta un solo id sin tocarlo—. Si se contradicen, se dice
cuál es cuál en una línea y **no se escribe nada**: reparar en lectura es
escribir desde un `SELECT`, y la capa de queries no muta (misma entrada, §2).
Poder **ver** la contradicción, que hoy es invisible, es una de las cosas que
esta ficha aporta y el drawer no.

**Dos notas menores, para que no sorprendan**: `updateOfficeVehiclePrice`
devuelve «El vehículo pudo haber sido eliminado. Cerrá el detalle e intentá de
nuevo.» (`office-actions.ts:318-323`) — un texto que asume drawer y que en una
página dice algo raro; se deja como está (la action es compartida) y se anota. Y
tras un borrado exitoso la ficha **no puede quedarse donde está**: hace
`router.replace('/vehiculos?origen=oficina')`, a diferencia del drawer, que sólo
cierra.

### 7 · Qué cambia en los dos drawers

El cambio de forma es el de USA: el `footer` pasa de un `QuoteButton` suelto a
un `<div className="space-y-1.5">` con el `QuoteButton` arriba y, debajo, un
`<Link className="btn btn-secondary w-full justify-center gap-2">` con
`<ExternalLink size={13} /> Ver página completa` (calco de
`vehicle-quick-drawer.tsx:52-67`). Destinos: `/vehiculos/china/{id}` y
`/vehiculos/oficina/{id}`. El enlace **no** lleva `returnTo`: la ficha calcula
el suyo. Tampoco hace falta marcar visitado al salir — `MarkVisited` lo hace del
otro lado, y el listado ya marcó al abrir el drawer.

**Pero hay una diferencia con USA que no se puede copiar sin pensarla**: los dos
drawers de catálogo tienen editor de precio inline y un `requestClose()` que
confirma «tenés cambios sin guardar» (`china-quick-drawer.tsx:57-69`,
`office-quick-drawer.tsx:61-73`). Un `<Link>` en el footer **navega sin pasar
por `requestClose`** y el draft se pierde en silencio. El drawer de USA no tiene
el problema porque no tiene editor inline.

Se decide **interceptar**: `onClick` que, si `dirty`, hace `e.preventDefault()`,
pide el mismo `confirm()` y recién entonces `router.push(href)`. Y es un caso
distinto del que el propio código ya resolvió al revés para el botón Editar
(«Abrir el editor desde acá NO pasa por `requestClose` … Riesgo aceptado»,
`china-quick-drawer.tsx:46-56`): abrir el editor deja el drawer **montado**
debajo, así que el draft sigue vivo y se puede volver a él; navegar a la página
**desmonta** el drawer y el draft se pierde de verdad. La distinción es la misma
que ese comentario usa para justificar la excepción, aplicada en el otro
sentido.

### Plan de implementación

Pasos 1-3 son infraestructura compartida; 4-5 la ficha de Oficina; 6-7 la de
China; 8-9 los retoques de drawers; 10 el retoque de la ficha de USA. Los tres
bloques de UI son independientes entre sí una vez hecho 1-3.

1. **[COMPARTIDO]** Extraer `STATUS_LABEL`/`STATUS_CLASS` de
   `office-vehicle-card.tsx:15-27` a `features/catalogo/lib/office-status.ts`, y
   en el mismo movimiento migrarlos a `badge badge-copper/pine/rust` + sin color
   para `available` (punto 4). Actualizar la card.
2. **[COMPARTIDO]** `features/catalogo/queries/catalog-vehicles.ts`
   (`server-only`) con `getCatalogVehicle(id)`: mismo `SELECT` que
   `fetchCatalogVehicleById`, más el embed de `catalog_categories(name)` y los
   dos de `profiles` para la auditoría, **sin** `.limit(1)` en las imágenes ni
   filtro `is_active`. No reemplaza al fetcher cliente, que sigue sirviendo al
   cotizador.
3. **[COMPARTIDO]** `features/catalogo/queries/catalog-quotes.client.ts` con
   `fetchVehicleQuotesByCatalogLink({ column: 'office_vehicle_id' | 'catalog_vehicle_id', id, page, q })`
   sobre `QUOTE_LINKS_SELECT`, mapeando `vehicle: null`. Y
   `features/catalogo/components/catalog-quotes-tab.tsx`, la lista paginada que
   la consume (`ListSearch` + `SimplePagination`, filas que enlazan a
   `/cotizaciones?quote={id}`).
4. **[OFICINA]** `src/app/(dashboard)/vehiculos/oficina/[id]/page.tsx`, Server
   Component `dynamic = 'force-dynamic'`: `requireProfile()` +
   `getPerspective()` + `getLiveMode()` + `isQuotingReady()`;
   `getOfficeVehicle(id)` → `notFound()` si null;
   `getSoldVehicleInfo({ vehicleIds: [], officeVehicleIds: [id] })`; el `EXISTS`
   de `kind='final'` para el gate de Eliminar, sólo si `canManage`;
   `getOfficeVehicleForEdit(id)` **sólo** si `canManage && !live`.
   `MarkVisited kind="catalog-office"` +
   `BackLink href="/vehiculos?origen=oficina"`.
5. **[OFICINA]** El cliente de acciones,
   `features/catalogo/components/office-vehicle-actions.tsx`: dueño de
   `OfficeVehicleModal`, `useConfirm` y el `router.replace` post-borrado. Reusa
   `fetchOfficeVehicleForEdit` igual que `OfficeCatalogClient:62-77`. El
   `revalidatePath` de las actions ya apunta a `/vehiculos`; agregar la ruta
   nueva donde haga falta.
6. **[CHINA]** `src/app/(dashboard)/vehiculos/china/[id]/page.tsx`, mismo molde:
   `getCatalogVehicle(id)` → `notFound()`, `getCatalogCategories()` para el
   editor, `MarkVisited kind="catalog-china"`,
   `BackLink href="/vehiculos?origen=china"`.
7. **[CHINA]** Cliente de acciones equivalente (`CatalogVehicleModal` + el
   `PriceEditor` de precios). Las tabs Resumen/Fotos/Ficha técnica reusan los
   componentes del drawer tal cual; el único agregado es `custom_fields` en la
   `<dl>` de Resumen.
8. **[DRAWERS]** Gate de Eliminar por cotización `final` (punto 3): la
   comprobación va en `deleteOfficeVehicle` como chequeo previo con mensaje en
   español —la trampa ya existe hoy en el drawer, no sólo en la ficha nueva
   (la card no tiene Eliminar, nunca lo tuvo)— y se refleja en el botón
   deshabilitado de las dos superficies reales: el drawer y la ficha nueva.
9. **[DRAWERS]** Footer con «Ver página completa» en `ChinaQuickDrawer` y
   `OfficeQuickDrawer`, con la intercepción del `dirty` del punto 7.
10. **[USA]** `vehiculos/[id]/page.tsx:187-189`: `<OriginTag source="usa" />`
    como primer chip de la fila, **antes** del badge de lote, sin quitarlo.
11. **[OPCIONAL]** `vehiculos/china/page.tsx` y `vehiculos/oficina/page.tsx` con
    `redirect('/vehiculos?origen=…')`, para que la ruta a medias no caiga en el
    404 del detalle USA.

**Fuera de alcance, anotado**: (a) `office_vehicle_id`/`catalog_vehicle_id` como
filtros del listado de cotizaciones — hoy sólo existe `vehicle_id`
(`quotes-list.ts:69`), así que la tab nueva es el único lugar donde se ven; (b)
`features/share` para fichas de catálogo, que el README de `catalogo` ya lista
como punto de extensión; (c) unificar la asimetría de `note` (interno en
Oficina, visible en China).

## 2026-08-31 — Mapeo carrocería/combustible → tipo fiscal y transporte: por qué vive en las filas y por qué el combustible manda

**Commit**: sin commit todavía — cambios en working tree (migración
`20260901060000_tax_transport_body_fuel_mapping.sql`, seed
`02_catalogos.sql`, `configuracion/lib/tax-transport-resolver.ts` + test).

**Problema**: `catalog_vehicles.body_style`/`fuel_type` (los enums
`catalog_body_style`/`catalog_fuel_type` de la ficha técnica de China,
2026-08-31) no tenían ningún vínculo programático con `tax_vehicle_types` ni
con `transport_rates`. Elegir GA/IVA/ICE y la tarifa de transporte de un
vehículo China seguía siendo 100% manual: un admin abre `TaxModal` o mira
`transport_rates` y decide a ojo qué fila de texto libre (`label`/`category`)
"se parece" al vehículo. Se pidió resolver esto con datos y una regla pura,
sin tocar todavía el cotizador ni la UI de `/configuracion`.

**Por qué el mapeo vive en las filas de los catálogos existentes, y no en una
tabla de mapeo aparte**: `tax_vehicle_types`/`transport_rates` ya son la
fuente editable por admin/owner desde el cotizador (`TaxModal`,
`transport-rates-table.tsx`); una tabla `body_style_tax_mapping` separada
introduciría una segunda fuente de verdad que sincronizar cada vez que se
agrega o reordena un tipo fiscal. Agregando `body_styles`/`fuel_types` como
columnas array **en la misma fila**, el vínculo queda atado al `id` de la
fila, no a su `label`: renombrar "Camioneta / SUV" a "SUV" desde
`/configuracion` no rompe nada, porque lo que matchea `resolveTaxVehicleType`
es el valor del enum guardado en el array, nunca el texto del label. Mismo
razonamiento para `transport_rates.body_styles` sobre `category`.

**Por qué el combustible tiene precedencia sobre la carrocería**: el caso que
lo obliga es la SUV eléctrica. Por carrocería, una SUV cae en "Camioneta /
SUV" (GA 10%). Pero el beneficio fiscal boliviano para vehículos eléctricos
(GA 0%, fila "Vehículo eléctrico") depende del tren motriz, no de la forma de
la carrocería — así que si el combustible del vehículo matchea de forma
inequívoca el `fuel_types` de alguna fila, esa gana **sin mirar** carrocería.
Solo cuando ninguna fila matchea por combustible se cae al criterio de
carrocería. `resolveTransportRate` no tiene este problema (no existe
"transporte eléctrico" como categoría fiscal), así que resuelve solo por
carrocería, dentro de la ruta que le pasa el llamador.

**Por qué "sin match, o con más de uno igual de bueno" siempre es `null`**:
sugerir mal un tipo fiscal es peor que no sugerir nada — un admin corrigiendo
un `null` es un flujo normal; un admin confiando en una sugerencia incorrecta
de GA/IVA/ICE es un error de negocio silencioso. Por eso ambas funciones
filtran `is_active` antes de matchear (una fila desactivada nunca gana aunque
sea el único candidato nominal) y devuelven `null` ante cualquier ambigüedad,
en vez de "el primero" o "el de `sort_order` más bajo".

**Veredicto**: el mapeo es dos columnas array (`tax_vehicle_types.body_styles`/
`fuel_types`, `transport_rates.body_styles`, ambas `DEFAULT '{}'`) + dos
funciones puras en `configuracion/lib/tax-transport-resolver.ts`
(`resolveTaxVehicleType`, `resolveTransportRate`), sin I/O propio — reciben
los arrays que el llamador ya obtuvo (`fetchTaxReference()`/
`fetchTransportRoute()`). La migración es solo schema: no hay backfill de
datos reales de producción, esas filas quedan en `{}` (fuera de la
resolución automática) hasta que una UI futura las cargue. El seed de
desarrollo (`02_catalogos.sql`) sí queda con cobertura completa de las 11
carrocerías en ambos catálogos, incluyendo a propósito los casos límite ya
existentes en el seed (`utv`/`atv` solo alcanzables por la fila fiscal
derogada e inactiva; `camion`/`tracto_camion` solo por la tarifa
"Furgón (descontinuado)" inactiva de la ruta `china`) para que sirvan como
evidencia viva de la regla "fila inactiva nunca gana". Cotizador, UI de
`/configuracion` y `web.vehiculos_china` quedan fuera de esta entrega.

## 2026-09-01 — Superficie pública conectada: marca/modelo en `vehicles`, grants explícitos y las cuatro migraciones que llegaron desde el repo de la web

**Commit**: sin commit todavía al escribir esto — migraciones
`20260902000000_web_marca_modelo.sql`,
`20260902010000_web_vistas_ficha_completa.sql`,
`20260902020000_web_grants_explicitos.sql`,
`20260902030000_web_settings_legal.sql`, seed `08_web_publica.sql`,
`supabase/config.toml`.

**Problema**: el sitio público (`../elimportador-web`) no podía conectarse por
dos razones independientes. Una, el esquema `web` nunca se expuso en PostgREST
— las nueve vistas existían y ningún cliente las veía. Dos, faltaban cuatro
migraciones que el repositorio de la web escribió pero que nunca se aplicaron
acá. **El CRM es el dueño del esquema**: la web lo consume y no lo modifica, así
que las migraciones se copian a este repositorio y se aplican desde acá.

### 1 · Por qué las cuatro migraciones no se copiaron verbatim

Venían escritas contra un estado del esquema que ya había avanzado. Tres
correcciones, ninguna cosmética:

**La vista `web.vehiculos_china` se fusionó, no se reemplazó.** La
`20260902010000` la reescribía con `c.transmission::text`,
`c.body_style::text` y `displacement_cc || ' cc'` — porque en el repositorio de
la web la última versión conocida era la de `20260901000000`, que devolvía NULL
en esos campos. Pero acá ya estaba la `20260901070000`, que los había cableado
con los labels en español (`transmission_type_label`,
`catalog_body_style_label`, `catalog_drivetrain_label`), motor en litros, `km`
solo si `condition = 'used'` y `tipo` con el label de carrocería. Aplicada tal
cual, la migración habría **regresado** la vista: «Otra» → `other`, «Camioneta»
→ `camioneta`, «2.8L» → «2800 cc», y `tipo` a NULL. Y lo habría hecho en
silencio, porque los tipos de columna coinciden y `CREATE OR REPLACE VIEW` no
protesta. Se conservaron las expresiones de la `070000` y la migración quedó
haciendo lo único que de verdad faltaba: agregar `marca` y `modelo` al final.

**Lección que vale más que el caso**: dos repositorios que escriben migraciones
sobre el mismo esquema no pueden confiar en el número de versión para saber qué
hay del otro lado. Antes de traer una migración de la web hay que mirar qué
tocó el CRM desde entonces sobre los mismos objetos. Un `CREATE OR REPLACE VIEW`
que no falla no significa que no haya roto nada.

**El `UPDATE` del backfill no compilaba.** Venía como
`UPDATE public.vehicles v ... FROM LATERAL public.web_partir_nombre_vehiculo(v.name) p`,
que falla con «invalid reference to FROM-clause entry for table "v"»
(SQLSTATE 42P10): en un `UPDATE`, la tabla destino **no** es visible desde la
lista `FROM`, así que `LATERAL` no puede referenciarla. Se resolvió con un
self-join (`FROM public.vehicles src CROSS JOIN LATERAL ...(src.name) WHERE
src.id = v.id`). Nunca se había ejecutado contra una base: de haberse aplicado
directo a producción, habría abortado el `db push` a mitad de camino.

**Se agregó `v_siglas` a `web_partir_nombre_vehiculo`.** La función parte
«2021 TOYOTA RAV4 XLE» en marca y modelo y cierra con `initcap()`. Eso produce
«Bmw», «Gmc», «Byd», «Jac» — mientras `office_vehicles.brand` y
`catalog_vehicles.brand` guardan «BYD» y «JAC» en mayúscula. Como
`web.vehiculos` une los tres orígenes en una sola vista, el filtro por marca
—el primero que usa cualquiera que entra a un catálogo— habría listado «Byd» y
«BYD» como dos marcas distintas. `v_siglas` restaura la mayúscula después del
`initcap`, con el mismo patrón que el `v_dobles` que la función ya traía para
las marcas de dos palabras. Por la misma razón se canoniza
`Mercedes Benz` → `Mercedes-Benz`: los remates escriben la marca de las dos
formas y ambas están en `v_dobles`, así que sin canonizar salían dos facetas
para el mismo fabricante.

**Alcance de la corrección: solo la marca, no el modelo.** El modelo sigue
saliendo con `initcap` («RAV4» → «Rav4», «CR-V» → «Cr-V»), y por eso
`web.vehiculos` muestra `Toyota / Rav4` en origen `usa` y `Toyota / RAV4` en
`oficina`. Es visible y es a propósito: el modelo es texto de presentación, no
una faceta de filtro, y una lista de siglas de modelos no tiene fin. La marca
—que sí es faceta— quedó consistente entre los tres orígenes.

### 2 · Por qué se apagan dos triggers durante el backfill

El `UPDATE` que rellena `brand`/`model` toca **todas** las filas existentes de
`public.vehicles`. Sobre esa tabla hay dos triggers que convierten eso en un
problema:

- `trg_log_vehicles` escribe una fila en `audit_logs` **por vehículo**, con
  `to_jsonb(old)` **y** `to_jsonb(new)` completos. En producción eso es la
  bitácora entera llena de `vehicle_updated` falsos, cada uno con dos copias
  JSON de la fila.
- `trg_vehicles_upd` bumpea `updated_at`. Rellenar una columna derivada no es
  una modificación del vehículo: sin apagarlo, todo el inventario aparece como
  «modificado hoy» en cada pantalla ordenada por esa columna.

Se apagan los dos alrededor del `UPDATE`, mismo patrón que ya usan
`04_crm.sql` y `06_comercial.sql`. `trg_vehicles_public_slug` se deja
**corriendo** a propósito: es no-op cuando `public_slug` ya tiene valor, así que
no puede cambiar una URL pública viva.

### 3 · Grants explícitos por vista: una frontera que falla cerrada

La `20260901000000` cerraba con
`ALTER DEFAULT PRIVILEGES IN SCHEMA web GRANT SELECT ON TABLES TO anon`. Eso
significa que **cualquier tabla o vista que alguien cree en `web` de ahí en más
queda legible desde internet**, sin que nadie lo decida y sin que nada avise:
alcanza con un `create table web.borrador_precios` para depurar algo. La
`20260902020000` lo revoca y otorga `SELECT` vista por vista.

**Costo asumido**: cada vista nueva de `web` necesita su `GRANT` a mano. Si una
vista nueva devuelve «permission denied for view», no es un bug de PostgREST:
falta el grant.

**Sobre la verificación de que `anon` no lee nada fuera de `web`**: la consulta
obvia —`role_table_grants where grantee = 'anon' and table_schema <> 'web'`—
**no puede dar cero filas**, y eso no es un fallo. Devuelve 79 filas, todas de
dos clases inofensivas: los grants de plataforma de Supabase (`storage`,
`realtime`, `supabase_functions` — revocar `storage.objects` rompería los
buckets públicos, o sea las fotos del catálogo) y once vistas de `public` donde
`anon` tiene `REFERENCES`/`TRIGGER`/`TRUNCATE` heredados del
`ALTER DEFAULT PRIVILEGES` que Supabase trae de fábrica, **sin `SELECT`**
(verificado en `relacl`: `anon=Dxtm/postgres`, sin `r` ni `a`). No hay lectura
posible. El control que sí corresponde es el acotado a privilegios que leen o
escriben, y ese da cero:

```sql
select grantee, table_schema, table_name, privilege_type
  from information_schema.role_table_grants
 where grantee = 'anon'
   and table_schema not in ('web','storage','realtime','supabase_functions')
   and privilege_type in ('SELECT','INSERT','UPDATE','DELETE');
```

La `20260902020000` declina barrer todo `public` a propósito, y hace bien: un
`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon` podría romper lo poco que
el CRM sirve sin sesión.

### 4 · Exponer el esquema no lo hace ninguna migración, y `db reset` no alcanza

`[api] schemas = ["public", "graphql_public", "web"]` en
`supabase/config.toml`. **`supabase db reset` no basta**: reinicia los
contenedores pero no regenera la configuración de PostgREST, así que las vistas
quedan aplicadas y el endpoint sigue contestando
`PGRST106 Invalid schema: web`. Hace falta `supabase stop && supabase start`.
En la nube el equivalente es manual: Panel › Settings › API › _Exposed schemas_.

### 5 · El historial de migraciones del proyecto remoto está vacío

`supabase migration list` conecta bien contra `baursalbatwztsaevlef`, y
devuelve las 33 migraciones locales con la columna `remote` **vacía**: la tabla
`supabase_migrations.schema_migrations` del remoto no tiene ni una fila. Como la
línea base `20260824040742_remote_schema.sql` es un dump tomado de ese mismo
proyecto, el esquema remoto casi con seguridad existe — lo que no existe es el
registro de qué se aplicó.

**Consecuencia práctica**: `supabase db push` intentaría aplicar las 33 desde el
dump de 468 KB y fallaría con «already exists». Antes de cualquier push hay que
averiguar con `supabase db diff --linked` qué tiene realmente el remoto y
sincronizar el historial con `supabase migration repair --status applied`. No se
hizo nada de esto todavía: esta entrega es solo local.

## 2026-09-02 — Retirar la feature `usuarios` y plegarla en `configuracion/equipo`

**Commit**: `8a812a2` — "feat: add equipo management components and
functionality".

**Problema**: `usuarios` (`/usuarios`) era una feature standalone —
listado de personas, roles, bloqueo, reasignación de asesores— sin barrel
raíz ni consumidores ajenos (nada fuera de su propia ruta la importaba). Su
forma real —una ruta propia con gate propio y estado propio (búsqueda,
filtro, drawer)— ya era idéntica a la de `flujos`/`roles`, que en el mismo
rediseño (`986afb5`, `4426948`) pasaron a vivir dentro de `configuracion`
como tarjetas del nuevo hub `ConfigHub`, en vez de ser features aparte.

**Qué se cambió**: `src/features/usuarios/` (README, componentes,
`types.ts`) se borró entero. La misma capacidad se reconstruyó como
`src/features/configuracion/components/equipo/` +
`actions/equipo-actions.ts` + `queries/equipo.ts`, montada en la nueva ruta
`/configuracion/equipo` (mismo gate `requireRole('admin', 'owner')` que ya
tenía `/usuarios`). `next.config.ts` agrega un redirect 308 permanente de
`/usuarios` a `/configuracion/equipo`, así que un enlace o marcador viejo
no rompe. `CLAUDE.md` saca la fila `usuarios` de su índice de features y
`configuracion` gana "equipo (roles/bloqueo)" en su descripción.

**Por qué esa opción y no mantener `usuarios` aparte**: el criterio que ya
regía a `flujos`/`roles` — una pantalla que administra un objeto global del
sistema, con estado propio, no necesita ser una feature independiente solo
porque en algún momento lo fue; lo que la hace necesitar ruta y gate
propios es tener estado propio, no ser un dominio de negocio separado de
`configuracion`. Mantener `usuarios` aparte habría dejado dos patrones
distintos para el mismo tipo de pantalla (editor con estado propio,
alcanzable desde una tarjeta) conviviendo sin razón, justo cuando el hub ya
estaba unificando ese patrón para `flujos` y `cotizacion`.

## 2026-09-04 — Esquema de chat interno: cuatro tablas, tres helpers de RLS y dos trampas de Postgres

**Commit**: sin commit todavía. Migración
`supabase/migrations/20260904010000_chat_interno.sql`, aplicada en local con
`migration up` (no `db reset`). Solo capa de datos: sin `queries/`, sin
`actions/`, sin UI y sin sembrar ninguna conversación.

**Problema**: `docs/rediseno-v2/Chat Interno.dc.html` define un chat interno
donde un mensaje puede ser texto, o una ficha de **evento** o de **tarea**. El
frente es grande y el prototipo deja cuatro cosas ambiguas, así que se congela
el esquema antes de construir nada encima.

Lo que **no** se creó, a propósito: `events`, `event_recipients` y el enum
`event_visibility` ya existen con el modelo exacto que el prototipo dibuja
(líneas 611-620), así que un evento creado desde el chat es un INSERT normal
ahí. `tasks.status` reusa `follow_up_status` (`pending`/`completed`/
`cancelled`), que ya es el tipo de `events.status`: el prototipo solo usa
Pendiente/Completado y su CTA "Reabrir" (línea 598) confirma que completado es
reversible. Un `task_status` con los mismos tres literales habría obligado a dos
alias idénticos en `database.ts` y a una unión de dos enums iguales en cualquier
badge compartido entre una tarea y un evento.

### 1 · "Equipo completo" sí necesita una columna: `is_everyone`

El prototipo hardcodea `c.id === 'equipo'` en `visib` (línea 616). **No es un
atajo arbitrario**, y la prueba está en esa misma línea: `logistica` con
**todos** sus miembros marcados da `'selected'`, no `'public'`. Lo que distingue
a equipo no es su nombre sino que **su audiencia ES todo el mundo**, y eso no se
puede recomputar desde las filas de membresía — un grupo que hoy contiene a
todos no es lo mismo que un grupo que _significa_ todos (mañana entra alguien
nuevo).

`chat_conversations.is_everyone boolean NOT NULL DEFAULT false`, con
`CHECK (NOT is_everyone OR kind = 'group')` y un índice único parcial
`WHERE is_everyone`. La regla que habilita, del lado de la app:
`visibility = is_everyone && todosMarcados ? 'public' : 'selected'`.

**Por qué no dejarlo fuera del esquema**: sin la columna el próximo prompt
hardcodea un uuid o busca por `name`. Un booleano con dos constraints es más
barato que cualquiera de esas dos.

### 2 · `tasks.assignee_id` es `NOT NULL`: "Solo yo" apunta al creador

La evidencia decisiva no es `visib` — ese decide **quién VE el evento**, no
**quién HACE la tarea**, y que el caso sin marcados dé
`events.visibility = 'private'` no dice nada del asignado. Es `abrirModal`
(línea 521): el modal abre con **todos los miembros menos el usuario ya
marcados**, así que `asignados.length === 0` es un estado al que se llega
desmarcando a todos a propósito — y ahí la app contesta literalmente `'Solo yo'`
(línea 775), no vacío. La UI ya colapsó la distinción entre "asignado a mí" y
"sin asignar".

`NOT NULL` vuelve el invariante estructural en vez de una convención que la app
tiene que recordar, y `mis tareas` (`assignee_id = auth.uid()`) nunca necesita
un caso especial para NULL. Costo aceptado: un backlog "sin asignar" futuro
necesita un `DROP NOT NULL`.

**Arruga que el prototipo deja abierta**: el modal es multi-select y alimenta
los dos caminos. Para eventos eso es `event_recipients` (N); para tareas hay un
solo responsable, así que "3 personas" en una tarea no tiene dónde ir. Si el
producto lo pide: tabla `task_assignees`, con `assignee_id` como responsable
principal.

### 3 · El título de la ficha vive en `events`/`tasks`, y `chat_messages.body` es NULL

Confirmado, y el CHECK lo vuelve estructural. En el array ya sembrado del
prototipo `fichaTitulo` y `texto` salen del **mismo** `m[2]` (líneas 581 y 594)
y parecen iguales; divergen en el camino de creación: `abrirModal(tipo, texto)`
precarga `modalTexto`, la línea 357 lo bindea a un `<input>` editable, y
`crear()` escribe `modalTexto.trim()` (línea 771) **sin releer `m[2]`**.
Duplicarlo en `body` serían dos fuentes de verdad para el mismo string. Un
comentario junto a la ficha, si alguna vez se quiere, es un segundo mensaje
`kind = 'text'`: el timeline ya los renderiza.

### 4 · La FK circular: manda `chat_messages`, y `tasks.source_message_id` no existe

El pedido original pedía `chat_messages.task_id` **y** `tasks.source_message_id`
a la vez. Manda la primera, por tres razones:

1. **Es la única dirección en la que el CHECK es expresable.** Un CHECK solo ve
   su propia fila; con el link del lado de `tasks` no hay forma de exigir que un
   mensaje `kind = 'task'` tenga tarea.
2. **Es el idioma del repo**: `events` no conoce a `event_recipients`; el lado
   que apunta es el dependiente.
3. Dos FK mutuas obligan a que **ninguna** sea `NOT NULL` (hay que insertar una
   fila primero), así que la versión circular impone _menos_ invariantes y
   cuesta más.

La pregunta inversa se resuelve con el índice **único parcial**
`(task_id) WHERE task_id IS NOT NULL AND deleted_at IS NULL`: una tarea tiene a
lo sumo una ficha de origen, y el `deleted_at` en el predicado evita quemar el
`task_id` para siempre al borrar la ficha. `event_id` **no** lleva único:
`events` preexiste al chat y postear un evento ya existente en un segundo chat
es plausible.

El CHECK resultante (`chat_messages_payload_chk`) es un OR de tres conjunciones,
y **`kind NOT NULL` es dirimente, no higiene**: si fuera nullable, una fila
`(kind NULL, body NULL, event_id poblado)` haría que el segundo disyunto valga
`NULL` y los otros dos `FALSE`, y `NULL OR FALSE OR FALSE = NULL` — **un CHECK
que evalúa a NULL pasa**. Con `NOT NULL`, exactamente un átomo `kind = '...'` es
TRUE y los otros dos FALSE, y `FALSE AND <cualquier cosa>` es FALSE en lógica
trivaluada.

Las dos FK van **`RESTRICT`** y no `SET NULL`: `SET NULL` emite un
`UPDATE ... SET task_id = NULL`, los CHECK **sí** se disparan ahí, y una fila
`kind = 'task'` violaría su propio payload — el `DELETE FROM tasks` abortaría
con un `23514` confuso, sobre _otra_ tabla. `CASCADE` reescribiría la
conversación en silencio. Las dos tablas apuntadas son de borrado suave, así que
un hard delete es una anomalía y debe fallar fuerte.

### 5 · `is_blocked` va en las escrituras, NO en `SELECT`

`share_templates` (el precedente más reciente) lo puso solo en el INSERT. Acá se
aplica el **principio**, no el precedente, y el principio pide las dos cosas:

- **Sí en INSERT, UPDATE y DELETE** — más que el precedente. En
  `share_templates` la única mutación es sobre una fila propia que nadie más
  lee; un bloqueado editando su plantilla no daña a nadie. En chat **toda**
  escritura la observan terceros (editar un mensaje, marcar hecha la tarea de
  otro), que es exactamente lo que `assert_not_blocked()` frena en cada RPC.
- **No en SELECT**, y el primer motivo es dirimente:
  1. **Ya está resuelto una capa más arriba.** `requireProfile()`
     (`features/auth/lib/auth.ts:34`) redirige a `/bloqueado` antes de que
     renderice cualquier página; un bloqueado nunca llega a una pantalla de
     chat. El gate en SELECT sería código muerto.
  2. **Sería inconsistente y además inútil.** Ninguna policy de `SELECT` del
     schema lo lleva (`events: leer`, `vehicles: leer`,
     `contact_companies: leer`). Puesto solo en chat, el bloqueado seguiría
     leyendo leads, vehículos, cotizaciones y la bitácora: la fuga no se cierra,
     se vuelve incoherente. Si el producto quiere "bloqueado = cero acceso", el
     punto es la sesión —donde ya está—, no 60 policies.

Trade-off aceptado: un bloqueado tampoco puede marcar como leído (`last_read_at`
es un UPDATE). Verificado en vivo, y es inocuo porque no debería estar en la app.

### 6 · Tres helpers `SECURITY DEFINER`, y por qué los dos atributos van juntos

| Helper                               | Eje                                                       | Precedente           |
| ------------------------------------ | --------------------------------------------------------- | -------------------- |
| `is_chat_member(uuid)`               | membresía directa; lo usan las 3 tablas de chat           | `is_event_recipient` |
| `is_chat_conversation_creator(uuid)` | rompe el deadlock de la primera fila de membresía         | `is_event_creator`   |
| `can_access_task(uuid)`              | alcanzabilidad: `tasks` no tiene `conversation_id` propio | `can_access_lead`    |

**Por qué `SECURITY DEFINER` + `SET search_path` rompen el 42P17, y por qué son
dos y no uno**: un `LANGUAGE sql STABLE` escalar es justo la forma que el
planner _inlinea_; si lo hiciera, el `chat_conversation_members` del cuerpo se
fusionaría en el árbol de la query llamante y sus policies se expandirían en el
mismo paso de reescritura → recursión real. Dos atributos **independientes**
bloquean el inlining: `prosecdef` y un `proconfig` no nulo (que lo crea el `SET
search_path`). **Quitar cualquiera de los dos re-arma la recursión en silencio**
— por eso el idioma del repo los lleva siempre juntos. Encima el cuerpo corre
como `postgres`, dueño de la tabla y por lo tanto exento de RLS, y por eso
además la lectura es _completa_ (ve las filas de los demás miembros).

**Corolario operativo: nunca poner `FORCE ROW LEVEL SECURITY` en estas cuatro
tablas.** Quita la exención del dueño y la recursión vuelve, pero no como un
42P17 limpio sino como `54001 stack depth limit exceeded`, mucho peor de
diagnosticar.

**`is_chat_conversation_creator` no es cosmético**: sin él, sembrar la primera
fila de membresía es imposible. `is_chat_member` es falso en ese instante, y el
fallback escrito como `EXISTS` inline contra `chat_conversations` **tampoco
funciona**, porque —y esta es la primera de las dos trampas— **la RLS sí se
aplica a las subconsultas que viven dentro de la expresión de una policy**: ese
EXISTS pasaría por `chat_conversations: leer`, que llama a `is_chat_member`,
también falso. Deadlock. Es la misma razón por la que `event_recipients:
insertar` llama a `is_event_creator` en vez de consultar `events` a mano.

### 7 · Las dos trampas de Postgres que el SQL no deja ver

**(a) `INSERT ... RETURNING` exige la policy de SELECT.** Postgres la aplica
como `WITH CHECK` sobre la fila nueva, y `.insert(...).select().single()` —la
única forma de conocer el `id` nuevo— emite exactamente eso. Con
`chat_conversations: leer` puesto solo como `is_chat_member(id)`, crear una
conversación fallaría con 42501 **siempre**: en ese instante no hay ni una fila
de membresía. Por eso la policy lleva `created_by = auth.uid() OR
is_chat_member(id)`, y por eso `chat_conversation_members: leer` lleva además
`is_chat_conversation_creator` (insertando en lote `[yo, otro1, otro2]` con
RETURNING, el snapshot de `is_chat_member` no ve las filas de la propia
sentencia).

**(b) El borrado suave desde `authenticated` está roto por diseño de Postgres.**
Ya documentado en este repo (`PLAN.md`, migraciones `20260828070000` y
`20260902040000`): la policy de SELECT se combina con AND contra la fila
**nueva** de un UPDATE, así que con `deleted_at IS NULL` en el SELECT un
`.update({ deleted_at })` falla siempre con 42501. Enviar la columna con su
único camino de escritura roto sería repetir el error a sabiendas, y a
diferencia de las seis tablas que hoy lo llevan latente, mensajes y tareas **van
a tener** botón de eliminar. Se agregan `delete_chat_message(uuid)` y
`delete_task(uuid)`, calcadas de `delete_event`. `delete_task` borra también la
ficha, que es el mismo invariante que ya expresa el único parcial (una ficha,
una tarea, la misma vida).

_Alternativa descartada_: sacar `deleted_at IS NULL` del SELECT. Evita las RPC
pero deja que un cliente crudo lea lo borrado, y diverge de
`events`/`follow_ups`/`vehicles`.

### 8 · GRANT por columna: cierra una escalada de privilegios real

Primera vez en este repo que se usan privilegios de columna, y no es
preventivo. **La RLS no puede restringir columnas**, y el `ALTER DEFAULT
PRIVILEGES ... GRANT ALL ON TABLES TO authenticated` del schema reparte UPDATE
sobre todas las columnas apenas la tabla existe. La policy de UPDATE de
`chat_conversation_members` fija `member_id` pero **no** `conversation_id`, así
que sin esto:

```sql
update chat_conversation_members set conversation_id = '<cualquiera>' where member_id = auth.uid();
```

pasa el `USING` (es su fila), pasa el `WITH CHECK` (`member_id` no cambió), y la
rama `member_id = auth.uid()` de la policy de SELECT tampoco lo frena → el
usuario se auto-inscribe en cualquier conversación, con lectura retroactiva
completa del historial y permiso para postear. Mismo tipo de agujero, menor
alcance, en las otras tres. El `REVOKE` va primero porque el default privilege
ya concedió; `updated_at` no necesita GRANT porque lo escribe el trigger y los
privilegios de columna se chequean contra las columnas **nombradas** en el
UPDATE.

`authenticated` queda con UPDATE sobre: `last_read_at` (members), `body`
(messages), `title`/`description`/`due_at`/`assignee_id`/`status` (tasks),
`name`/`is_everyone` (conversations).

### 9 · Dos policies defendibles que componían una fuga

`chat_messages: leer` **no** tiene rama admin/owner, a propósito: un directo es
privado. Pero `tasks: leer` sí la tenía en el diseño inicial — y como el
prototipo precarga el título de la tarea con el **texto del mensaje** (`aTarea`,
línea 605), eso habría filtrado el cuerpo de un mensaje directo a todo admin con
un `select title from tasks`. Se quitó: la tarea queda tan privada como el chat
del que salió.

Por el mismo camino, `chat_conversations` UPDATE/DELETE **no** lleva rama
admin/owner porque sería código muerto (la de SELECT se combina con AND y es por
membresía). La regla del prototipo —"el grupo del equipo lo administra dueño o
admin"— se cumple sembrando a admin/owner **como miembros** de ese grupo.

Y `tasks: editar` tiene el **mismo alcance** que su SELECT (incluye
`can_access_task`): si fuera más angosta, cualquier miembro del grupo vería el
CTA "Marcar hecho" de la ficha y se comería un 42501 al tocarlo. Ampliarla es
seguro porque los GRANT de columna ya dejan `created_by` y `deleted_at` fuera de
lo escribible.

### Verificación

41 casos contra Postgres real (`docker exec supabase_db_ip psql`), con
`set_config('request.jwt.claim.sub', ...)` y `SET LOCAL ROLE authenticated`,
todo en una transacción con `ROLLBACK` y savepoints por caso. Miembro, no
miembro y `bloqueado@importadora.bo` del seed; los tres CHECK de payload; el
`RESTRICT`; el único parcial; `is_everyone`; `INSERT ... RETURNING` en las dos
tablas; las cuatro columnas no escribibles; las dos RPC. Explícitamente: leer e
insertar sobre `chat_conversation_members` **no** dispara `42P17` ni `54001`.

### Fuera de alcance, anotado

- **`kind = 'direct'` ⇒ exactamente 2 miembros** y la dedup de directos: no son
  expresables como CHECK. Van en la acción del próximo prompt, idealmente en una
  RPC `create_chat_conversation(kind, name, member_ids[])` que además haga
  atómicas las dos inserciones (hoy son dos llamadas y un fallo entre medio deja
  una conversación huérfana sin miembros).
- **Agregar miembros a un grupo que no creaste**: hoy solo puede el creador —
  `is_chat_member` no alcanza porque las lecturas son retroactivas y un miembro
  de un directo podría meter un tercero y regalarle el historial. Limitación
  honesta de v1; la RPC de arriba es el punto de extensión.
- `docs/rbac/baseline.csv` ya estaba desactualizado; esta migración lo corre
  más. Regenerarlo sigue siendo tarea propia.

## 2026-09-04 — `chat_conversations.is_everyone` quedó sin dueño: gate de rol en vez de seed

Un review de la entrada anterior encontró que `is_everyone` no tenía ningún
control de **quién** podía marcarla. `"chat_conversations: insertar"` y
`"...: editar"` solo exigían `created_by = auth.uid()` y no bloqueado; el
`GRANT UPDATE (name, is_everyone)` metía la bandera en el mismo balde que
`name`; y el único CHECK que la toca (`chat_conversations_everyone_is_group_chk`)
solo exige `kind = 'group'`. Cualquier `authenticated` podía insertar un grupo
propio con `is_everyone = true`, o dar vuelta esa bandera en un grupo que ya
había creado. Como `idx_chat_conversations_everyone` admite una sola fila
`true`, el primer asesor en escribirla se quedaba con el slot **para
siempre** — bloqueando la siembra legítima de "Equipo completo" y, apenas
exista la regla de negocio que ya documenta la columna (`visibility =
is_everyone && todos marcados ? public : selected`), volviendo públicos los
eventos de un grupo que se creía privado.

**Se descartó sembrar la fila** (ni en la migración original ni en el fix).
Se verificó contra `supabase/config.toml` (`[db.seed] sql_paths = [...]`) y
`supabase/seed/01_base.sql` que `supabase db reset` aplica **todas** las
migraciones antes de correr los `seed/*.sql`, y que `01_base.sql` arranca con
`TRUNCATE ... public.profiles CASCADE`. `profiles` está **vacía** en el
instante en que cualquier migración corre, en todo ambiente de
desarrollo/CI de este repo — un `created_by uuid NOT NULL REFERENCES
profiles(id)` fijo no tiene a qué apuntar, y `INSERT ... SELECT id FROM
profiles WHERE role IN ('admin','owner') LIMIT 1` simplemente no inserta
nada. Elegir "el primer admin/owner que exista" en producción habría sido
además una dependencia implícita: ningún otro archivo del repo elige una fila
arbitraria como valor de FK dentro de una migración.

**Se descartaron también**: sacar `is_everyone` del `GRANT UPDATE` (cierra la
escritura por completo, incluso para un admin/owner legítimo que necesite
corregirla después de crear el grupo) y moverla fuera del alcance de
`authenticated` con una RPC dedicada (mismo problema de fondo — nada que
sembrar hoy — y más pesado de lo que el caso pide: una RPC nueva para
escribir un solo booleano cuando RLS ya alcanza).

**Elegido**: `public.get_my_role() = ANY (ARRAY['admin','owner'])` agregado
al `WITH CHECK` de INSERT y UPDATE de `chat_conversations`
(`20260904020000_chat_is_everyone_role_gate.sql`, vía `ALTER POLICY` — no
`DROP` + `CREATE`, para no dejar la policy sin `WITH CHECK` ni un instante
dentro de la transacción). Es el idioma que el repo ya usa (`contact_companies:
insertar/leer`, `catalog_categories: admin/owner gestionar`, `web_settings:
admin/owner gestionar`), pero esos gatean **toda la fila/tabla**; acá hace
falta gatear **una sola columna** de una fila que un no-admin sigue editando
en sus otras columnas (`name`). Por eso no es `get_my_role() = ANY(...) AND
<resto>` sino `(NOT is_everyone OR get_my_role() = ANY(...)) AND <resto>`: el
disyunto solo entra en juego cuando la fila **resultante** tiene `is_everyone
= true`; un asesor común sigue creando/editando sus grupos normales sin
tocarlo.

Se consideró un trigger `BEFORE INSERT OR UPDATE` al estilo
`enforce_final_quote_edit()` (el único precedente del repo de un rol
chequeado dentro de un trigger, comparando OLD/NEW) — de más: no hace falta
diferenciar "cambió" de "no cambió", el invariante "la fila resultante con
`is_everyone = true` la puso un admin/owner" ya vale en cualquier UPDATE.
Menos mecanismo nuevo, mismo resultado.

**Quién y cuándo crea "Equipo completo"**: sigue sin sembrarse. La crea una
acción futura, admin/owner-only (capa de `actions/`, todavía sin construir);
el gate de esta migración es lo que protege el slot único mientras tanto.

**Trade-off aceptado**: sigue sin existir una rama admin/owner para tocar el
grupo de _otro_ creador — consistente con la decisión ya tomada de que
`chat_conversations` UPDATE/DELETE no lleva rama admin (se resuelve
sembrando a admin/owner **como miembros/creador**, no como excepción de
policy). Si dos admins compiten por el slot único, gana el primero: no es un
agujero de seguridad, es una carrera de configuración inicial de un solo uso
— confirmada en la verificación (el segundo intento de un admin distinto dio
`23505`, no `42501`: el gate de rol lo dejó pasar, el índice único lo frenó).

**Verificación**, mismo método que la entrada anterior (transacción +
`set_config('request.jwt.claim.sub', ...)`, savepoints por caso): asesor
bloqueado en INSERT y en UPDATE de `is_everyone = true` (antes pasaban);
asesor creando/editando un grupo normal sin tocar `is_everyone`, sin
regresión; `owner` insertando "Equipo completo" con éxito; segundo `admin`
compitiendo por el slot → `23505`; `owner` editando `name` del grupo sin
tocar `is_everyone` → sigue en `true`, sin regresión; no-miembro en 0 filas;
lectura/inserción sobre `chat_conversation_members` sin `42P17`/`54001`.
`pnpm gen:types` sin diff (las policies no aparecen en los tipos generados);
`pnpm typecheck && pnpm run lint` en verde.

**Resuelto (2026-09-04, ver la entrada "Crear evento/tarea desde el chat"
más abajo)** — quedaba anotado acá sin arreglar (es capa de `actions/`, no
de esquema): `tasks.assignee_id` está en el `GRANT UPDATE` de `tasks`, y
`"tasks: leer"` da acceso por `assignee_id = auth.uid()`. Un miembro del
chat podía reasignar una tarea a alguien de **afuera** de la conversación, y
ese alguien pasaba a leer `tasks.title` — que por el mismo argumento sobre
`aTarea` de la entrada anterior puede ser el texto de un mensaje directo.
Cerrado validando el candidato a `assignee_id` contra la membresía real de
la conversación dentro de `create_chat_task`, el único punto de escritura de
`tasks` que existe hoy.

**Resuelto (2026-09-04, misma entrada más abajo)** — mismo problema, la
tabla hermana `events`, también anotado sin arreglar acá. Un evento creado
desde una conversación con `visibility = 'private'` — el caso "nadie
marcado" de `visib`, líneas 611-620 del prototipo — se posteaba igual como
mensaje `kind = 'event'` en `chat_messages`, pero `"events: leer"` no sabía
nada de membresía al chat: solo miraba `visibility`/`event_recipients`/
`created_by`. El resto de los miembros de la conversación se quedaba con una
ficha `kind = 'event'` cuyo `event_id` no resolvía nada — un mensaje
fantasma sin ficha, no un error. Cerrado, pero no forzando
`event_recipients` a cubrir la membresía (eso hubiera corrompido el
significado de `visibility`) — con un helper `can_access_event`, calco de
`can_access_task`, que da acceso de lectura vía membresía al chat
independiente de `visibility`/`event_recipients`. Detalle completo en la
entrada de abajo.

## 2026-09-04 — `create_chat_conversation` (RPC) + seed local del chat

Cierra el punto de extensión que la propia migración del chat dejó anotado
("agregar miembros a un grupo que no creaste no se puede — el punto de
extensión es una RPC `create_chat_conversation(kind, name, member_ids[])`") y
agrega datos de seed para que los próximos prompts (queries, después UI)
tengan algo real contra qué verificarse.

### Corrección de un comentario incorrecto, y la consecuencia que sí es real

El comentario de cabecera de `20260904020000_chat_is_everyone_role_gate.sql`
afirmaba que "editar `name` sin tocar `is_everyone` no dispara el gate, sea
cual sea su valor previo". Es falso: `WITH CHECK` evalúa la fila **resultante**
completa, no un diff contra `OLD`. Si `is_everyone` ya es `true`, la fila
resultante de **cualquier** `UPDATE` —toque o no `is_everyone`— sigue
teniendo `is_everyone = true`, así que el gate exige admin/owner igual. El
comportamiento de la migración siempre fue el correcto (una vez que "Equipo
completo" existe, nadie no-admin puede tocar esa fila ni para renombrarla);
lo que estaba mal era lo que el comentario decía. Corregido — es un cambio de
comentario puro (nunca ejecutó contra la base, a diferencia del `COMMENT ON
COLUMN` de ese mismo archivo, que no tenía la frase incorrecta), así que no
hizo falta reaplicar nada.

Esa corrección expone una consecuencia real que no estaba escrita en ningún
lado: `"chat_conversations: editar"` tiene `USING (created_by = auth.uid())`,
sin rama admin — decisión ya tomada para **todas** las conversaciones, no
solo `is_everyone` ("sería código muerto... se resuelve sembrando a
admin/owner como miembros"). Si quien creó "Equipo completo" se desactiva o
baja a asesor, esa fila queda **sin nadie que pueda tocarla**, ni siquiera
otro admin/owner actual, porque `USING` exige ser _ese_ `created_by`
específico. **Se acepta como trade-off documentado, no se amplía el
`USING`**: no es un problema nuevo (ya era cierto para cualquier grupo antes
de este archivo), y ampliarlo reabriría una decisión que la migración
anterior cerró explícitamente con el argumento de "código muerto" — alcance
mayor al de un fix de comentario. El modo de falla es operativo, no de
seguridad ("no se puede renombrar", nunca "se puede leer/escribir de más").

### `create_chat_conversation` — `SECURITY INVOKER`, no `DEFINER`

Primera función `INVOKER` explícita del repo (todas las anteriores son
`DEFINER`), y es la decisión central. Las dos inserciones que hace la función
(`chat_conversations`, `chat_conversation_members`) son exactamente las que
el cliente ya podía hacer en dos pasos, con las mismas policies — bajo
`INVOKER` esas policies siguen aplicando adentro de la función, porque
`auth.uid()` se resuelve por sesión, no por quién definió la función:

- `"chat_conversations: insertar"` ya exige `created_by`, el gate de rol de
  `is_everyone` y no bloqueado — los tres se cumplen solos.
- `"chat_conversation_members: insertar"` exige
  `is_chat_conversation_creator(conversation_id)` — cierto para las filas que
  la función siembra, porque el `INSERT` de `chat_conversations` ya
  **commiteó dentro de la misma transacción** cuando corre el segundo
  `INSERT` (dos sentencias plpgsql distintas, no un solo `INSERT ...
RETURNING`). El problema que forzó a escribir
  `is_chat_conversation_creator` en la migración original era puntual de un
  `INSERT ... RETURNING` con snapshot de una sola sentencia — acá no aplica.
- La consulta de dedup de directos lee `chat_conversation_members` de
  **otra** persona, y la policy de SELECT ya lo permite:
  `is_chat_member(conversation_id)` es cierto para cualquier fila de una
  conversación de la que el llamante es miembro, sin importar de quién sea
  la fila.

Si fuera `DEFINER`, correría como `postgres` sin RLS, y ahí sí habría que
repetir a mano `created_by`, el gate de `is_everyone` e `is_blocked` — igual
que `delete_chat_message`/`delete_task`, que son `DEFINER` porque sortean la
trampa del borrado suave (un problema que acá no existe: esto es un
`INSERT`, no un `UPDATE` contra un `SELECT` que se autobloquea). `INVOKER` es
estrictamente menos privilegio para el mismo resultado. Sí se llama
`assert_authenticated()`/`assert_not_blocked()` al empezar — no porque la
seguridad dependa de ellos, sino para fallar rápido con un mensaje claro
antes de gastar trabajo en la consulta de dedup (confirmado en la
verificación: un bloqueado corta ahí, con el mensaje de
`assert_not_blocked()`, antes de tocar ninguna tabla).

### Dedup de directos: advisory lock + devolver el existente, no fallar

`kind = 'direct'` ⇒ exactamente 2 miembros y sin duplicar el par — el
invariante que el propio `COMMENT` de `chat_conversations` declaró no
expresable como `CHECK`. La función toma un `pg_advisory_xact_lock` sobre el
par normalizado (`least`/`greatest` de los dos UUID, vía `hashtextextended`),
liberado solo al terminar la transacción: un segundo intento concurrente
sobre el mismo par espera ahí y, cuando le toca correr, ya encuentra la fila
que sembró el primero. Una colisión de hash entre dos pares distintos en el
peor caso hace esperar a una llamada no relacionada un instante — nunca
produce un dato incorrecto, porque tras tomar el lock la función igual
vuelve a consultar la existencia real.

**Si el directo ya existe, se devuelve tal cual — no es un error.** Mismo
idioma que `create_lead` (que ante un teléfono duplicado devuelve el lead
existente). Obligar al cliente a pre-chequear antes de llamar a una RPC
"atómica" derrota el propósito de tenerla, y un segundo click en "escribirle
a Diego" es un flujo normal de UI. Verificado con el par Miguel↔Sofía ya
sembrado por `09_chat.sql`: la función devuelve el mismo `id` en los dos
sentidos del par, sin crear una fila nueva.

### "Equipo completo": la misma RPC, no una segunda función

`p_is_everyone boolean DEFAULT false` en vez de una función aparte: es la
misma operación (insertar `chat_conversations` + sembrar membresía) con una
bandera de más, no un flujo distinto — dos funciones casi idénticas para el
mismo par de tablas es duplicar lógica que puede divergir. El gate de rol no
necesita código nuevo: bajo `INVOKER`, la policy de INSERT ya lo exige.

El `23505` crudo del índice único parcial no llega al cliente: un
pre-chequeo (`exists (select 1 from chat_conversations where is_everyone)`)
antes del `INSERT`, más el `INSERT` envuelto en `exception when
unique_violation` como red de seguridad ante la carrera entre ambos —
mismo `errcode` que ya usan `contact_categories`/`lead_tags` para que un
mapeo por código en el cliente siga funcionando.

**Interacción notada en la verificación, no un bug**: el pre-chequeo de slot
no mira el rol de quien llama. Con el slot ya tomado (como queda tras el
seed), un asesor que intenta `is_everyone = true` recibe el mensaje de "ya
existe", no el 42501 del gate de rol — ambos motivos de rechazo son ciertos
a la vez, y el pre-chequeo simplemente corre primero. Se aisló el gate de rol
liberando el slot dentro de la misma transacción de verificación (y
restaurándolo después): con el slot libre, el asesor sigue en 42501 y el
owner puede recrearlo — confirma que el gate de rol es real e independiente
del pre-chequeo, no que el pre-chequeo lo esté encubriendo.

### Seed: archivo nuevo `09_chat.sql`, no uno existente

`supabase/config.toml`/`supabase/seed/README.md` documentan "un archivo por
área de dominio" (04 = CRM, 05 = logística, 06 = comercial, 07 = actividad…)
— nada se pliega en un dominio existente solo por referenciar `profiles`
(todos lo hacen). Chat es un área nueva, y como los mensajes `kind = event`
apuntan a `events` reales, tiene que correr después de `07_actividad.sql` —
de ahí `09`, al final de `sql_paths`. UUIDs deterministas con prefijo propio
(`17...` conversaciones, `19...` tareas, `18...` mensajes — mismo criterio
que `03_inventario.sql` documenta: nada de `uuid_generate_v4()` en filas que
otras filas referencian). El seed corre como `postgres`, dueño de las 4
tablas y exento de RLS (ninguna lleva `FORCE ROW LEVEL SECURITY`, a
propósito, según ya documentó `20260904010000`), así que no hizo falta pasar
por la RPC para sembrar membresía de grupos ajenos al "creador" de cada fila.

Contenido: "Equipo completo" con los 9 perfiles (incluido el bloqueado, que
era parte del equipo antes de bloquearse); dos grupos de área con
subconjunto de miembros (Comercial, Logística); tres directos, uno de ellos
(Miguel↔Sofía) sembrado a propósito para ejercitar la dedup de la RPC contra
una fila que ya existe; 4 tareas (dos "Solo yo", dos sin mensaje de origen —
válido según el propio `COMMENT` de `tasks`); mensajes de los tres `kind`
(`event` contra eventos reales de `07_actividad.sql`, `task` contra las
tareas de este archivo); y `last_read_at` desparejo por miembro (`NULL`,
lecturas parciales en distintos puntos, y al día) para que los no-leídos del
próximo prompt tengan algo real que contar.

### Verificación

`supabase db reset` completo (44 migraciones + los 9 seeds) corrió limpio de
punta a punta. Contra Postgres real, mismo método que las rondas anteriores:
grupo nuevo atómico con el creador incluido aunque no esté en
`member_ids`; bloqueado cortado por `assert_not_blocked()`; gate de rol de
`is_everyone` aislado y confirmado (42501 con el slot libre, éxito para
owner); `23505` amigable con el slot tomado; dedup del par Miguel↔Sofía en
los dos sentidos, sin fila nueva; directo nuevo entre un par sin historia.
`pnpm gen:types` con diff mínimo (solo `create_chat_conversation` en
`Functions`); `pnpm typecheck && pnpm run lint` en verde.

## 2026-09-04 — Capa de lectura del chat: vista `chat_conversation_summaries` (no RPC, no N queries) + dos correcciones a `create_chat_conversation`

Primer prompt de `src/features/chat/` (antes solo existía el esquema): listar
"mis conversaciones" con preview y no-leídos, y paginar los mensajes de una
conversación con las fichas de evento/tarea resueltas. Solo lectura — sin
`actions/`, sin `*.client.ts`, sin realtime, sin UI.

### Por qué una vista `security_invoker`, no una RPC ni N queries por conversación

El no-leído por conversación compara `chat_messages.created_at` contra el
`last_read_at` **de ese miembro en esa conversación** — un corte que difiere
fila a fila, y que el query builder de Supabase no arma en una sola llamada.
Se consideraron tres formas:

- **N queries** (una por conversación, cada una con su propio `.gt()`):
  funciona, pero son N round-trips por carga de sidebar para algo trivial en
  SQL.
- **RPC**: mismo resultado, pero no se compone con `.select()`/`.order()` del
  lado cliente como una tabla/vista.
- **Vista `WITH (security_invoker = true)`**: la elegida. Es el mismo molde
  que ya adoptó `leads_safe`
  (`20260828050000_follow_up_preview_por_lector.sql`) para el mismo problema
  de fondo — "dato de seguimiento que depende de quién lee" — después de que
  la primera versión (un trigger `SECURITY DEFINER` copiando el resumen a una
  columna) filtrara datos privados entre leads. `security_invoker = true`
  hace correr TODA la vista, subqueries incluidas, con la RLS y los
  privilegios de quien consulta; `auth.uid()` adentro de la vista resuelve al
  usuario real de la sesión, no al dueño de la vista.

**Por qué esto NO es el caso de "acotar una query de seguimiento a los ids de
una página ya paginada"** (la regla que documenta `CLAUDE.md`, con el
incidente real de `logistica` detrás): esa regla es para un query de
seguimiento sobre una PÁGINA de filas ya acotada. "Mis conversaciones" no
tiene página — es el conjunto completo donde el usuario es miembro, ya
acotado por la propia RLS de `chat_conversations` (unas pocas decenas de
filas como mucho). Es la excepción que la misma sección de `CLAUDE.md`
nombra: una vista pre-agregada se consulta entera. `chat_conversation_summaries`
(`20260904040000_chat_conversation_summaries.sql`) hace exactamente eso —
`LEFT JOIN LATERAL` correlacionados para el nombre del otro miembro (solo
directos), el último mensaje y el conteo de no-leídos, sin índices nuevos
(`idx_chat_messages_conversation` e `idx_chat_conversation_members_unq`, ya
existentes, cubren las tres subqueries).

**Contraste dentro del mismo prompt** — la query de mensajes de una
conversación (`getChatMessages`, `src/features/chat/queries/chat-messages.ts`)
sí pagina, y para resolver las fichas de evento/tarea de esa página usa
`.in('id', eventIds)`/`.in('id', taskIds)` con los ids sacados de las filas
ya traídas — ahí sí aplica la regla de CLAUDE.md, mismo idioma que
`logistica/queries/operations-board.ts` con `vehicleIds`/`leadIds`. Dos
problemas con la misma forma superficial ("necesito datos de otra tabla para
estas filas"), resueltos distinto porque uno es agregado-sin-cota-natural y
el otro es fan-out-por-página. La paginación de mensajes usa cursor por
`created_at` (`beforeCreatedAt`), no `range()` por offset como
`notificaciones`: un chat recibe mensajes nuevos todo el tiempo y el offset
se corre bajo los pies de la paginación.

### Dos correcciones a `20260904030000_create_chat_conversation_rpc.sql`, destapadas al releerlo antes de construir encima

**El pre-chequeo de slot de `is_everyone` no era una red de carrera — era el
camino rutinario, y por eso sobraba.** La entrada anterior de este documento
("Interacción notada en la verificación, no un bug") ya había notado que el
pre-chequeo no mira el rol de quien llama; releyéndolo para este prompt
apareció el problema de fondo: bajo `SECURITY INVOKER`, ese
`exists (select 1 from chat_conversations where is_everyone)` pasa por
`"chat_conversations: leer"` (`created_by = auth.uid() OR
is_chat_member(id)`) — un admin que no creó "Equipo completo" ni es miembro
de ese grupo (el caso más común, no una carrera) no ve esa fila, así que el
pre-chequeo daba `false` y el `INSERT` seguía igual hasta el
`unique_violation` de todos modos. El pre-chequeo no evitaba nada en el caso
rutinario — era el `exception when unique_violation` el que realmente
traducía el error, siempre. Se eliminó el bloque del pre-chequeo y se
reescribió el comentario que lo explicaba mal; el comportamiento observado no
cambia (mismo mensaje, mismo `errcode 23505`), solo se saca una consulta
redundante y una lectura equivocada del código.

**`p_is_everyone = true` con `p_kind = 'direct'` no se validaba.** Llegaba
directo al `INSERT` y se comía el `23514` crudo del `CHECK`
`chat_conversations_everyone_is_group_chk`. Se agregó una guarda temprana con
mensaje propio, mismo criterio que el resto de la función (`kind` inválido,
"Un grupo necesita nombre", etc.).

Migración sin commitear todavía → las dos correcciones se editaron en el
archivo existente, no se apilaron como migración correctiva aparte.

### Verificación

`supabase db reset` completo (45 migraciones + los 9 seeds) corrió limpio.
`pnpm gen:types` recogió la vista nueva; alias `ChatConversationSummary` en
`database.ts` (sección `Vista chat_conversation_summaries`, junto a
`LeadSafe`/`QuotePickerRow`) narrowea a mano las columnas que la vista
garantiza no-null (`id`, `kind`, `created_by`, `created_at`,
`last_activity_at`, `unread_count`) — el generador las marca nullable porque
es una vista, mismo patrón que `LeadSafe`.

Contra Postgres real: dos rutas de API descartables (`src/app/api/
debug-chat-verify/{login,conversations,messages}`, borradas al terminar, con
una entrada temporal en `PUBLIC_PATHS` de `src/lib/supabase/session.ts`
revertida en el mismo paso) llamaron a `getChatConversations()`/
`getChatMessages()` tal cual quedaron escritas, logueadas como los 9 usuarios
reales del seed. Los 9 no-leídos de "Equipo completo" y los 4+3 de
"Comercial"/"Logística" coinciden exactamente con el cálculo a mano contra
`09_chat.sql` — incluidos los dos casos límite: `last_read_at NULL` (nunca
abrió) da el total de mensajes ajenos, no error ni 0; `last_read_at` "al día"
da 0, no el total. `getChatMessages` sobre la conversación "Logística" como
Miguel (no-miembro) devuelve `{ messages: [] }` — vacío, no error — mientras
que como Andrea (miembro real) devuelve los mensajes con la ficha de tarea
resuelta (`assignee_name` incluido): confirma que la RLS filtra en la propia
query, no que el código la filtre después. `pnpm typecheck && pnpm run lint
&& pnpm test && pnpm build` en verde.

## 2026-09-04 — Capa de escritura del chat: `actions/` + `chat_conversation_summaries` deja de mostrar conversaciones fantasma

`src/features/chat/actions/` (`conversation-actions.ts`: `createConversation`,
`markConversationRead`; `message-actions.ts`: `sendTextMessage`,
`editMessage`, `deleteMessage`). Sin crear eventos/tareas desde el chat, sin
realtime, sin UI.

### El fix: `chat_conversation_summaries` exige membresía real, no solo la rama `created_by` de la RLS

Releer la capa de lectura antes de escribir sobre ella destapó una fila
fantasma real, no hipotética. `"chat_conversations: leer"`
(`created_by = auth.uid() OR is_chat_member(id)`) tiene la rama `created_by`
por una razón concreta y ya documentada en `20260904010000`: Postgres aplica
la policy de SELECT como `WITH CHECK` sobre la fila que devuelve un
`INSERT ... RETURNING`, y en el instante del primer `INSERT` de
`create_chat_conversation` (antes de que el segundo `INSERT` siembre
membresía — son dos sentencias plpgsql separadas) todavía no existe ninguna
fila de `chat_conversation_members`; sin esa rama, ese `RETURNING` fallaría
con `42501` siempre. Esa rama es necesaria y no se toca.

El problema es que sigue valiendo **para siempre**, no solo en el instante de
la creación. `"chat_conversation_members: eliminar"` ya permite
`member_id = auth.uid()` sin excepción para el creador — cualquier miembro
puede salir de una conversación (todavía no hay una action de "salir", pero
la RLS ya lo habilita). El día que exista: el creador que se va deja una
fila de `chat_conversations` visible para él por la rama `created_by`, pero
vacía para siempre — `"chat_messages: leer"` exige `is_chat_member`, que ya
es `false`, así que el resto de las lecturas de esa conversación no
encuentran nada. Una fila fantasma en el sidebar, sin forma de que
desaparezca.

**Tres opciones, una elegida:**

- Impedir que el creador se salga — descartada: forzaría una restricción de
  producto real (nadie puede dejar un grupo que creó, nunca) para tapar un
  bug de visualización, revirtiendo una decisión que
  `"chat_conversation_members: eliminar"` ya tomó deliberadamente al incluir
  al creador en `member_id = auth.uid()`.
- Filtrar en `getChatConversations` (TS) — descartada: exigiría una segunda
  consulta o repetir en TS un chequeo trivial en SQL, cuando la vista existe
  precisamente para centralizar la personalización por `auth.uid()`.
- **Filtrar en la vista (elegida).** La vista ya traía un
  `LEFT JOIN LATERAL` (`my_membership`) para leer el `last_read_at` propio.
  Migración `20260904050000_chat_conversation_summaries_require_membership.sql`:
  `CREATE OR REPLACE VIEW` con el mismo cuerpo y un solo cambio real
  (`LEFT JOIN` → `JOIN` en ese bloque) — sin fila de membresía propia, la
  conversación entera desaparece del resultado. Sin subquery nueva, sin
  columna nueva, sin re-`GRANT` (mismo oid, `CREATE OR REPLACE VIEW`
  conserva los privilegios). `pnpm gen:types` sin diff de columnas
  (esperado: el `SELECT` no cambió, solo el tipo de join).

Verificado contra Postgres real simulando la fuga: con `docker exec
supabase_db_ip psql` + savepoint, se borró a mano la fila de membresía de
`admin@importadora.bo` en "Comercial" (de la que es creador) — simula la
action de "salir" que todavía no existe — y `chat_conversation_summaries`
consultada como ese usuario (`SET LOCAL request.jwt.claims`) devolvió 0
filas para esa conversación. Antes de este fix, con `LEFT JOIN`, seguiría
apareciendo. `ROLLBACK TO SAVEPOINT` restauró el seed intacto.

### Mensajes de error: reusar lo que el RPC ya devuelve, no remapear

Confirmado contra `contactos`/`agenda`/`perfil`: no hay un helper compartido
en el repo para traducir errores de Postgres — siempre inline, y el patrón ya
establecido para una acción que llama a un RPC es devolver `error.message`
tal cual, sin reescribirlo (`agenda/actions.ts#deleteEvent` con
`delete_event` es el precedente exacto). Funciona acá porque los `RAISE
EXCEPTION` del chat ya son texto en español: `assert_authenticated()`/
`assert_not_blocked()` (`20260824040742_remote_schema.sql`) usan
`'No autenticado.'`/`'Tu cuenta está bloqueada. Contacta al administrador.'`
con `errcode 42501` explícito, y `delete_chat_message`/`create_chat_conversation`
tienen los suyos propios (sin errcode → `P0001`, también en español). Por
eso `deleteMessage` y la mayoría de `createConversation` son un simple
`if (error) return { error: error.message }`.

Dos excepciones puntuales, donde SÍ hace falta traducir:

- **`createConversation` con `is_everyone = true` de un no-admin/owner.** El
  RPC es `SECURITY INVOKER` y no pre-chequea el rol — se apoya en el `WITH
CHECK` de `"chat_conversations: insertar"` (`20260904020000`). Ese `WITH
CHECK` no es un `RAISE` con mensaje propio, es RLS pura: el error crudo es
  el genérico de Postgres ("new row violates row-level security policy...").
  Una vez que `assert_not_blocked()` ya pasó adentro del RPC, un `42501` en
  este punto solo puede ser el gate de rol — se traduce a `'Solo un admin o
dueño puede crear la conversación de Equipo completo.'`. Verificado con
  `asesor3@importadora.bo` (advisor): mensaje legible, no el texto crudo de
  RLS.
- **`sendTextMessage`/`markConversationRead` para no-miembros o usuarios
  bloqueados.** A diferencia de las RPC, un `.insert()`/`.update()` directo
  contra `chat_messages`/`chat_conversation_members` no pasa por
  `assert_not_blocked()` — el `NOT COALESCE(is_blocked, ...)` vive en el
  propio `WITH CHECK` de la policy, así que un bloqueado que intenta escribir
  también recibe el genérico de RLS, no un mensaje propio. Estas dos actions
  llaman a `getCurrentProfile()` (`@/features/auth/lib/auth`, ya existe,
  cacheado por request — reuso, no un helper nuevo) y chequean `is_blocked`
  **antes** de tocar la tabla, devolviendo el mismo texto exacto que
  `assert_not_blocked()` para que el mensaje sea idéntico venga de donde
  venga. El caso "no sos miembro" (o conversación inexistente — son
  indistinguibles bajo RLS, y está bien que lo sean: distinguirlos revelaría
  si un id existe) sí llega como `42501` real desde el `INSERT`, y ahí se
  mapea después de intentarlo, no antes — no hay forma barata de
  pre-chequear membresía sin una consulta extra, y el `INSERT` ya la
  resuelve gratis.

`markConversationRead` tiene una particularidad: un no-miembro no dispara
RLS en un `UPDATE` (el `WHERE` simplemente no matchea ninguna fila bajo
`USING (member_id = auth.uid())`), así que Supabase no lo reporta como
`error` — hace falta encadenar `.select('conversation_id').maybeSingle()` y
chequear `data == null` a mano para dar el mismo mensaje que
`sendTextMessage`.

### Confirmado en vivo: el `GRANT` de columna hace lo que dice

`markConversationRead`/`editMessage` solo pueden escribir `last_read_at`/
`body` respectivamente (`GRANT UPDATE (columna)`, sección 10 de
`20260904010000`). Se probó explícitamente, fuera de las actions: un
`.update({ last_read_at: ..., member_id: ... })` contra
`chat_conversation_members` (con `last_read_at` legítimo y `member_id` fuera
del `GRANT`) devuelve `42501 permission denied for table
chat_conversation_members` — Postgres rechaza el `UPDATE` completo por
nombrar una columna no concedida, sin importar que el valor de la columna sí
concedida fuera válido.

### Verificación

Mismo método que la capa de lectura: rutas descartables bajo
`src/app/api/debug-chat-verify/` (mismo ajuste temporal a `PUBLIC_PATHS`,
revertido después), sesión real de los usuarios del seed. Contra Postgres
real: enviar mensaje de `owner` a "Equipo completo" subió el no-leído de
`admin2@importadora.bo` (al día) de 0 a 1; marcarlo leído lo devolvió a 0 —
chequeo antes/después, no solo el estado final. `asesor1@importadora.bo`
(no-miembro de "Logística") recibió el mensaje de no-miembro al intentar
escribir o marcar leído ahí; `bloqueado@importadora.bo` (sí miembro de
"Equipo completo") recibió el mensaje de bloqueado en los dos mismos casos.
Editar el propio mensaje cambió el `body`; un miembro ajeno editando el
mensaje de otro recibió "no te pertenece". Borrar el propio mensaje lo sacó
de `getChatMessages` (borrado suave). `createConversation` con el par
Miguel↔Sofía (ya sembrado) devolvió el id existente, no uno nuevo. La fuga de
conversación fantasma se verificó y cerró como se describe arriba. `pnpm
typecheck && pnpm run lint && pnpm test && pnpm build` en verde.

## 2026-09-04 — Crear evento/tarea desde el chat: la regla `visib`, `can_access_event` en vez de forzar recipients, y por qué las RPC recalculan `visibility` en SQL

Última pieza de la capa de datos del chat: `create_chat_event`/
`create_chat_task` (migración
`20260904060000_chat_create_event_task_rpcs.sql`), un mensaje `kind =
'event'`/`'task'` que además crea la fila real. Cierra las dos restricciones
que quedaban anotadas como pendientes más arriba en este documento — ver
esas dos entradas, ya editadas a "resuelto" apuntando acá.

### La regla `visib` → función pura, y por qué la RPC no la llama

`src/features/chat/lib/event-visibility.ts#resolveChatEventVisibility` es la
traducción testeada de `visib` (prototipo, líneas 609-620) tal como ya
quedó documentada en el COMMENT de `chat_conversations.is_everyone`:
`is_everyone && todos marcados ? 'public' : seleccionados === 0 ? 'private'
: 'selected'`. El prototipo usa un umbral difuso
(`seleccionados >= miembros.length - 1`) y un id de conversación hardcodeado
(`c.id === 'equipo'`); la función implementa la generalización que el
esquema ya había adoptado (`is_everyone` + cobertura EXACTA de miembros), no
el prototipo al pie de la letra. Ocho casos en su `.test.ts`, el que importa
de verdad: **"Logística" (no `is_everyone`) con TODOS sus miembros
marcados da `selected`, no `public`** — si la regla fuera solo "¿están
todos marcados?" sin mirar `is_everyone`, este caso daría `public` y la
columna no tendría razón de ser. Verificado además contra Postgres real
(no solo el test unitario): el mismo escenario contra la conversación
"Logística" sembrada dio `visibility = 'selected'` con `event_recipients`
poblada, mientras que "Equipo completo" con todos marcados dio `'public'`
sin `event_recipients`.

**La RPC no llama a esta función — no puede (SQL no invoca TS) y, más de
fondo, no debe confiar en un `visibility` que mandara el cliente.** Ambas
RPC están expuestas vía PostgREST y son invocables directo por cualquier
cliente autenticado con `supabase.rpc(...)`; pasar por la Server Action de
Next.js es una conveniencia, no una barrera de seguridad. Si
`create_chat_event` aceptara `p_visibility` como parámetro, cualquier
conversación de 2 personas podría declararse `'public'` y quedar visible
para todos los asesores de la organización — una escalación de privilegio
real, porque `'public'` en `"events: leer"` no depende de `created_by` ni de
`event_recipients`. Por eso la RPC recalcula la MISMA forma en SQL a partir
de `is_everyone` real (leído de `chat_conversations`) y la cobertura real de
`p_selected_member_ids` contra la membresía real de la conversación —
nunca de un valor que el llamante afirme. El bloque SQL está escrito para
poder compararse a ojo contra la función TS (mismo shape, comentario
cruzado en el archivo de la migración) si alguna de las dos cambia. La
función pura queda como el origen de verdad testeado de la FORMA de la
regla y el punto de partida para que la UI del próximo prompt la use como
preview (mismo rol que `EVENT_VISIBILITY_TREATMENT` en `agenda/lib/` para
las etiquetas) — no se le buscó un consumidor artificial en este prompt
solo para justificarla.

### `can_access_event`: la cuarta opción, no las tres que proponía el prompt

Forzar que `event_recipients` cubra siempre a los miembros de la
conversación, prohibir crear un evento `private`/parcial desde un grupo, o
aceptar el estado vacío tal cual — las tres se descartaron:

- **Forzar recipients** corrompería el significado de `visibility`, que hoy
  es "en qué agenda personal aparece" (textual del COMMENT de la columna:
  `private = creador + admin/owner; public = todos los asesores; selected =
asesores en event_recipients`), para resolver un problema que en realidad
  es de LECTURA DEL MENSAJE EN EL CHAT, no de agenda.
- **Prohibir el caso** mata la mitad de la regla `visib`: el prototipo
  soporta a propósito eventos `private`/`selected`-parcial desde un grupo
  (el texto `explic` se lo explica al usuario: "Va solo a la agenda de
  quienes marcaste, no de todo el grupo") — es producto, no un bug a evitar.
- **Aceptar el estado vacío** es no arreglar nada — la misma anotación con
  otro nombre.

La cuarta opción, elegida, tiene precedente directo en este mismo esquema:
`tasks: leer` ya resuelve exactamente este problema para tareas con
`can_access_task` — un `SECURITY DEFINER` que pregunta "¿hay un
`chat_messages` apuntando a esta fila, en una conversación de la que soy
miembro?", sumado como rama extra en `OR` a la policy de lectura. Se
replicó igual para eventos:

```sql
CREATE OR REPLACE FUNCTION public.can_access_event(p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.chat_messages m
    join public.chat_conversation_members cm
      on cm.conversation_id = m.conversation_id
     and cm.member_id = auth.uid()
    where m.event_id = p_event_id
      and m.deleted_at is null
  );
$$;
```

sumada vía `ALTER POLICY "events: leer"` (mismo idioma que `20260904020000`,
sin `DROP`+`CREATE`) como quinta rama del `OR`. Sin `GRANT EXECUTE`
explícito — igual que `is_chat_member`/`is_chat_conversation_creator`/
`can_access_task`, hereda `EXECUTE` de los privilegios por defecto del
schema; es un helper de policy, no una RPC pensada para invocarse directo.

Con esto, `visibility`/`event_recipients` conservan intacto su significado
original de agenda, y "¿puedo abrir la ficha de este mensaje en el chat?"
la resuelve la membresía al chat, independiente de `visibility` — cierra
los TRES caminos (`public`/`private`/`selected`) por igual, no solo el
`selected` parcial que el prompt original imaginaba como el caso típico.
Verificado contra Postgres real con el caso más exigente: un evento
`private` (cero `event_recipients`) creado por Andrea en "Logística" resultó
completamente legible — título, fecha, todo — para Diego, que no es su
creador, ni admin/owner, ni recipient; solo comparte la conversación.

### Las RPC: `SECURITY INVOKER`, mismo molde que `create_chat_conversation`

Hasta 3 escrituras para un evento (`events`, `event_recipients` si
`selected`, `chat_messages`) y 2 para una tarea (`tasks`, `chat_messages`) —
si la última falla sin transacción, queda un evento/tarea huérfano que
nadie pidió. RPC, no actions con compensación manual: una función plpgsql
es una transacción atómica por construcción; una compensación en TS puede
fallar ella misma y además puede toparse con su propia RLS al intentar el
borrado.

INVOKER, no DEFINER, verificado policy por policy antes de decidir (mismo
análisis que `20260904030000`): `events: insertar` exige `role IN
(advisor,admin,owner) AND created_by = auth.uid() AND NOT is_blocked` — se
cumple solo. El `RETURNING` de `events` no tiene el problema de
`chat_conversations` (fila sin dueño en el instante de crearse):
`"events: leer"` ya tenía la rama `created_by = auth.uid()` desde siempre
(`agenda/actions.ts#createEvent` ya hace ese mismo `INSERT ... RETURNING`
directo, sin RPC). `event_recipients: insertar` llama a
`is_event_creator(event_id)` en vez de un `EXISTS` inline contra `events`
por el MISMO motivo documentado para `is_chat_conversation_creator` (la RLS
se aplica también a subqueries dentro de una policy) — bajo `INVOKER`, con
el `INSERT INTO events` como sentencia separada que ya commiteó dentro de
la misma transacción cuando corre el `INSERT INTO event_recipients`,
`is_event_creator` ve la fila nueva sin problema, mismo truco de dos
sentencias que ya usa `create_chat_conversation`. Leer membresía de OTRA
persona (para validar `p_selected_member_ids`/`p_assignee_id`) ya lo
permite `"chat_conversation_members: leer"` vía `is_chat_member` para
cualquier fila de una conversación de la que el llamante es miembro — no
hace falta leer con privilegios elevados. Ningún camino necesita `DEFINER`:
la regla de este repo, ya citada en `acquire_inactive_lead_guardrails`
("DEFINER sirve para decidir un permiso, o para operar sobre una fila que
el llamante nombró por id... nunca para devolver un conjunto que el
llamante no nombró"), no aplica acá — el llamante nombra todo lo que se
inserta, con sus propios permisos.

`create_chat_task` valida el candidato a `assignee_id` contra la membresía
real de la conversación (o que sea el propio creador — "Solo yo", sin
reabrir el COMMENT ya existente de la columna) — cierra la restricción de
`tasks.assignee_id` de arriba, para el único punto de escritura de `tasks`
que existe hoy en todo el repo. Si en el futuro se agrega una action de
reasignación general (fuera de esta creación), va a necesitar repetir la
misma validación: no es expresable en RLS de una sola tabla, porque hace
falta comparar el _candidato_ a `assignee_id` (no el usuario actual) contra
la membresía de la conversación que trajo la tarea, y `tasks` no tiene
`conversation_id` propio.

### Verificación

Mismo método de las rondas anteriores: rutas descartables + sesión real de
usuarios del seed, borradas después (`PUBLIC_PATHS` confirmado de vuelta en
sus 4 entradas originales). Contra Postgres real: "Equipo completo" con
todos los demás miembros marcados dio `public` sin `event_recipients`;
"Logística" con todos sus miembros marcados dio `selected` con
`event_recipients` poblada (el caso que distingue la regla); "Logística"
sin nadie marcado dio `private`, y ese evento resultó legible para Diego
(no creador/admin/recipient) vía `can_access_event`. Tarea "Solo yo" quedó
con `assignee_id` = creador; asignar a un miembro real funcionó y resolvió
con `assignee_name`; asignar a Miguel (ajeno a "Logística") dio `'El
responsable tiene que ser miembro de esta conversación.'`. No-miembro y
bloqueado recibieron mensajes legibles al intentar crear evento o tarea,
nunca el error crudo de RLS. `pnpm typecheck && pnpm run lint && pnpm test
&& pnpm build` en verde (432 tests, 8 nuevos de
`resolveChatEventVisibility`).

## 2026-09-04 — INCIDENTE: una ficha de chat concedía acceso a cualquier evento o tarea del sistema

Primera entrada de este registro que documenta un **incidente**, no una
decisión: algo que se rompió, cómo se encontró y qué lo cierra. La ronda
anterior (la entrada inmediatamente anterior, `20260904060000`) abrió una
escalada de privilegios real, explotable por cualquier asesor, sin
herramientas y en dos pasos.

### El agujero

`"chat_messages: insertar"` (`20260904010000`) exige `sender_id = auth.uid()`,
`is_chat_member(conversation_id)` y no bloqueado. **Nada sobre `event_id` ni
`task_id`.** Y la verificación de una FK no pasa por RLS: Postgres la ejecuta
internamente contra la tabla referenciada, sin evaluar sus policies. Entonces:

1. un asesor crea un grupo propio con `create_chat_conversation` — queda como
   único miembro, todo legítimo;
2. inserta ahí un `chat_messages` con `kind = 'event'` y el `event_id` de
   cualquier evento del sistema;
3. `can_access_event(id)` pasa a devolver `true`, y la quinta rama de
   `"events: leer"` le entrega un evento privado ajeno.

`idx_chat_messages_event` no es único, así que nada lo frena. Reproducido
contra Postgres local antes de escribir una línea de arreglo:

```
ANTES  | evento privado ajeno visible para Sofia: 0 fila(s)
PASO 1 | grupo propio creado (via RPC legitima): db62d733-…
PASO 2 | ficha kind=event insertada apuntando al evento ajeno -- ACEPTADA
DESPUES| >>> FUGA CONFIRMADA <<< Sofia lee el evento privado de Andrea: "Nota personal de Andrea"
```

`can_access_task` (`20260904010000`) tiene la misma forma y el mismo agujero.
Ahí `idx_chat_messages_task` **sí** es único parcial, así que el alcance se
reduce a las tareas sin ficha viva — pero el daño es **mayor**, no menor:
`"tasks: editar"` lleva `can_access_task(id)` en `USING` _y_ en `WITH CHECK`,
y el `GRANT` de columna dejaba `title/description/due_at/assignee_id/status`
escribibles. No es solo confidencialidad:

```
DESPUES| >>> FUGA <<< lee la tarea ajena: 1 fila(s) "Confirmar documentación de importación"
DESPUES| >>> ESCRITURA <<< assignee=…-004 status=completed title="secuestrada"
CONTROL| tarea CON ficha viva: BLOQUEADA por idx_chat_messages_task (23505)
```

La asimetría entre los dos índices es exactamente lo que separa un caso del
otro. Y no es que el índice de eventos esté mal: **un índice único no era el
control correcto en ninguno de los dos casos**, porque limita a _una_ ficha
sin preguntar _de quién_. La prueba es que donde el único sí existía, redujo
el alcance y no cerró nada.

### Por qué el diseño anterior lo abría

Una ficha (`chat_messages` con `kind = 'event'/'task'`) era un **puntero**
cuando se diseñó `20260904010000`, y pasó a ser un **permiso** el día que
`20260904060000` sumó `can_access_event` a `"events: leer"`. Nadie releyó, en
ese momento, quién podía escribir esa fila. `chat_messages` es una tabla que
el usuario escribe, y se la empezó a usar como tabla de autorización.

El punto exacto donde se coló está escrito, con todas las letras, en el
análisis `SECURITY INVOKER` de esa misma migración:

> `"chat_messages: insertar"` exige `sender_id = auth.uid()` AND
> `is_chat_member(conversation_id)` AND no bloqueado — **igual, nada
> especial**.

Era cierto para lo que esa función hacía y falso para lo que la policy
permitía. El análisis enumeró correctamente las policies que la RPC iba a
atravesar y no se preguntó qué más podía atravesarlas.

Y el comentario del índice tenía la misma forma de error — cierto cuando se
escribió, no revisado cuando cambió el contexto:

> `event_id` NO lleva único: `events` preexiste al chat y postear un evento ya
> existente en un segundo chat es plausible; **no cuesta nada dejarlo
> abierto**.

Sí costó. Ese razonamiento se conserva entero (el índice **no** se tocó, y
postear un evento ya existente en un segundo chat sigue siendo posible para
quien lo alcanza por sus propias reglas); lo que se corrigió es la última
cláusula, en el `COMMENT ON INDEX`.

**Es la misma composición que este repo ya había rechazado una vez**, y está
escrita en el comentario de `"tasks: leer"`: _"dos policies defendibles por
separado que componen una fuga"_ — la razón por la que `tasks` no tiene rama
admin/owner. `"chat_messages: insertar"` y `"events: leer"` eran otras dos.

### Qué lo cierra: (A) al escribir + (C) al leer

**(A) `can_see_event_directly` / `can_see_task_directly` en el `WITH CHECK` de
`"chat_messages: insertar"`**: solo se puede apuntar a algo que el remitente ya
alcanza por reglas propias. Da el error temprano y claro (`42501` en el
`INSERT`) en vez de una ficha que después no resuelve.

**(C) `can_access_event`/`can_access_task` endurecidas**: la ficha concede solo
si **quien la posteó** alcanzaba la fila, evaluado al leer sobre `m.sender_id`.
(A) sola no alcanzaba, y las tres razones se midieron:

- **no es retroactiva** — toda ficha ya plantada seguiría siendo una capacidad
  permanente. Había una en el propio seed (ver abajo);
- **no revoca** — creás un evento `public`, lo posteás, lo pasás a `private` y
  le sacás los destinatarios: los miembros lo siguen leyendo para siempre. Un
  `WITH CHECK` es un permiso de una sola vez, no una condición viva;
- depende de que ningún camino de escritura futuro esquive el `WITH CHECK`.

La asimetría entre las dos sigue a cada tabla: `can_access_event` admite
remitente admin/owner porque `"events: leer"` tiene esa rama; `can_access_task`
**no**, porque `"tasks: leer"` no la tiene a propósito. Meterla habría
reintroducido por la puerta de atrás justo la composición que aquella decisión
rechazó.

Detalle que costó un intento: **`can_see_task_directly` no puede usar
`assignee_id`** aunque `"tasks: leer"` sí lo use. Esa columna estaba en el
`GRANT UPDATE`, así que el gate era **forjable en dos pasos** — el atacante se
autoasigna la tarea y el gate se abre solo. Verificado que lo era. Quedó
`created_by` a secas, que no es escribible.

### Por qué no el `GRANT` de columna

La otra dirección evaluada era `REVOKE INSERT (event_id, task_id)`, el
mecanismo de la sección 10 de `20260904010000` (hoy usado solo para `UPDATE`).
Es más hermético frente a columnas futuras, y su costo es **menor** de lo que
parecía: no obligaba a pasar las RPC enteras a `DEFINER` — alcanzaba con
extraer el `INSERT` de la ficha a un helper `DEFINER` mínimo, dejando el
`INSERT INTO events` bajo `INVOKER` y por lo tanto intacto el gate de rol de
`"events: insertar"`. Aun así no se eligió:

- **no reemplaza a (A)**: el día que exista "compartir un evento existente en
  el chat", ese helper `DEFINER` tendría que validar exactamente el mismo
  predicado. Sería (A) + un `GRANT`, no (A) _o_ el `GRANT`;
- no es retroactivo ni revocable — eso solo lo da (C);
- agregaría un camino de escritura `DEFINER` nuevo sin ganar nada que (A)+(C)
  no den ya.

**Consecuencia buscada: la decisión `SECURITY INVOKER` de `20260904030000` no
se reabre.** Las dos RPC siguen `INVOKER` y pasan el gate solas, porque
insertan el evento/tarea con `created_by = auth.uid()` en la sentencia anterior
de la misma transacción (cada sentencia plpgsql hace `CommandCounterIncrement`,
así que el helper `STABLE` ve la fila nueva). Ese era el trade-off que el
`GRANT` obligaba a pagar, y no hubo que pagarlo.

### Lo que NO se cierra, a propósito

Un destinatario de un evento `selected`, o un admin, puede postear la ficha en
una conversación con terceros, y esos terceros lo leen. Eso es
**desclasificación por alguien que ya tenía acceso** — el acto humano de
reenviar —, no una escalada, y es literalmente la función que `20260904060000`
vino a construir. Lo que se cierra es el **bootstrap**: alcanzar algo que nunca
se pudo ver. Lo que sí se cierra de paso es el **encadenamiento**: quien solo
alcanza un evento _por_ una ficha no puede republicarlo, porque si no, borrar
la ficha original dejaría de revocar nada.

### Sobre `SECURITY DEFINER` en los helpers nuevos: no es por recursión

El idioma de la casa (`sql STABLE SECURITY DEFINER SET search_path`) se
mantiene, pero el motivo que documenta la sección 5 de `20260904010000` **no
aplica en esta dirección**: se comprobó que `can_see_event_directly` llamada
desde el `WITH CHECK` de `chat_messages` no recurre ni siquiera sin `DEFINER` y
sin `SET search_path`, porque lee `events`, y `"events: leer"` solo llega a
`chat_messages` a través de `can_access_event`, que ya es `DEFINER` — la cadena
corta ahí. Los dos atributos van igual por dos motivos reales y distintos:
costo, y blindar el refactor futuro que **sí** explota (abajo).

### Dos cosas medidas, no supuestas

**No unificar `"events: leer"` con el helper.** El refactor obvio —
`USING (can_see_event_directly(id) OR can_access_event(id))` — cuesta **6,4x**
sobre 50.000 eventos (1007 ms → 6462 ms): envolver `created_by = auth.uid()` en
una función que re-selecciona la fila por id convierte una comparación de
columna en un index scan + `get_my_role()` + posible `is_event_recipient()` por
fila, y mata el corto-circuito barato del `OR`. Y con el helper sin `DEFINER`,
ese mismo refactor da `54001 stack depth limit exceeded` (no un `42P17` limpio:
la recursión pasa por una llamada a función, que el detector del rewriter no
atrapa). Así que las cuatro ramas quedan **duplicadas a propósito** entre la
policy y el helper, y la duplicación se paga con una aserción anti-deriva en el
smoke, no con un comentario: si `"events: leer"` se vuelve más permisiva la
deriva da falsos negativos (molestia), si se vuelve más restrictiva da falsos
positivos (**agujero**). Esa dirección es la que se vigila.

**El `WITH CHECK` nuevo no cuesta nada**: +3% sobre un `INSERT` masivo de
20.000 mensajes de texto (`event_id IS NULL` corta antes de llamar a nada) y
~63 µs/fila en fichas reales, triggers de FK incluidos.

### Una ficha forjada estaba en el seed

`supabase/seed/09_chat.sql`, mensaje `18000000-…-0010`: Diego posteaba en
"Logística" un evento `selected` de Miguel del que no era ni creador, ni
admin, ni destinatario. **La forma exacta del ataque, sembrada sin querer** —
la mejor prueba de que el diseño invitaba al error, porque quien escribió el
seed daba por sentado que "un asesor postea un evento en un chat" era un flujo
normal. Corregida: ahora lo postea Ricardo, que sí es destinatario, y de paso
ese caso ejercita el reenvío legítimo. No hizo falta migrar datos: (C) es
retroactiva y la fila habría dejado de conceder sola. La migración deja igual
una consulta de auditoría comentada para encontrar fichas en ese estado.

---

## 2026-09-04 — Corrección: la agenda personal NO había quedado intacta

Segundo hallazgo de la misma revisión, y **una corrección a la entrada
anterior a la del incidente**, que afirmaba que con `can_access_event` los
`visibility`/`event_recipients` "conservan intacto su significado original de
agenda". No lo conservaron.

`"events: leer"` es una policy **de tabla**, no del chat. Y
`agenda/queries/agenda-calendar.ts` hacía `.select('*')` delegándole el 100%
del recorte — su propio docstring lo decía: _"RLS (`events: leer`) ya acota por
usuario/visibilidad"_. Con la quinta rama puesta, un evento `private` creado
desde un grupo de chat **aparecía en el calendario `/agenda` de todos los
miembros de esa conversación**, contra el texto que la propia feature muestra
(`'Solo vos lo ves en tu agenda.'`), contra el `COMMENT` de `events.visibility`
y contra lo que aquella entrada afirmaba.

Es **la misma composición otra vez**, y por eso vale como patrón y no como
anécdota: una rama de policy pensada para un consumidor (el chat) + una query
que delega todo su filtrado en la policy (la agenda). Cada mitad defendible
sola. Y `agenda` es la dueña original de `"events: leer"` — no participó de la
decisión que le agregó la rama.

**Qué se decidió.** La rama `can_access_event` **se queda**: es lo único que
hace que un evento `private` posteado en un grupo abra su ficha para los demás
miembros, y sin ella vuelve el "mensaje fantasma" que `20260904060000` vino a
resolver. El arreglo del incidente no la vuelve innecesaria, le acota el
dominio. Lo que faltaba era acotarla también a su **propósito**, en vez de
dejarla desbordarse sobre todos los lectores de la tabla: vista
**`events_agenda`** (`security_invoker = true`, mismo molde que `leads_safe` y
`chat_conversation_summaries`) que aplica las cuatro ramas históricas y deja
afuera la quinta. Toda lectura de `agenda` va por ahí; el chat sigue leyendo
`events` directo, que es donde la quinta rama tiene que aplicar.

Se descartó filtrar en TypeScript: la regla de visibilidad ya vive en SQL y
duplicarla en el cliente la pondría en dos lugares con semánticas distintas.
La vista además le pone **nombre** al concepto que faltaba — "lo que va en una
agenda personal" nunca fue lo mismo que "lo que puedo leer de `events`", y
hasta hoy nada los distinguía.

`dashboard/queries/advisor-reminders.ts` no se vio afectado, y la razón es la
regla que deja el hallazgo: **replica las ramas a mano en vez de delegar.** Una
query que delega todo su filtrado en una policy compartida hereda cualquier
rama que otra feature le agregue después.

---

## 2026-09-04 — Corrección: `tasks.assignee_id` no estaba "Resuelto"

Tercer hallazgo, y la segunda corrección a una anotación previa. La entrada de
`create_chat_task` daba por **"Resuelto"** el gap de `assignee_id` porque la
RPC valida que el responsable sea miembro de la conversación, y lo justificaba
diciendo que era "el único punto de escritura de `tasks` en todo el repo hoy".
Cierto para el TypeScript, falso para la superficie real.

`assignee_id` estaba a la vez en dos lugares incompatibles: en el `GRANT
UPDATE` de `tasks` (sección 10 de `20260904010000`) y como rama de
`"tasks: leer"`. Es decir, **una columna que otorga permisos y que el propio
usuario podía escribir**. Con `"tasks: editar"` aceptando `can_access_task(id)`,
cualquiera que alcanzara una tarea solo por el chat podía reasignarla a alguien
de afuera de la conversación y regalarle lectura. Verificado contra Postgres
local. Un `PATCH /rest/v1/tasks?id=eq.<x>` no pasa por ninguna Server Action —
es exactamente el razonamiento que aquella misma migración aplica bien en otro
lado ("pasar por la Server Action de Next.js no es una barrera de seguridad, es
una conveniencia") y que no se aplicó acá.

El `COMMENT` de `can_access_task` justificaba el `UPDATE` amplio diciendo que
"los `GRANT` de columna dejan `created_by` y `deleted_at` fuera de lo
escribible". Cierto, pero **la lista de columnas peligrosas estaba
incompleta**: el criterio no es "las columnas de metadatos", es "las columnas
que aparecen en una policy". Corregido en el `COMMENT`.

Cierre en dos partes: `assignee_id` sale del `GRANT UPDATE` (no costó nada —
ningún TS del repo escribe esa columna; la RPC de creación _inserta_, y los
`GRANT` de `INSERT` no se tocaron), y la capacidad vuelve por `reassign_task`,
que es el mecanismo que el propio comentario de `create_chat_task` anticipaba
("va a necesitar repetir esta misma validación… no es expresable en RLS de una
sola tabla"). Sigue sin serlo: hay que comparar el _candidato_ a `assignee_id`
contra la membresía de la conversación que trae la ficha, y `tasks` no tiene
`conversation_id` propio.

La regla que la RPC hace cumplir, y que es la definición de la fuga:
**reasignar no puede conceder acceso.** El destino ya tiene que alcanzar la
tarea por alguno de los caminos de `"tasks: leer"` — creador, responsable
actual, o miembro de la conversación con la ficha viva.

### Verificación de las tres entradas

El ataque se reprodujo **antes** de escribir el arreglo, para eventos y para
tareas, contra Postgres local (`docker exec supabase_db_ip psql`, todo en
`BEGIN … ROLLBACK`) — los volcados están más arriba.

La regresión quedó **automatizada y permanente**, que es la diferencia con las
rondas anteriores: bloque `CHAT` de `scripts/leak-guardrails-smoke.sql`
(`pnpm verify:leaks`), 17 aserciones nuevas — el ataque de evento y el de
tarea rechazados con `42501`; una ficha forjada **preexistente** que no
concede nada ni a quien la plantó ni al otro miembro; los tres caminos
legítimos (`public`, `selected` con destinatario, y el difícil: `private`
posteado en un grupo resolviendo para otro miembro); las dos RPC andando bajo
`INVOKER`; el no-encadenamiento; la aserción anti-deriva helper ⊆ policy; la
agenda que no hereda del chat pero cuya ficha sigue abriendo; el `UPDATE`
directo de `assignee_id` rechazado y `reassign_task` aceptando solo a un
miembro; y el invariante del índice único parcial. Total del smoke: **53 OK ·
0 FAIL**.

Y se comprobó que **no pasan por vacuidad**: revirtiendo las policies y los
helpers al estado anterior dentro de una transacción, las cinco aserciones de
fuga dan `FAIL` — `se pudo plantar una ficha apuntando a un evento ajeno`,
ídem tarea, `ficha forjada preexistente concede lectura: 1`, ídem al otro
miembro, `assignee_id escribible directo`.

Además, el método de las rondas anteriores para el extremo a extremo por la
app: rutas descartables + sesión real de usuarios del seed, borradas después
(`PUBLIC_PATHS` confirmado de vuelta en sus 4 entradas originales).
`pnpm typecheck && pnpm run lint && pnpm test && pnpm build` en verde (432
tests, sin tests nuevos de vitest: lo que había que cubrir es RLS, y eso vive
en el smoke, no en funciones puras).

**Queda anotado, sin arreglar acá**: `docs/rbac/baseline-policies.sql` sigue
desactualizado (ya lo estaba antes de esta ronda; estas migraciones lo corren
más), y el `DATABASE_URL` por defecto de `scripts/rbac-smoke.sh` apunta al
puerto `54322` del proyecto vecino en vez del `54342` de este — sin
`DATABASE_URL` exportado, ese script habla con la base equivocada.

## 2026-09-04 — Pendiente de decidir: el roster del modal de chat muestra a los bloqueados como marcables

No es un bug, es una decisión sin cerrar. `getChatConversationMembers`
(`chat/queries/chat-conversations.ts`), usada por `ChatCreateModal` para el
checklist de destinatarios/asignado, **a propósito no filtra `is_blocked`**.
La razón, de la ronda que creó el modal de evento/tarea: `create_chat_event`
arma `v_member_ids` con TODOS los miembros de la conversación, bloqueados
incluidos, y "todos marcados" (el umbral que decide `visibility = 'public'`
para un grupo `is_everyone`) se mide contra ESE conjunto completo. Si el
roster del modal excluyera a un miembro bloqueado, ningún grupo que tuviera
uno podría llegar nunca a "todos marcados" — un bug real, encontrado
corriendo la propia verificación de esa ronda (un grupo con
`bloqueado@importadora.bo` como miembro daba `selected` en vez de `public`
con el resto marcado), no leyendo el código.

La consecuencia de ese arreglo, sin embargo, es la que queda sin resolver:
**un usuario bloqueado sigue apareciendo, marcable, como posible destinatario
de un evento o responsable de una tarea** — no puede loguearse para actuar,
pero el checklist no lo distingue de cualquier otro miembro. Dos caminos,
ninguno tomado:

- **A — dejarlo como está.** Consecuencia: puramente cosmético (un
  bloqueado no puede leer ni actuar sobre nada que se le asigne mientras
  siga bloqueado), pero puede sorprender a quien arma el evento/tarea, que
  no tiene ninguna señal en el checklist de que esa persona está bloqueada.
- **B — que la RPC ignore a los bloqueados al contar "todos".** Cambiaría
  `create_chat_event` (SQL, hoy estable y verificado por
  `scripts/verify-chat-event-visibility-parity.ts` y por el bloque `CHAT`
  de `leak-guardrails-smoke.sql`) para excluir `is_blocked` de
  `v_member_ids`, y `getChatConversationMembers` volvería a filtrar
  `is_blocked` en el roster — pero **las dos partes tienen que cambiar
  juntas**: hacer solo una de las dos reabre exactamente el bug que la
  ronda anterior encontró y cerró (un grupo con un bloqueado que nunca
  llega a `public`), solo que en la dirección contraria.

Sin cambios de código en esta entrada — queda para que Andrés decida cuál de
las dos, con las dos consecuencias ya escritas.

## 2026-09-04 — Crear conversaciones desde el chat: directo, grupo, y "Equipo completo" ya tiene quién la crea

Última pieza de escritura sin pantalla: `createConversation`/
`create_chat_conversation` existían desde `20260904030000`, verificados,
pero nada en `src/app`/`src/features/chat/components` los llamaba nunca —
confirmado por grep antes de esta ronda. Y el propio COMMENT de
`chat_conversations.is_everyone` (`20260904020000`) dejaba escrito que
"Equipo completo" la crea "una acción futura, admin/owner-only... todavía
sin construir". Esta ronda es esa acción, más los dos flujos más simples
que faltaban (directo nuevo, grupo nuevo).

**Ninguna de las dos — `createConversation` ni la RPC — se tocó.** Lo nuevo
es una query de candidatos (`getChatConversationCandidates`, mismo criterio
de `is_active`/`is_blocked` que el picker de agenda — acá SÍ tiene sentido
filtrar, a diferencia del roster de una conversación ya existente: no hay
membresía previa que preservar, y no tiene sentido invitar a alguien que no
puede participar ahora) y una action nueva, `createEveryoneConversation`,
que compone a `createConversation` en vez de reimplementarla: resuelve
"todos los perfiles" con una lectura propia (sin filtrar `is_active`/
`is_blocked` — el propio seed de "Equipo completo" en `09_chat.sql` incluye
tanto a un miembro bloqueado como a uno dado de baja, así que filtrar
cualquiera de los dos acá sería adivinar contra el propio fixture que este
repo ya diseñó) y le pasa esos ids a `createConversation({kind: 'group',
name: 'Equipo completo', memberIds, isEveryone: true})`, heredando gratis su
traducción de errores (`42501` → mensaje de admin/owner, `23505` de slot ya
tomado → el texto amigable que la RPC ya arma, sin necesitar una rama nueva).

**Por qué "Equipo completo" vive en el chat y no en `/configuracion/equipo`**:
toda su lógica —columna, RLS, RPC, action, mensajes de error— ya vive
íntegra en `src/features/chat/`; `configuracion/equipo` es gestión de
roles/bloqueo y ninguna de sus actions toca una tabla de chat. Meter el
botón ahí cruzaría el sentido de dependencia entre features sin necesidad:
la entrada vive en el chat, junto a "Nuevo directo"/"Nuevo grupo", gateada
en el servidor por `profile.role` (no una lectura client-side spoofeable) y
reforzada por `checkAdminOrOwner()` + la RLS que ya existía.

**El directo que ya existe**: `create_chat_conversation` sigue sin poder
distinguir "creó" de "dedupeó" — mismo `RETURNS uuid`, mismo camino de
retorno en los dos casos, por diseño (su propio comentario dice que el
llamante no necesita distinguirlos). En vez de agregar un campo nuevo al
resultado para que la UI pueda decir "creada" quedó la respuesta más simple:
la UI nunca afirma "creada", solo abre la conversación resultante
(`toast.success('Abriste la conversación.')`, cierto en los dos casos,
seguido de `router.push`). "Nuevo grupo"/"Equipo completo" sí son siempre
creación real (un grupo no dedupea, y el choque de "Equipo completo" es un
`{error}`, no un éxito silencioso), así que ahí el toast sí dice "creado".

**El mismo patrón de formulario que el modal de evento/tarea, por el mismo
motivo, no por copiar sin pensar**: el checklist de "nuevo directo"
(selección única, radios reales — no checkboxes con exclusividad a mano,
el error que ya se identificó y corrigió para el asignado de tarea) y de
"nuevo grupo" (multi-selección) usan el mismo puente `sr-only` + `<input
type="text">` controlado que `ChatCreateModal`, y el mismo guard
sincrónico por `useRef` contra un doble `click()` real — los dos riesgos
(un `checked` que revierte solo tras un `form.reset()` fallido, y dos
llamadas reales a la RPC antes de que React deshabilite el botón) son
exactamente los mismos acá.

**Extensión a `scripts/verify-chat-event-visibility-parity.ts`** (script de
la ronda anterior): se agregó el cuarto caso que faltaba — "Equipo
completo" con ALGUNOS (no todos) los miembros marcados, que debe dar
`selected`, no `public`. Es la frontera con incentivo real de divergir: una
implementación ingenua podría cortar en "si `is_everyone` entonces
`public`" sin mirar cobertura completa. De paso, `EQUIPO_OTHERS`/
`LOGISTICA_OTHERS` dejaron de estar hardcodeados en el script — ahora se
derivan de la base, dentro de la misma transacción `begin;...rollback;`,
con un guard explícito que aborta fuerte si algún día la membresía real cae
por debajo de lo que el caso "parcial" necesita, en vez de degradarse en
silencio a otro caso que igual pasa.

**Hallazgo documentado, no arreglado esta ronda**: la suscripción realtime
actual (`useChatRealtime`) es sobre `chat_messages` únicamente. Una
conversación nueva sin ningún mensaje todavía no dispara nada en ese canal
— otra pestaña con `/chat` ya abierto no ve aparecer un grupo recién creado
sin recargar. La propia pestaña que crea sí lo ve, porque navega
(`router.push`) y eso fuerza un fetch fresco. Agregar una segunda
suscripción sobre `chat_conversations`/`chat_conversation_members` queda
para cuando haga falta sincronía entre pestañas de verdad, no esta ronda.

### Verificación

Contra Postgres local + dev server real vía Playwright: directo que ya
existe abre el mismo id sin fila nueva; grupo nuevo aparece en la propia
lista tras la navegación; "Equipo completo" creado por un owner confirmado
en la base (`is_everyone = true`, membresía = todos los perfiles,
bloqueados/inactivos incluidos); segundo intento sobre el slot ya tomado da
el mensaje amigable sin cambios en `createConversation`; un asesor común no
ve el botón y, por separado, la RPC llamada directo por SQL simulando su
`auth.uid()` sigue rechazando con `42501`; bloqueado a mitad de sesión
creando un grupo conserva nombre y checklist. `pnpm typecheck && pnpm run
lint && pnpm test && pnpm build && pnpm verify:leaks && pnpm
verify:chat-visibility` en verde tras un `supabase db reset` limpio.

## 2026-09-05 — Widget de chat flotante: las reglas de encaje

**Contexto**: última pieza del prototipo (`Chat Interno.dc.html:244-340`)
sin traducir a la app real — la burbuja de 56px que abre un panel compacto
sin salir de la página en la que uno está. A diferencia del prototipo,
donde `pagina`/`widget` son dos vistas alternativas de una misma demo (una
sola de las dos existe a la vez), en la app real ambas superficies
coexisten: `/chat` sigue siendo la pantalla completa, el widget es chrome
del dashboard montado en `(dashboard)/layout.tsx`, adentro de
`<ChatProvider>`. Ninguna de las reglas de abajo estaba especificada de
antemano — quedaban deliberadamente para esta ronda, y acá se registra el
porqué de cada una.

**Suprimir el lanzador entero en `/chat`, no solo minimizarlo**: `usePathname()
=== '/chat'` hace que `ChatWidgetLauncher` devuelva `null` — ni burbuja ni
panel. Mostrar los dos a la vez es redundante (la pantalla completa ya
cubre lo mismo) y confuso (¿cuál es la fuente de verdad?). Es un guard de
render puro: no toca el estado persistido de abierto/cerrado ni el de la
conversación elegida, así que al navegar fuera de `/chat` el widget
reaparece tal cual estaba.

**Sin widget en mobile, y AUSENTE del DOM, no `hidden lg:block`**: el
corte de breakpoint se hace con `matchMedia` en JS
(`chat-widget-launcher.tsx`), no con una clase de Tailwind. Un `hidden
lg:block` habría dejado la burbuja en el DOM (solo `display:none`) por
debajo de `lg`, alcanzable igual por lectores de pantalla o queries del
DOM. No hay chrome mobile fijo en este repo con el que coordinar una
burbuja de 56px pegada abajo a la derecha (no existe una barra inferior),
y el propio ancho del panel del prototipo (`376px` + `24px` de margen) no
entra con holgura en una pantalla de 390px. Debajo de `lg`, solo existe la
ruta `/chat`.

**Persistencia: dos piezas de estado, tratamiento distinto a propósito**:

- **Abierto/cerrado** (`widgetOpen`): `sessionStorage`, no `localStorage`
  (`src/lib/layout/chat-widget-open.ts`, mismo `useSyncExternalStore` que
  `sidebar-collapsed.ts` pero sobre otra clave de storage). Mismo criterio
  que `use-filter-memory.ts`: que el panel reaparezca solo, en una pestaña
  nueva, días después, es peor sorpresa que perder una preferencia de
  sidebar. Sobrevive un F5 dentro de la misma pestaña, no una sesión de
  browser nueva.
- **Conversación elegida dentro del widget**: `useState` común, sin
  storage. En `/chat` ese mismo dato vive en la URL (`?c=`) a propósito —
  el widget no tiene un slot de URL propio, y no puede robarse el de la
  página en la que esté sin corromper sus links compartibles. Como
  `(dashboard)/layout.tsx` no se remonta entre navegaciones internas, el
  estado de React ya sobrevive solo (mismo comportamiento que el `useState`
  de `NotificationsBell` hoy). Perderlo en un F5 duro es un default
  aceptable: es lo mismo que ver el widget "recién abierto".

**El hueco real que introduce tener una conversación abierta fuera de
`/chat`, y por qué se generalizó el hook compartido en vez de parcharlo
por fuera**: `useChatRealtime`'s `openConversationId` era `pathname ===
'/chat' ? c : null` — la única superficie que antes podía tener una
conversación "bajo la mirada" a efectos de marcar-leído automático al
llegar un mensaje. Con el widget, eso deja de ser cierto: una conversación
puede estar visible en cualquier otra ruta. Sin el arreglo, el efecto de
arribo de mensaje seguía cayendo a `refreshUnread()` (contando el mensaje
como no leído) un instante antes de que el `markRead` propio de
`MessageList` lo corrigiera — un parpadeo del badge, cosmético pero real.
Se generalizó `use-chat-realtime.ts`: nuevo `widgetConversationId`/
`setWidgetConversationId` en `ChatRealtimeState`, y el ref que alimenta la
suscripción pasa a rastrear `openConversationId ?? widgetConversationId`
en vez de solo el primero. Alternativa descartada: que el propio widget
duplicara la lógica de mark-read-al-llegar por su cuenta (vía su
`onMessage` ya expuesto) — se prefirió generalizar el primitivo compartido
porque la pregunta ("¿qué conversación tiene alguien bajo la mirada ahora
mismo?") es genuinamente una sola, no dos preguntas parecidas que conviene
mantener separadas.

**Reusar `ConversationListLive`/`MessageList` directamente, no
`ChatScreen`/`MessageTimeline`**: estos dos últimos dependen del breakpoint
`lg:` de **viewport** para decidir layout de una o dos columnas — en un
panel angosto (~376px) sobre un viewport de escritorio normal, esas clases
igual activarían el layout "de escritorio" apretado en una caja que no
entra, y `MessageTimeline` trae su propio botón de "volver" que navega a
`/chat` (mal en un widget que debe quedarse donde está). En vez de
parametrizar esos dos componentes con un `variant`, se escribió un
orquestador nuevo y chico (`ChatWidgetPanel`) que posee su propio toggle
lista/conversación (JS puro, sin depender de ningún breakpoint) y compone
`ConversationListLive`/`MessageList` tal cual — cero componentes/lógica de
datos duplicados, solo un header y un `if` de qué pane mostrar.

**Asimetría deliberada de montaje**: el lado lista queda siempre montado
(oculto por CSS mientras hay conversación elegida) porque su `onMessage`
solo hace `setState` local — mantenerlo vivo en segundo plano es gratis y
conserva previews/no-leídos al día. El lado conversación se monta/desmonta
de verdad: si quedara vivo-pero-oculto tras volver a la lista, `MessageList`
seguiría marcando leída una conversación que el usuario ya no mira (lo hace
con solo estar montado para ese id). El `key={selectedConversationId}` que
el padre le pone a `ChatWidgetConversation` fuerza ese remount en cada
cambio — sin él, el efecto de "marcar leído al abrir" de `MessageList`
(deliberadamente `[]` como dependencias, pensado para la navegación de
página completa que le da `/chat` gratis) no volvería a correr al elegir
otra conversación dentro del widget.

**Los dos flotantes a la vez (widget + `ChatCreateModal`/
`NewConversationModal`), resuelto sin código nuevo de stacking**: `<Modal>`
ya renderiza como overlay de viewport completo (`fixed inset-0 z-[9999]`)
sin importar qué haya detrás — el panel del widget solo necesita un
z-index menor (`z-40`). El apilado (panel atenuado detrás, modal centrado
adelante) sale gratis. Lo único que sí hizo falta: el Escape del panel
difiere a `hasOpenModal()` (mismo patrón que ya usa `Drawer`), para que un
solo Escape no cierre el modal Y minimice el widget de abajo a la vez.

**Primer focus trap real del repo**: ni `Modal` (solo Escape) ni `Drawer`
(foco inicial + restauración, sin envolver Tab) atrapaban el ciclo de Tab.
Se agregó `src/hooks/use-focus-trap.ts`, genérico, en el mismo nivel que
`use-click-outside.ts` — el widget es el primer consumidor, no el único
candidato futuro.

**Creación desde el widget sin navegar**: `NewConversationModal`/
`CreateEveryoneConversationModal` ganaron un `onCreated?` opcional que,
cuando está presente, reemplaza el `router.push('/chat?c=...')` de
siempre — la página `/chat` sigue navegando como antes (prop ausente), el
widget actualiza su propio estado local (refetch de la lista + selección
de la conversación nueva) sin abandonar la página en la que el usuario
estaba.

### Verificación

Playwright headless contra el dev server real, `supabase db reset` antes:
burbuja presente en `/dashboard` y `/leads`, ausente en `/chat` y ausente
del DOM (no solo oculta) en 390×844; mensaje llegando por realtime a una
conversación abierta en el widget en una página no-`/chat`, confirmado
además contra la base que esa conversación queda con `unread_count = 0`
(no solo el badge agregado del sidebar, que suma otras conversaciones);
foco atrapado (15 Tab sin escapar del panel), Escape minimiza y devuelve el
foco a la burbuja; `ChatCreateModal` abierto desde el composer del widget
se apila correctamente y un solo Escape cierra solo el modal; crear un
grupo desde el widget no navega y deja la conversación nueva
seleccionada en el propio panel, sobreviviendo a una navegación a `/leads`;
un asesor común no ve "Equipo completo" en el widget y un owner sí; un
directo ya existente lo abre sin crear fila nueva. Tema claro/oscuro
verificado visualmente. Gate completo (`typecheck`, `lint`, `test` ×437,
`build`, `verify:leaks` 55 OK · 0 FAIL incluyendo CHAT-6, `verify:chat-visibility`
4/4) en verde tras un `supabase db reset` limpio.

## 2026-09-05 — Informe de avalúo: una sola tabla de montos, y por qué son cuatro tramos y no cinco

**Contexto**: primer prompt del frente «Informe de avalúo». Produce sólo la
derivación de montos — ninguna barra, ningún `<doc-page>`, ni una línea tocada
en `quote-appraisal-card.tsx`. La idea era ver los números cerrar antes de que
exista un gráfico que los muestre, y fue la decisión correcta: cerraron mal.

### 1 · El prototipo suma $1.155 que el motor no cobra

`docs/rediseno-v2/Informe Avalúo.dc.html` reproduce la cadena fiscal real **al
centavo**: su CIF da $35.108,76 y sus impuestos $12.792,58, idénticos a los de
`computeQuote` con los mismos insumos. Pero su tercer tramo, «Flete y gastos
hasta Bolivia» ($1.155 = `flete` + `gto_pto` + `gto_garage` + `utility`), lo
suma al total, y el motor no:

```
motor       usdCosts + taxTotal + policy = 59.526,58
prototipo   lo anterior + 1.155          = 60.681,58
```

(comparación hecha con los propios importes de línea del prototipo, incluidos
sus `fees` 4.277 y `transferencia` 1.527.)

En `build-quote-usa.ts` la cadena es `cif = fobBase + insurance + freight +
fixedCosts` y `totalUsd = usdCosts + taxTotal + policy`: **el CIF es únicamente
la base imponible**. Ni él ni sus componentes entran nunca al total; sólo
producen los impuestos. Una barra apilada cuyos segmentos suman el total no
puede tener un tramo de flete.

**Se eligió el repo, no el prototipo.** Sumarlos cambiaría el total de toda
cotización USA nueva y chocaría con la restricción dura de
`docs/formulas-versionadas.md` («ninguna decisión puede obligar a recalcular
una cotización ya emitida»). El flete pasa a `taxBase`, la composición del CIF,
que es justo donde el prototipo ya imprime «Base imponible (CIF) $35.109»: se
ve y se explica, sin fingir que es un costo aparte.

**La alternativa descartada** era dejar la quinta fila con monto pero sin ancho
ni porcentaje, como el prototipo trata «Valor de tabla (FOB/MSRP)». Se descartó
porque una fila con monto en una tabla que suma invita a sumarla.

### 2 · Cinco tramos es el caso USA, no la forma del modelo

| origen  | tramos | por qué                                                    |
| ------- | ------ | ---------------------------------------------------------- |
| USA     | 4      | `usdCosts` se parte en compra + cargos                     |
| China   | 3      | el snapshot **fusiona** impuestos y póliza en `policy_usd` |
| Oficina | 1      | precio acordado − descuento                                |

Por eso la derivación es de **N tramos con base de conversión declarada**
(`rateBasis: 'parallel' | 'official'`) y no de cinco fijos. Esa base es la
conversión mixta que el README pedía al pie: queda en el dato, no en el render.

### 3 · De cinco totales a un par

`QuoteAppraisalData` expone cinco. No son cinco totales paralelos: son **dos
cifras USD y tres Bs**, y una está muerta.

- `computed_total_unified` es **bolivianos**, no USD, pese a llamarse
  `totalUnified` y estar entre los USD (`COMMENT ON COLUMN` en
  `20260824040742_remote_schema.sql:6448`). **Ningún builder lo escribe** —
  sólo el seed — y **nadie lo lee**. Muerto en los dos extremos.
- `totalUsdOfficial` (`computed_total_usd`) es la suma nominal **sin tipo de
  cambio**. El nombre miente: no es "al cambio oficial". Es a lo que suman los
  tramos.
- `totalUsdBlue` es `totalBob / paralelo` — una tercera presentación del mismo
  dinero, no la suma de nada.

**Manda el par (`computed_total_usd`, `computed_total_bob`)**, el único
internamente consistente con la barra: los tramos suman el primero, y su
conversión mixta tramo a tramo suma el segundo. Los campos viejos **no se
tocaron** en esta ronda: la tarjeta y el drawer los siguen leyendo. Queda
anotado que el rediseño mueve el titular — hoy la tarjeta muestra
`totalUsdBlue` como total primario («Total (dólar paralelo)»).

### 4 · La señal `totalUsdOfficial == null` no se pierde: se reemplaza por `usdBasis`

Ese `null` es hoy el discriminador de origen — reemplazó a un `isChina:
boolean`, y está documentado en `share/README.md` §Dependencias. En el modelo
nuevo lo cubre `usdBasis`, que dice lo mismo y además dice **cómo** se expresa
el dólar, sin inventar un número ni nombrar un país.

Hizo falta porque **China no arma su total en dólares sumando**: calcula
`total_bob` y después `total_usd = total_bob / paralelo`. Con montos nominales
la columna USD no sumaría el total guardado. Con `usdBasis:
'parallel-equivalent'` cada tramo se reexpresa al paralelo y la columna cierra
exacto. `quote-formula-rows.ts` ya declaraba esta asimetría: el tramo `totalUsd`
de China tiene precedentes `['totalBob','tcp']`.

### 5 · Redondeo: los montos vienen cerrados, el residuo lo absorbe el tramo mayor

El motor redondea cada `computed_*` a dos decimales por separado, así que
`round(a) + round(b)` no siempre es `round(a + b)`. Reglas tomadas:

- **El total es la columna guardada**, no `Σ tramos`: es lo que se le cotizó al
  cliente y lo que muestran la lista, la tarjeta y el drawer.
- **El residuo de centavos lo absorbe el tramo mayor** — proporcionalmente
  invisible ahí — y se expone en `residualUsd` y `residualBob` para que no
  quede tapado: un residuo grande sería un bug, no un redondeo. Son dos campos
  y no uno porque la conversión mixta produce el de bolivianos por su cuenta:
  el motor arma `computed_total_bob` desde los montos **sin** redondear, y los
  tramos parten de los ya redondeados.
- **Todo se suma en centavos enteros.** `0.1 + 0.2 !== 0.3`: sumar montos de dos
  decimales en flotante da `59526.579999999994` donde la tabla dice
  `59526,58`. Por eso `sumTramosUsd`/`sumTramosBob` viven junto a los tipos y
  son la forma correcta de sumar un `AppraisalTramo[]`.
- **Porcentajes por resto mayor**, el mismo algoritmo del prototipo, así suman
  100 para cualquier reparto.

### 6 · La garantía no se puede sumar por accidente, y es de tipos

El requisito era que el tipo lo impidiera, no sólo los tests. `AppraisalAside`
vive fuera de `tramos`, `tramos` es `readonly` (no admite `push`) y el monto se
llama **`asideUsd`, no `amountUsd`**. Meter el aside en el arreglo produce una
unión cuyo acceso a `.amountUsd` no compila, en vez de sumar de más en
silencio. No hay ninguna propiedad `amountUsd` que un barrido accidental pueda
levantar.

### 7 · Dónde vive

Se siguió el precedente del commit `525da1f` (fase D3): tipos y las dos sumas
puras en `share/lib/quote-appraisal-amounts.ts` (sin imports de
`cotizaciones`), dominio en `cotizaciones/lib/quote-appraisal-amounts.ts`.
Mismo reparto que el par `quote-appraisal.ts`, y no invierte la dirección
`cotizaciones → share`.

### Verificación

30 tests nuevos, todos contra el motor real y no contra números escritos a
mano: la cotización de prueba se arma llamando a `computeQuote` y volcando su
salida en el `QuoteDetail`, así que si cambia la fórmula el test rompe — mismo
espíritu que `catalog-vehicle-options.sql-parity.test.ts`. Cubren que los
tramos suman el total **exacto** en los tres orígenes (en centavos enteros, no
`toBeCloseTo`); que los porcentajes suman 100, incluido un property test sobre
60 repartos y el caso de un tramo que redondea a 0; que China declara
`parallel-equivalent` y su tramo al oficial vale menos en USD que su nominal;
que ningún tramo contiene el flete ni la utilidad y que ese bloque vale 1.155;
que el total es idéntico con y sin garantía; que una cotización en cero no
produce `NaN`; y que los anchos son la razón entre montos y no una lista
aparte. Gate completo (`typecheck`, `lint`, `test` ×467, `build`,
`verify:leaks` 55 OK · 0 FAIL, `verify:chat-visibility` 4/4) en verde.

Sin cambios de comportamiento: la derivación es aditiva y nada de lo que hoy se
renderiza la usa todavía.

## 2026-09-05 — Informe de avalúo: rediseño visual, dos páginas carta sin `<doc-page>`

**Contexto**: segundo prompt del frente «Informe de avalúo». Conecta la tabla
de montos del prompt anterior (`AppraisalAmounts`, hasta acá desconectada de
toda UI) a la tarjeta, y la rediseña como dos páginas tamaño carta según
`docs/rediseno-v2/Informe Avalúo.dc.html`.

### 1 · `<doc-page>` no se porta — se reemplaza el pipeline de exportación

`docs/rediseno-v2/doc-page.js` es scaffolding de la herramienta de diseño
(Shadow DOM, `@page` print CSS): cero huella en `src/`, y no hay
`window.print()` ni `@media print` en ningún punto del repo. El export real
(`quote-appraisal-modal.tsx`) capturaba toda la card con `html-to-image` en un
único canvas alto y lo cortaba en franjas de píxeles para armar el PDF
(`jsPDF`, formato A4) — un corte que podía partir una fila de tabla a la
mitad.

Se reemplazó por **dos componentes React de tamaño carta fijo** (816×1056px,
8.5×11in @96dpi — `appraisal-page/appraisal-page-constants.ts`), cada uno
capturado por separado (`toCanvas` con `width`/`height` explícitos) y agregado
como su propia página `jsPDF({ format: 'letter' })`. El corte entre "resumen"
y "desglose" queda garantizado limpio porque es un corte de _componentes_, no
de píxeles. El bloque entero de slicing por altura de canvas se eliminó.

### 2 · Oficina es un informe de 1 página, no 2

Oficina tiene un único tramo (`venta`), que ya se ve completo en la barra
apilada y la tabla de la página 1 — una página 2 de desglose sería casi el
mismo contenido con mucho espacio vacío. El modal decide el conteo de páginas
por `data.amounts.tramos.length > 1`: si es 1, ni se monta
`AppraisalDetailPage` ni el PDF lleva una segunda página.

### 3 · El titular deja de ser `totalUsdBlue`

La card vieja mostraba `d.totalUsdBlue` como total principal. El rediseño usa
`data.amounts.totalUsd`/`totalBob` — el mismo par que ya es la fuente única de
verdad de la barra, los porcentajes y los subtotales (ver la entrada anterior)
— para que el número grande de la página 1 nunca pueda divergir del resto del
documento.

### 4 · Hallazgo de contraste: `--color-ink-faint` no sirve como texto acá

Midiendo contraste WCAG (luminancia relativa) sobre los hex de
`globals.css` en modo claro: `--color-ink-faint` (`#717c93`) da **4.19:1**
contra blanco, por debajo del piso de 4.5:1 que pide este documento.
`--color-ink-soft` (`#48526b`, 7.79:1) es el único gris "mudo" que se usa como
color de texto en las dos páginas; `ink-faint` queda reservado a relleno
(swatches y el cuarto color de segmento de la barra), nunca a texto — la
regla `-ink` de `CLAUDE.md` para hues de color aplicó también acá, aunque el
componente use hex hardcodeados y no `var()` (necesario para que
`html-to-image` capture colores computados literales).

### 5 · Nota de conversión mixta derivada, no escrita a mano

`describeRateBasis(tramos)` (nuevo, en `share/lib/quote-appraisal-amounts.ts`)
agrupa los tramos por `rateBasis` y arma la oración del footer de la página 2
a partir de eso. Evita un string fijo por origen, que mentiría en China
(3 tramos, agrupación distinta) u Oficina (1 tramo, sin mezcla).

### 6 · `totalUnified` — solo el campo TS, no la columna de BD

Se sacó `QuoteAppraisalData.totalUnified` (share/lib/quote-appraisal.ts) y sus
3 escrituras en los builders de `cotizaciones/lib/quote-appraisal.ts`: ningún
componente lo leía nunca (la card vieja tampoco). La columna de BD
`computed_total_unified` (solo la escribe el seed; el RPC `get_vehicle_estimate`
la expone pero ningún componente de UI lee `estimate.total_unified`) **queda
sin tocar** — dropearla implica migración + regenerar tipos + tocar el RPC,
sin relación directa con este rediseño visual. Follow-up pendiente, no
decidido a resolver acá. (Ojo: no confundir con `unifiedDollar`, un campo de
tipo de cambio en el mismo tipo, ni con `QuoteExportData.totalUnified` en
`share/quote-export.ts`, un tercer homónimo de otra feature — ninguno de los
dos se tocó.)

### 7 · Los dos `quote-appraisal-amounts.ts` homónimos — sin cambios

Se evaluó renombrarlos y se decidió dejarlos: es el mismo split intencional
que ya documenta la entrada anterior (tipos+sumas en `share/lib`, sin imports
de `cotizaciones`; builder de dominio en `cotizaciones/lib`), igual que el par
`quote-appraisal.ts`. Renombrar uno rompería la simetría con ese precedente ya
documentado en ambos README a cambio de nada.

### Verificación

`pnpm typecheck && pnpm run lint && pnpm test && pnpm build && pnpm
verify:leaks && pnpm verify:chat-visibility` en verde (472 tests, +5 nuevos de
`quote-appraisal-amounts.test.ts` para `describeRateBasis`; `verify:leaks` 55
OK · 0 FAIL; `verify:chat-visibility` 4/4).

**La verificación visual en vivo (Playwright headless contra `pnpm dev`,
pedida explícitamente: suma de anchos de la barra medida en el DOM, contraste
medido, piso tipográfico, tamaño exacto de página) no se completó.** El
formulario de login (`AdvisorLoginForm`) hace `signInWithPassword` vía
`onSubmit` con `e.preventDefault()`, pero en Chromium headless contra este
dev server el submit automatizado de Playwright disparó una navegación nativa
del `<form>` (recarga a `/auth/login?`, estado perdido) en vez de disparar el
handler de React — reproducible incluso esperando `networkidle` + 1.5s de
margen para hidratación. No se identificó la causa raíz (no parece ser un
defecto de este cambio: no toca `auth`) y no se investigó más a fondo por
límite de tiempo de esta sesión. `@playwright/test` se agregó como
devDependency temporal para este intento y se removió al cerrar — no quedó
como gate ni dependencia del repo. Punto pendiente: alguien con más tiempo
debería re-intentar esta verificación (o hacerla a mano en el navegador) antes
de dar el rediseño por probado extremo a extremo.

## 2026-09-05 — Cierre de la verificación pendiente: causa raíz del login en Playwright + las tres mediciones del informe de avalúo, automatizadas

**Contexto**: tercer prompt del frente «Informe de avalúo». Cierra el punto
pendiente que dejó la entrada anterior — no lo esquiva: la causa raíz del
login se diagnosticó de verdad, reproducida a demanda, con un fix real; y las
tres mediciones (barra, piso tipográfico, contraste) quedan como guardia
permanente en el gate, no como corrida manual.

### 1 · La causa raíz del login: no es hidratación tardía del handler — es la ausencia de handler antes de que el bundle cargue

Diagnóstico real, no teórico: `playwright` se agregó (esta vez permanente,
ver §3) y se instrumentó `AdvisorLoginForm` con un marcador de hidratación
temporal para medir, no adivinar. Resultado contra el `pnpm dev` real de este
repo, sin tocar Supabase ni la app: en condiciones normales (localhost, JS
servido en ~70-120ms) el login **nunca falló**, en ninguna estrategia de
espera probada (sin espera, `networkidle`, `load`, `networkidle` + 1.5s) — la
hipótesis de "networkidle resuelve antes de tiempo" no se sostiene tal cual:
`networkidle` sí espera correctamente a que el chunk JS termine de bajar,
incluso agregando latencia artificial de red con `context.route()`.

**La reproducción real necesitó simular una conexión lenta**, no solo apurar
el script: interceptando `**/_next/static/chunks/**` con un delay artificial
(`context.route`) y haciendo clic/tecleando _antes_ de que ese delay
terminara, aparecieron dos bugs distintos, los dos por la misma causa de
fondo — **el `<form>` no tiene `action`/`method`, y los `<input>` no tienen
`name`**, porque el submit siempre se manejó 100% por JS
(`onSubmit={onSubmit}` + `e.preventDefault()`). Si el clic ocurre antes de que
el bundle del cliente termine de descargarse **y ejecutarse** (`hydrateRoot`
todavía no corrió — no hay ni siquiera el listener delegado de React en la
raíz, la reproducción síncrona de eventos de la hidratación selectiva no
aplica si la hidratación ni empezó), no hay nada que intercepte el submit: el
navegador ejecuta su acción nativa, un GET a la URL actual — y como los
inputs no tienen `name`, ese GET no serializa nada. Resultado exacto:
recarga a `/auth/login?` (querystring vacío, no truncado en la nota anterior:
literalmente no hay nada que mandar), estado perdido — coincide al detalle
con el síntoma documentado la ronda pasada.

**Segundo bug, más sutil, encontrado en el camino**: si el usuario (o el
script) ESCRIBE en los campos durante esa misma ventana (antes de que React
hidrate), lo tecleado vive solo en el DOM — `email`/`password` siguen en su
`useState('')` inicial porque `onChange` todavía no está conectado. En el
instante en que React sí hidrata y el primer `setState` (el de "ya monté")
dispara un re-render, el input controlado se reconcilia contra el estado
vacío y el navegador le borra el valor tecleado — confirmado con un poll de
150ms sobre `input.value` durante la ventana de carga: el valor pasa de
`"owner@importadora.bo"` a `""` en el mismo tick en que el botón se habilita.
Es la hipótesis "hidratación incompleta cuando el script escribe demasiado
rápido" del pedido, confirmada — y le pasa igual a un usuario real tecleando
rápido en una conexión mala, no solo a un script.

**Ninguna de las dos es el `<form action={fn}>` de React 19** — este
componente no usa ese patrón (sigue siendo `onSubmit` clásico) — pero la
familia de bug es la misma: código que asume que un handler de React va a
interceptar un evento del DOM antes de que React haya tenido la oportunidad
de adjuntarlo.

**El arreglo, en `panel-form.tsx`**:

- Un flag `mounted` (`useState(false)`, `setMounted(true)` en un
  `useEffect(() => {}, [])`) deshabilita el botón de submit
  (`disabled={loading || !mounted}`) hasta que React confirma que ya montó y
  sus listeners están activos. Sin mismatch de hidratación: el server renderiza
  `mounted=false` y el primer render del cliente, antes del efecto, es
  idéntico. Un botón deshabilitado no dispara el submit nativo implícito por
  Enter tampoco (el spec de HTML no activa un botón submit deshabilitado).
- Dos `ref`s (`emailRef`/`passwordRef`) sobre los inputs, leídos **en el mismo
  efecto** que marca `mounted`: si ya hay algo tecleado en el DOM en ese
  instante, se siembra en `email`/`password` antes de que el re-render
  reconcilie el input controlado — evita el borrado silencioso descrito
  arriba. Tiene que ser el mismo efecto (no uno por separado): las dos
  llamadas a `setState` baten con `setMounted` en el mismo commit, así el
  render que enciende el botón ya usa el valor sembrado, no el `''` inicial.

**Verificado reproduciendo el bug y probando que el fix lo cierra**, con y sin
latencia artificial de red (0s / 3s / 8s de delay en los chunks): sin el fix,
clic inmediato con delay ⇒ recarga nativa a `/auth/login?`, confirmado con
`page.on('framenavigated')`; con el fix, el mismo clic inmediato queda
bloqueado por el botón deshabilitado (Playwright lo espera, como esperaría un
usuario real) y el login termina en `/dashboard` sin ninguna recarga nativa,
en los tres escenarios de latencia. Tecleado antes de hidratar: sin el fix, el
valor se borra al habilitarse el botón (confirmado con poll); con el fix,
sobrevive intacto.

### 2 · Las tres mediciones, permanentes: por qué no dependen de `pnpm dev` ni de login

`AppraisalSummaryPage`/`AppraisalDetailPage` son 100% presentacionales — props
→ JSX, paleta hardcodeada, cero `import` de Supabase ni de Next (confirmado
leyendo sus imports transitivos: solo React, `@/lib/utils#fmtUsd/fmtBob` y los
dos módulos puros de `quote-appraisal-amounts`/`quote-appraisal`, ninguno con
I/O). Eso permitió NO pasar por la app real para verificarlas — ni por el
login cuya fragilidad acababa de diagnosticarse, ni por `pnpm dev`:

- `scripts/appraisal-verify-fixtures.ts` arma un `QuoteAppraisalData` completo
  a mano por origen (USA: 4 tramos + `taxBase` + `aside`, con un tramo de
  0.10% a propósito — muy por debajo de `MIN_SEGMENT_WIDTH_PX`, para ejercitar
  el piso; China: 3 tramos, sin `taxBase`; Oficina: 1 tramo, sin página 2). No
  sale de `computeQuote` — a diferencia de `quote-appraisal-amounts.test.ts`,
  acá el objetivo es la medición visual, no la derivación de montos, que ya
  tiene su propio test contra el motor real.
- `scripts/appraisal-verify-entry.tsx` monta esos fixtures con los componentes
  reales (sin ningún doble) y expone `window.renderAppraisalPage`. Se
  empaqueta con `esbuild` (agregado como devDependency permanente) resolviendo
  el alias `@` a mano — sin Next, sin webpack, sin Tailwind (los componentes
  no la usan).
- `scripts/verify-appraisal-report.ts` (el script del gate,
  `pnpm verify:appraisal-report`) lanza Chromium headless (`playwright`, ahora
  devDependency permanente — la ronda anterior la había agregado y quitado
  como experimento; acá es infraestructura real de un guardia que corre
  siempre), inyecta el bundle en una página en blanco (`page.addScriptTag`,
  sin servidor HTTP de por medio) y mide:
  1. **Barra apilada**: `getBoundingClientRect()` de cada
     `[data-testid="appraisal-bar-segment"]` contra el track — con una
     salvedad real encontrada al construirlo: el track tiene un
     `border: 1px solid` y los hijos flex llenan su CONTENT box, 2px más
     angosta que el border-box que devuelve `getBoundingClientRect()` del
     contenedor — sin restar el borde, TODOS los orígenes fallaban por un
     diff sistemático de 2px, incluida Oficina con un solo segmento al 100%.
     No era un bug del componente, era medir el marco como si fuera relleno.
  2. **La misma medición sobre la captura real** (`toCanvas`, mismas opciones
     exactas que `captureCanvas()` en `quote-appraisal-modal.tsx`): escanea la
     fila de píxeles del centro de la barra ya rasterizada y cuenta corridas
     de color contiguas, comparando proporciones contra la medición del punto
     anterior. Es la única de las tres mediciones que se repite sobre el
     raster — la única con antecedente real de divergir entre pantalla y
     archivo (el pipeline viejo cortaba un canvas en franjas de píxeles).
  3. **Piso tipográfico y contraste**, sobre un recorrido de todos los nodos
     de texto del DOM real (`TreeWalker` + `getComputedStyle`) — el mismo DOM
     que `toCanvas` rasteriza, así que no hace falta medirlos otra vez sobre
     el PNG: estas páginas no tienen hoja de estilos de impresión aparte.

**Las tres se probaron rompiendo algo a propósito y revirtiendo**, como pide
la consigna: `display:'block'` en el track (rompe la barra, detectado: diff de
hasta 2154px y la captura solo ve 1 segmento en vez de 4), `inkSoft` a un gris
casi blanco (rompe contraste, detectado: 1.61:1 en decenas de nodos), y un
`fontSize` de 10 en un titular (rompe el piso, detectado con el nodo exacto).
Las tres fallas se revirtieron después y el guardia vuelve a dar 16 OK · 0
FAIL.

### 3 · El piso tipográfico medido reveló una brecha real — se resolvió redefiniendo el piso por rol, no bajándolo a ciegas

Medido contra el código real (no contra lo que el JSX "debería" decir): la
mayoría del texto secundario del informe (meta-fila, filas de la tabla de
tramos, footer, kickers en mayúscula) está entre 9px y 11px — por debajo del
`MIN_FONT_PX = 12` que el propio código declaraba desde la ronda anterior. No
es un caso raro: es la tipografía real de un documento ya construido y
revisado a simple vista. `MIN_FONT_PX` estaba declarado pero nada lo hacía
cumplir — exactamente lo que el pedido sospechaba.

Se decidió (opción elegida entre tres presentadas) **redefinir el piso por
rol de texto**, no bajarlo a ciegas ni reescribir toda la tipografía a
riesgo de romper el layout de una página de alto fijo con `overflow:hidden`
ya densa:

- `MIN_FONT_PX = 12` sigue siendo el piso por default — texto "de valor"
  (títulos, el monto grande, "Total en dólares" en la página 2).
- `MIN_LABEL_FONT_PX = 9` es el piso de texto "de tabla/etiqueta" — la
  densidad típica de un informe impreso (una tabla financiera corre más chica
  que sus titulares). Se marca **opt-in**, con `data-text-role="label"` en el
  contenedor (meta-fila, filas de la tabla de tramos, footer, kickers): un
  nodo nuevo sin marcar cae en el piso alto por default, nunca al revés —
  confirmado rompiendo esto también (un titular sin marcar a 10px lo detecta
  el guardia).
- Dos valores puntuales que sí quedaban en tierra de nadie (`valueStyle`
  fontSize 11 en los specs del vehículo, "Total en dólares" de la página 2 a 11) se subieron a 12 — un ajuste de 1px cada uno, sin riesgo de overflow, en
  vez de marcarlos como label cuando son genuinamente datos de valor.

Sin cambios visuales perceptibles: la densidad real del documento no se tocó,
solo se hizo explícito en el tipo de dato (`data-text-role`) lo que ya era
cierto en el diseño.

### 4 · Hallazgo que excede este frente: `--color-ink-faint` como texto, fuera del informe de avalúo

Pedido aparte, no una consecuencia del rediseño: dónde más se usa
`--color-ink-faint` como color de TEXTO (no relleno) en `src/`. Resultado del
grep (patrones `text-(--color-ink-faint)`, `text-[var(--color-ink-faint)]`,
`text-ink-faint`, `color: var(--color-ink-faint)`): **734 usos en 286
archivos**, prácticamente toda la app — `cotizaciones` (152), `logistica`
(84), `vehiculos` (80), `configuracion` (53), `leads` (51),
`components/ui` (49, el más preocupante: hints de formularios, badges "Sin
estado", tabs, paginación — infraestructura compartida por decenas de
pantallas) y el resto de las features en menor medida. Es, de lejos, el color
"mudo" por default de toda la UI — no un caso aislado.

Medido (mismo método WCAG que ya usó la ronda anterior para el informe de
avalúo): `--color-ink-faint` da **4.19:1 en modo claro** (`#717c93` sobre
blanco), por debajo del piso de 4.5:1 de WCAG AA — la misma cifra que ya
estaba documentada, ahora con el alcance real medido. **En modo oscuro no
falla**: `#9099ab` sobre `--color-surface` (`#232936`) da 5.08:1, y sobre
`--color-paper` (`#151922`) 6.14:1 — el problema es específico de modo claro,
no del token en abstracto.

**No se tocó ningún uso** — el pedido fue explícitamente medir el alcance
antes de decidir qué hacer, mismo criterio que ya se aplicó al hallazgo
original. Queda para una sesión aparte decidir si se sube el tono del token
en modo claro (afecta a las 286 pantallas de un saque) o si se audita
caso por caso cuáles de esos 734 usos son realmente "texto que alguien tiene
que leer" contra los que son decorativos/de apoyo.

### 5 · El hook de `pkill`: de prosa a barrera real

CLAUDE.md ya prohibía `pkill` por patrón amplio (incidente real: mató el
`next dev` de este repo y el de `coramo` a la vez), pero alguien lo volvió a
correr al día siguiente de agregar la línea — la prosa no alcanza como
barrera cuando nadie la relee antes de teclear el comando.

`.claude/settings.json` (nuevo, del repo — no `settings.local.json`, que no
se versiona en el equipo) suma un hook `PreToolUse` sobre `Bash`: si el
comando matchea `pkill`/`killall` como palabra completa (con límites de
espacio/`;`/`&`/`|` alrededor, para no falsear con un archivo que se llame
"pkill" en el path), lo bloquea con `hookSpecificOutput.permissionDecision:
"deny"` y un mensaje que sugiere la alternativa acotada que ya documentaba
CLAUDE.md: matar el PID exacto capturado al arrancar (`... & echo $!`) o
`lsof -ti:<puerto> | xargs kill` acotado al puerto de este proyecto. Un `kill`
sobre un PID puntual o ese `lsof | xargs kill` acotado por puerto **no** se
bloquean — el hook mira específicamente `pkill`/`killall` (coincidencia por
nombre/patrón contra TODOS los procesos), no `kill` en general.

Probado en vivo, no solo leído: `pkill -f "definitely-not-a-real-process..."`
(inofensivo — no matchea ningún proceso real) fue bloqueado por el hook con el
mensaje esperado; `lsof -ti:1 | xargs -r kill` corrió sin bloquear.

### Verificación

`pnpm typecheck && pnpm run lint && pnpm test && pnpm build && pnpm
verify:leaks && pnpm verify:chat-visibility && pnpm verify:appraisal-report`
en verde (472 tests sin nuevos — este frente no tocó lógica de negocio;
`verify:leaks` 55 OK · 0 FAIL; `verify:chat-visibility` 4/4;
`verify:appraisal-report` 16 OK · 0 FAIL en USA/China/Oficina, pantalla y
captura real). El punto pendiente que dejó la entrada anterior
("re-intentar esta verificación... antes de dar el rediseño por probado
extremo a extremo") queda cerrado: la causa raíz del login está diagnosticada
y arreglada (no es un problema de este frente — es un bug real y general del
formulario de login, corregido acá porque fue el método de verificación de
los siete frentes de este rediseño), y las tres mediciones corren solas,
siempre, sin depender de `pnpm dev` ni de una sesión de navegador manual.

## 2026-09-05 — Cuenta especial USA entra a la base de la comisión por giro

**Problema**: en `computeQuote()` (`usa/lib/build-quote-usa.ts`), la comisión
por transferencia (`computed_transfer_usa`, "comisión por giro") se cobraba
como `(auction + fees) * transfer_percent`. La cuenta especial USA
(`special_usa_account`, un cargo adicional opcional) se calculaba más abajo
en la función y se sumaba directo a `usdCosts`, sin pasar nunca por esa
multiplicación — es decir, cuando estaba habilitada, su monto no pagaba
giro, aunque conceptualmente es dinero que también se transfiere a USA.

**Qué se cambió**: se adelantó el cálculo de `specialUsa` para que quede
declarado antes de `transferUsa`, y se lo sumó a la base de la comisión:

```ts
const fees = input.auction > 0 ? input.auction * input.fees_percent : 0
const specialUsa = input.special_usa_account_enabled
  ? (input.special_usa_account ?? 0)
  : 0
const transferUsa = (input.auction + fees + specialUsa) * input.transfer_percent
```

`usdCosts` sigue sumando `specialUsa` una vez como costo en sí — eso es
aparte de que también entre a la base de la comisión, no es doble conteo:
una cosa es el monto de la cuenta especial como gasto, otra es el % de
comisión que ese monto genera. `hybrid_export_cost` se dejó deliberadamente
fuera de esta base — nunca estuvo, y no es parte de este cambio.

Con la cuenta especial deshabilitada, `specialUsa` sigue gateado a `0`
(gate preexistente, sin tocar), así que `(auction + fees + 0) *
transfer_percent` da el mismo número, byte a byte, que antes del cambio —
no hizo falta ninguna rama condicional nueva.

**Verificación previa al cambio**: `usa/lib/` no tenía un solo `.test.ts`.
Antes de tocar la fórmula se escribieron 16 tests de caracterización
(`usa/lib/build-quote-usa.test.ts`) que fijan el comportamiento _anterior_
de `computeQuote`/`defaultInputs`/`quoteInsertRow` — cuenta especial
habilitada/deshabilitada, fees, FOB, CIF, impuestos, póliza, garantía de
participación, tipo de cambio, `constants_snapshot` — corridos en verde
contra el código viejo. Después del cambio sólo se actualizó el número del
test que caracterizaba explícitamente el bug (`'HOY: ... no entra a la
base'`); el resto siguió en verde sin tocarlo.

**Un test aguas abajo sí se movió, y no estaba anticipado en el primer
barrido**: `cotizaciones/lib/quote-appraisal-amounts.test.ts` tenía una
aserción (``hybrid_export_cost` y la cuenta especial entran al tramo de
cargos USA`) que comparaba una cotización con cuenta especial + costo
híbrido contra una sin ninguno de los dos, asumiendo que el delta era
exactamente `2500 + 1000` (los montos crudos). Con el fix, el delta real
es `2500 + 1000 + (1000 * transfer_percent)` — la cuenta especial generó
además su propia comisión. Se corrigió a un valor derivado
(`1000 * PROTOTYPE_INPUTS.transfer_percent`) en vez de un literal, con un
comentario explicando por qué el delta ya no es la suma simple, y se sumó
un caso nuevo: cuenta especial habilitada con monto en `0` debe dar
exactamente lo mismo que deshabilitada (no una comisión de más sobre cero).

**Consumidores aguas abajo revisados uno por uno, ninguno recalcula la
comisión por su cuenta** (todos leen `computed_*` ya congeladas):
`usa/lib/build-quote-usa-export-data.ts`, `usa/lib/export-data.ts`,
`cotizaciones/lib/build-editor-quote.ts` y
`cotizaciones/lib/quote-appraisal-amounts.ts` (el que arma el avalúo de
verdad — no confundir con el archivo homónimo `share/lib/quote-appraisal-amounts.ts`,
que sólo tiene helpers de suma sin fórmula propia). Detalle en
`docs/INVENTARIO-COTIZACIONES.md` §5 bis.

**Cotizaciones ya emitidas**: confirmado que están congeladas. No hay
job, trigger ni función de Postgres que recalcule `computed_*` sobre filas
guardadas — las únicas dos escrituras posibles son `saveQuote`/`updateQuote`
en `usa/actions/quotes.ts`. La única forma de que un total ya entregado
cambie de número es reabrir la cotización en el wizard de edición
(`quote-edit-prefill.ts` arma el estado desde los inputs crudos, no desde
`computed_*`) y guardar: `updateQuote()` siempre volvió a llamar a
`computeQuote()` y sobreescribe todas las `computed_*`, aunque el asesor no
cambie nada — eso ya pasaba antes de este fix. Lo que cambia es que, si esa
cotización tenía la cuenta especial habilitada, ese re-guardado ahora sí
mueve el total hacia arriba (en `special_usa_account * transfer_percent`),
cosa que antes no ocurría porque la base no la incluía. China no se ve
afectado ni por alcance ni por construcción: `toPolizaInputs()`
(`china/lib/build-quote-china.ts`) nunca setea `special_usa_account_enabled`
y además descarta el `computed_transfer_usa` de la llamada a `computeQuote`
que hace para la póliza (calcula su propia transferencia aparte).

**Por qué mover el orden del cálculo y no una fórmula nueva en paralelo**:
la cuenta especial es, en la práctica, otro monto que sale de USA y se gira
igual que la subasta — no hay razón de negocio para que quede exento de la
comisión por giro sólo por el orden en que se escribió el código
originalmente. Mover el `const` es el cambio mínimo que logra el
comportamiento correcto sin introducir una segunda rama de fórmula ni
parámetros nuevos en `app_settings`/`quote_formula_versions` (fuera de
alcance a propósito: es un cambio de estructura de la fórmula, no de sus
parámetros).

## 2026-09-05 — Editor de artes: el arrastre de un nodo paneaba la cámara, y el modelo de herramientas/teclado

**El bug reportado, confirmado antes de tocar nada** (el pedido pedía
confirmar o descartar la hipótesis, no acomodar el código a ella): en
`editor-canvas.tsx` el `<Stage>` cuelga `onDragStart`/`onDragEnd`
(`handlePanDragStart`/`handlePanDragEnd` de `share-editor.tsx`). Konva
burbujea `dragstart`/`dragend` desde el nodo arrastrado hacia arriba por el
árbol (nodo → layer → Stage) — no es un mecanismo aparte del que ya usa
`onMouseDown`/`onTouchStart` para deseleccionar (`editor-canvas.tsx:130-139`,
`e.target === e.target.getStage()`), es el mismo bubbling de Konva, solo que
nadie lo estaba filtrando en los handlers de paneo. `handlePanDragEnd` leía
`e.target.x()`/`e.target.y()` sin comprobar qué disparó el evento: cuando el
evento burbujeaba desde un nodo, `e.target` era ese nodo, no el `Stage`, así
que su posición en px lógicos del doc se escribía directo como `panOffset` de
cámara — de ahí que la cámara saltara "en cualquier dirección" (no es un
delta, es la posición absoluta del nodo sustituyendo al offset).
`handlePanDragStart` tenía la misma exposición, más silenciosa: sacaba
`viewMode` de `'fit'` con cualquier arrastre de nodo, no solo con un paneo
real, perdiendo el auto-ajuste sin salto visible inmediato.

**Bug bonus, mismo root cause, no reportado por el usuario**: las manijas
internas del `Transformer` (para redimensionar) son a su vez nodos
`draggable` dentro del mismo árbol del `Stage`, así que **redimensionar un
nodo con las manijas también disparaba el mismo salto de cámara** antes de
este fix. El guard es agnóstico a qué produjo el bubbling — nodo de
contenido o manija de transformación —, así que lo resuelve igual sin código
extra.

**El fix es un guard, no dejar de escuchar**: `if (e.target !==
e.target.getStage()) return` al principio de ambos handlers — mismo idioma
que el archivo ya usaba para deseleccionar. Con `panMode`/`isHandActive`
controlando `Stage.draggable` y `node.draggable` de forma mutuamente
excluyente (nunca hay un arrastre de Stage y de nodo al mismo tiempo), el
guard es la pieza que faltaba: un paneo real siempre tiene `e.target ===
Stage`; un arrastre o redimensión de nodo, ahora, nunca llega a tocar la
cámara.

**Modelo de herramientas: persistente vs. transitorio, separados de
verdad**. Antes, `panMode` (booleano) hacía dos trabajos a la vez: controlar
el paneo del lienzo y anular `onSelect` — mezclando "qué herramienta está
elegida" con nada de transitoriedad, porque no existía. Se sumó
`spacePanning` (`useState`, transitorio, solo mientras se mantiene apretado
el espacio) sin que `tool: 'mover' | 'mano'` (persistente) se entere nunca de
él: `isHandActive = tool === 'mano' || spacePanning` es la única derivación
nueva, y reemplaza los tres sitios que antes leían `tool === 'mano'` para
controlar el lienzo (cursor, `panMode` de `EditorCanvas`, anulación de
`onSelect`). El botón de mano en `zoom-controls.tsx` sigue reflejando **solo**
`tool` (no `isHandActive`): mantener espacio no debe iluminar el ícono de la
herramienta persistente, igual que Photoshop. Por construcción, soltar el
espacio nunca puede pisar la herramienta persistente elegida — no hay ningún
código que escriba `tool` desde `spacePanning`.

**T no se convirtió en una tercera herramienta persistente** (decisión
confirmada con el usuario antes de escribir código, dos opciones concretas
sobre la mesa): la barra ya tenía Texto/Rectángulo/Elipse como accesos
directos de un solo golpe, sin estado "apretado" — a diferencia de
mano/mover, que sí lo tienen. `T` dispara la misma acción que clickear
"Texto" (inserta un nodo de texto centrado y lo selecciona), sin agregar un
tercer valor al union de `tool` ni inventar una interacción de "click para
crear" que hoy no existe para ningún tipo de nodo — coherente con el propio
punto de extensión que el README ya documentaba ("modo dibujo por arrastre"
es un pedido aparte, no este). `Ctrl/Cmd+D` duplica con un offset de +16px en
x/y (también confirmado con el usuario) — sin eso el clon queda apilado
exacto sobre el original y parece que no pasó nada.

**Todo el mapeo tecla→acción vive en un módulo puro nuevo**
(`editor/lib/keyboard.ts`, `isEditableTarget`/`resolveKeydownAction`), mismo
criterio que ya usaba `lib/zoom.ts` para la matemática de cámara: el repo
corre sus tests con `environment: 'node'` (vitest, sin jsdom/RTL), así que
cualquier lógica de decisión que necesite test tiene que poder llamarse con
objetos planos, no con `KeyboardEvent`/DOM real — `keyboard.test.ts` (18
casos) cubre cada atajo, `mod` con Ctrl y con Meta, y que una combinación sin
mapeo devuelva `null`. `share-editor.tsx` solo ejecuta la acción resuelta;
filtra cuándo NO debe correr (`isEditableTarget(e.target)` — ahora cubre
también `SELECT`, no solo INPUT/TEXTAREA/contentEditable — o con el modal de
guardar plantilla abierto) antes de resolver nada.

**Consolidar el listener obligó a memoizar una cadena de handlers que antes
no lo estaban** (`react-hooks/exhaustive-deps`, `0 warnings` exigido por
CLAUDE.md): el nuevo `useEffect` depende de `handleAdd`/`handleDuplicate`/
`handleFit`/`zoomFromCenter`, que eran funciones re-creadas en cada render
sin problema porque solo se llamaban desde JSX. Envolverlas en `useCallback`
para que el effect no las re-registrara en cada render arrastró a
`handleSelect` (llamada por `handleAdd`/`handleDuplicate`) a memoizarse
también — cadena de 5 funciones, no una lista de deps ignorada con un
`eslint-disable`.

**Verificado end-to-end con Playwright headless contra el dev server real ya
corriendo** (login `owner@importadora.bo`/`password123` de seed, dos
cotizaciones de seed, sin arrancar un segundo `next dev` — se reusó el que ya
estaba en el puerto 3000 de este repo, por la regla de no pisar procesos de
otros proyectos en esta máquina): arrastrar un nodo con "mover" lo mueve y el
marco del doc (fondo, textos, logo) queda pixel-idéntico en pantalla antes y
después (el bug, confirmado corregido); herramienta mano y espacio mantenido
panean sin seleccionar ni deseleccionar nada, y soltar el espacio a mitad de
un arrastre no lo corta ni deja `spacePanning` trabado; un nodo pegado por
JSON con `locked: true` no se mueve un solo px con "mover" **ni** con la mano
(la cámara sí panea, confirmando que ambos casos conviven sin pisarse);
`Ctrl/Cmd+0` re-encuadra tras haber paneado; flechas/Shift+flechas,
`Ctrl/Cmd+D`, `Ctrl/Cmd+Z`/`Ctrl/Cmd+Shift+Z` y `Escape` producen las
transiciones de estado esperadas (confirmado además que deshacer la
inserción de un duplicado seleccionado deja `selectedId` apuntando a un nodo
que ya no existe — el inspector lo muestra como "sin selección" porque
`selectedNode` no lo encuentra por id; comportamiento preexistente del
diseño de historial — la selección no vive en el historial a propósito — no
introducido por este cambio); escribir "Toyota V H t" con foco real en el
`<textarea>` del inspector de un nodo de texto no disparó ningún atajo (ni
`Delete`, ni cambio de herramienta, ni `Escape` deseleccionando) — quedó
escrito literal, y `Delete` en el lienzo sin foco en un input sí sigue
borrando el nodo seleccionado; un arrastre con eventos táctiles sintéticos
(`TouchEvent` real, no solo `mouse.move`) sobre el mismo nodo lo selecciona y
mueve sin tocar la cámara, mismo camino de código que mouse; exportar PNG
justo después de panear/zoomear sigue dando exactamente 1080×1920 (medido
desde el header `IHDR` real del archivo descargado, no asumido) — confirma
que `renderPng` seguía reseteando el `Stage` a identidad antes de rasterizar,
sin que este cambio lo tocara.

**Fuera de alcance, anotado, no construido** (mismo criterio que el propio
README ya usaba para el resto del prototipo): atajos `R`/`E`
(rectángulo/elipse) — no estaban en la lista mínima pedida, se agregan
después con el mismo patrón que `T` si hace falta; la lectura flotante de
selección y el cartel de ayuda del prototipo — UI nueva, expresamente fuera
de este pedido; mostrar/ocultar y bloquear una capa desde `layers-panel.tsx`
— sigue sin control en la UI, ya documentado como punto de extensión antes de
este cambio; el riesgo de `Transformer._proxyDrag` con selección múltiple
(comentario existente en `editor-canvas.tsx`) — no aplica porque no existe
selección múltiple todavía.

`pnpm typecheck && pnpm run lint && pnpm test && pnpm build` en verde (546
tests, +18 nuevos de `keyboard.test.ts`).

---

## 2026-09-05 — Una tarea puede nacer en la agenda, sin conversación

**Migración**: `20260905020000_standalone_tasks.sql`. **No toca ninguna
policy** — es una función nueva, un índice y un `CREATE OR REPLACE` de
`reassign_task`.

**Problema**: toda tarea nacía en el chat. `create_chat_task`
(`20260904060000`) exige `p_conversation_id` y valida al responsable contra la
membresía de la conversación. El `COMMENT` de la tabla bendecía el caso
contrario desde el primer día ("una tarea sin mensaje de origen es válida y la
ve su asignado y su creador"), pero no había forma de crearla ni regla para
reasignarla — y la regla es lo difícil, porque `assignee_id` es una **columna
que otorga lectura**.

### 0 · Lo que se midió antes de diseñar nada

Cuatro hechos contra Postgres local (`docker exec supabase_db_ip psql`, todo en
`BEGIN … ROLLBACK`). Los cuatro cambiaron el diseño:

1. **El callejón sin salida es real.** Con `reassign_task` tal cual estaba, la
   creadora de una tarea sin ficha (`19000000-…-0001` del seed) no puede
   pasarla a un tercero: el `EXISTS` contra `chat_messages` da false, así que
   sólo califican el creador y el responsable actual. Y el error que recibe
   **miente**: `El responsable tiene que ser miembro de la conversación de la
tarea`, sobre una tarea que no tiene conversación.
2. **`"tasks: leer"` ya dice exactamente lo que el producto quiere.** Sin
   ficha, `can_access_task()` es false siempre, así que las otras dos ramas
   son literalmente "responsable + creador". **No hizo falta agregar ninguna
   rama**, y no se agregó: la tentación era justamente ésa.
3. **`"tasks: insertar"` ya acepta cualquier responsable.** Un
   `POST /rest/v1/tasks` con el `assignee_id` de quien sea pasa hoy (la policy
   sólo exige `created_by = auth.uid()` y no bloqueado; los `GRANT` de INSERT
   nunca se tocaron) y ese tercero lee la tarea. O sea: el "gate de alta" que
   parecía faltar no existe, y una validación que viviera sólo en una RPC
   habría sido decorativa — la crítica exacta que `20260904090000` le hace a
   la ronda anterior.
4. **`delete_chat_message` es borrado SUAVE**: la fila de `chat_messages`
   sobrevive con `deleted_at` seteado. Esto es lo que hace que "nació suelta" y
   "nació en el chat y le borraron la ficha" sean estados distinguibles, y sin
   eso el punto 2 de más abajo no tendría cómo cerrarse.

### 1 · A quién se le puede asignar una tarea suelta al crearla

**A cualquiera del padrón: la misma respuesta que `events`, y a propósito NO su
mecanismo.**

El picker de destinatarios de agenda (`getAgendaCalendarData`) ofrece
`role='advisor' + is_active + !is_blocked` — todo el padrón, sin recorte de
equipo — y **nadie lo valida del lado del servidor**: `"event_recipients:
insertar"` mira al creador del evento, nunca al destinatario. Esa laxitud es
defendible y aplica igual acá, porque **al crear, asignar no concede acceso a
un secreto**: la fila no existía un microsegundo antes y todos sus campos los
tipeó el propio asignador. Es desclasificación de contenido propio, la figura
que `20260904070000` ya deja fuera de alcance ("lo que se cierra es el
BOOTSTRAP").

**Por qué no se copió `visibility` + `event_recipients`**: existen porque un
evento tiene N audiencias y un escalón `public` de toda la organización. Una
tarea tiene **un** responsable (`assignee_id NOT NULL`; el propio `COMMENT` de
la columna ya dice que N responsables serían otra tabla) y `"tasks: leer"`
**rechaza a propósito** la rama admin/owner, porque el título de una tarea
puede traer el texto de un mensaje directo. Meterle un `visibility` a `tasks`
reintroduciría exactamente la composición que esa policy rechazó.

**Consecuencia: `"tasks: insertar"` queda sin tocar, y es una decisión.** Dos
motivos, los dos estructurales: (a) **a la hora del INSERT toda tarea es
todavía suelta** — la ficha se inserta en la sentencia siguiente —, así que la
policy no puede distinguir origen y cualquier predicado nuevo le pegaría igual
a las tareas del chat; (b) uno que exigiera "no bloqueado" en el destino **sí**
cambiaría el comportamiento del chat: `Pedro Bloqueo` es miembro de dos
conversaciones del seed y hoy `create_chat_task` lo acepta.

### 2 · Reasignar: la rama del creador, y por qué no reabre la regla

La regla de `20260904090000` —**reasignar no puede conceder acceso**— queda
intacta. Se le suma **una** rama: si el llamante es **el creador** y la tarea
**nunca tuvo ficha**, puede pasarla a cualquiera del equipo. Tres razones, en
orden de peso:

1. El creador **redactó** el contenido de una tarea suelta. Pasarla es
   desclasificación de lo propio, no bootstrap.
2. **Ya podía llegar al mismo estado final** (hecho 3 de arriba): `delete_task`
   - un INSERT nuevo con el responsable que quiera. Prohibir la reasignación no
     protegía nada — obligaba a un camino peor, que pierde el `id`, el
     `created_at` y el historial de la fila.
3. Las tareas del chat quedan afuera **por construcción**: la rama sólo se
   evalúa cuando `is_standalone_task()` da true, y para ellas nunca lo da. La
   rama del chat quedó byte por byte la de `20260904090000`.

Lo que la rama **no** permite: que el **responsable actual** reparta a un
tercero algo que no escribió. Ése sí sería el regalo de lectura de siempre.

**La puerta de al lado, cerrada antes de abrir ésta.** `is_standalone_task()`
consulta `chat_messages` **sin filtrar `deleted_at`**, al revés que
`can_access_task()`. Si filtrara, `delete_chat_message` sería un paso de
**lavado**: borrás la ficha, la tarea de chat "pasa a ser suelta", y su creador
puede repartirle a un tercero un título que el prototipo precarga con el texto
del mensaje — justo lo que `"tasks: leer"` evita al no tener rama admin/owner.
Es la línea más importante de la migración, y por eso tiene test en los dos
niveles (forma y comportamiento).

Por el mismo motivo `is_standalone_task()` es `SECURITY DEFINER`, y acá el
atributo es **correctitud, no costo**: bajo RLS `authenticated` no ve las
fichas borradas (`"chat_messages: leer"` exige `deleted_at IS NULL`), así que
un `INVOKER` contestaría "es suelta" justo en el caso que debe dar false.

El índice `idx_chat_messages_task_any` existe sólo porque
`idx_chat_messages_task` es único **parcial** sobre `deleted_at IS NULL` y esta
consulta a propósito no lleva ese filtro: medido con `EXPLAIN`, era `Seq Scan`.
Misma forma que `idx_chat_messages_event`, que ya es este índice para eventos.

### 3 · `due_at`: la agenda lo exige, la columna sigue `nullable`

Lo exige porque el punto de entrada es un calendario, y crear algo desde el
calendario que no aparece en el calendario es un callejón visible. La columna
no cambia porque las tareas del chat siguen pudiendo no tener fecha y las
existentes no se migran.

**La validación vive en la Server Action, no en SQL, y acá eso es correcto**:
`due_at` no aparece en ninguna policy, así que no otorga permisos — es el
criterio exacto con el que `20260904090000` decidió qué columnas podían
quedarse en el `GRANT UPDATE` ("`status/title/description/due_at` siguen
abiertos: ninguna de las cuatro aparece en una policy"). Una regla de producto
va donde vive el producto. La asimetría también es la barata: relajarla después
es trivial, endurecerla después rompe llamadores.

### 4 · Sin RPC de alta

`createAgendaTask` inserta directo, como `createEvent` justo arriba. El
criterio del repo para justificar una RPC —atomicidad multi-tabla, o un permiso
que RLS no puede expresar— no aplica: una tarea suelta es **una** fila, y el
motivo por el que `create_chat_task` sí es RPC es que escribe `tasks` y
`chat_messages` juntas. `reassignAgendaTask` sí envuelve la RPC, porque
`assignee_id` no está en el `GRANT UPDATE` y no hay otro camino — es además el
wrapper que `src/features/chat/README.md` ya anotaba como faltante.

### Verificación

El callejón sin salida y los tres hechos que lo rodean se **reprodujeron antes**
de escribir nada (§0). La regresión quedó automatizada en los dos niveles:

- **`scripts/leak-guardrails-smoke.sql`, bloque `CHAT-7`** (`pnpm verify:leaks`),
  10 aserciones nuevas: la línea base (un tercero no lee una tarea suelta
  ajena); el responsable actual **no** puede pasarla a un tercero; un ajeno no
  puede reasignar; el destino bloqueado y el inactivo rechazados; el creador
  **sí** puede y el destino pasa a leerla de verdad; y `CHAT-7d`, el lavado —
  borrar la ficha de una tarea de chat no la convierte en suelta ni deja que su
  creador la reparta. Total: **65 OK · 0 FAIL** (eran 55). Las 4 aserciones de
  `CHAT-4` siguen en verde **sin tocarlas**: ahí el llamante es Sofía
  (responsable, no creadora) y la tarea tiene ficha viva, así que la rama nueva
  no se activa por partida doble.
- **`src/features/agenda/lib/standalone-task-scope.sql-parity.test.ts`**, 15
  tests estáticos sobre el texto de las migraciones: que `is_standalone_task`
  no mencione `deleted_at`, que sea `DEFINER`, que la rama nueva exija las
  **dos** condiciones (tarea suelta **y** llamante = creador), que la rama del
  chat conserve su `m.deleted_at is null`, que `assignee_id` **no** haya vuelto
  al `GRANT UPDATE`, que `"tasks: leer"` siga con tres ramas y ninguna más, y
  que `create_chat_task`/`can_access_task` no se hayan tocado.

**Y se comprobó que no pasan por vacuidad**, con el método de las rondas
anteriores: con `is_standalone_task` redefinida _con_ el filtro `deleted_at is
null`, `CHAT-7d` da `FAIL` dos veces (`delete_chat_message lavo una tarea de
chat en suelta` y `la fuga … esta reabierta por la puerta de al lado`); sin el
guard del creador, `CHAT-7a` da `FAIL`. Los tres asserts equivalentes del
parity test también caen en rojo al romper cada invariante a mano.

`pnpm lint && pnpm typecheck && pnpm test && pnpm build` en verde (563 tests,
+15 nuevos), con la migración aplicada en local.

### Fuera de alcance, anotado

- **`"tasks: insertar"` sigue aceptando cualquier `assignee_id`** por
  PostgREST. Es la misma laxitud que `"event_recipients: insertar"` ya tiene
  para eventos, y por el mismo motivo de fondo (al crear, elegir destinatario
  es elegir la audiencia de algo que uno acaba de escribir). Cerrarla sin tocar
  el comportamiento del chat no es posible hoy: la policy no puede distinguir
  origen en el momento del INSERT. Queda dicho, no arreglado.
- **Nada de UI ni de calendario**: la agenda no muestra tareas todavía. Las
  tres vistas posicionan por `starts_at`, y `tasks.due_at` no tiene equivalente
  en la grilla. Tampoco se agregó la query de lectura.
- **No se regeneró `docs/rbac/baseline.csv` ni `baseline-policies.sql`**: esta
  migración no toca ninguna policy, y los dos artefactos ya venían
  desactualizados de rondas anteriores — regenerarlos acá mezclaría este cambio
  con esa deriva previa.

## 2026-09-05 — Panel de detalle de la conversación + renombrar grupo: "Equipo completo" deja de ser editable, no solo no-renombrable

El prototipo (`docs/rediseno-v2/Chat Interno.dc.html:201-240`, `verPanel`)
diseña un panel lateral con roster + "Eventos y tareas de este chat" + una
nota de regla al pie, pero nunca contempla renombrar un grupo. Se pidió
igual, con reglas ya decididas: solo el creador, nunca "Equipo completo",
nunca un directo, nunca una cuenta bloqueada.

**Premisa a corregir antes de tocar nada**: se asumió que
`chat_conversations` no tenía `GRANT UPDATE` para `authenticated` y que
habría que abrirlo siguiendo el idioma REVOKE-primero de
`20260904090000_tasks_assignee_no_writable.sql`. Leyendo la migración
directamente: `20260904010000` (sección 10) ya deja
`GRANT UPDATE (name, is_everyone) ON TABLE public.chat_conversations TO
authenticated`, y el `COMMENT` de `is_everyone` (`20260904020000`) ya razona
por qué `name` es seguro en ese GRANT — no aparece en ninguna policy. Tocar
el GRANT hubiera sido repetir un idioma que no hacía falta acá; el hueco
real era otro.

**El hueco real**: `"chat_conversations: editar"` (`USING created_by =
auth.uid()`) no distinguía `is_everyone`, y el gate de rol de
`20260904020000` solo exige que quien DEJA la fila en `is_everyone = true`
sea admin/owner — algo que el creador de "Equipo completo" ya es por
construcción (`"chat_conversations: insertar"` exige lo mismo). Ese gate
protegía el slot único contra un asesor cualquiera, no protegía el NOMBRE
contra su propio creador legítimo. "Es del sistema" (regla de negocio) no
tenía dónde vivir todavía.

**El cierre** (`20260905030000_chat_rename_conversation.sql`): agregar
`AND NOT is_everyone` al `WITH CHECK` de `"editar"`, con `ALTER POLICY` (no
`DROP + CREATE`, mismo motivo que ya documentó `20260904020000` — no deja la
policy sin `WITH CHECK` ni un instante). Efecto: la fila `is_everyone = true`
deja de aceptar cualquier UPDATE, no solo el rename — la lectura correcta de
"es del sistema", y no pierde ningún caso legítimo porque hoy nadie tiene una
acción que edite otra columna de esa fila. `USING` no se tocó: sigue sin
rama admin/owner, así que "admin y dueño no renombran grupos ajenos" ya se
cumple sin código nuevo (mismo criterio que `20260904010000` ya fijó para
UPDATE/DELETE en general). Un directo tampoco necesitó SQL nuevo:
`chat_conversations_name_chk` ya exige `name IS NULL` para `kind = 'direct'`,
así que un intento revienta con `23514` — la UI simplemente no ofrece
renombrar ahí.

**Guardrail nuevo** (`CHAT-8` en `leak-guardrails-smoke.sql`, con los ids
reales del seed): `8a` Carlos (creador Y owner de "Equipo completo") intenta
renombrarla → `insufficient_privilege`; `8b` Laura (creadora de "Comercial",
un grupo normal) renombra con éxito — control positivo de que el cierre no
se llevó puesto el caso legítimo, mismo espíritu que `CHAT-2`; `8c` Carlos
(miembro de "Comercial" pero no su creador, aunque es owner) no puede — 0
filas afectadas, sin excepción, confirmando que `USING` no se aflojó.

**Panel de detalle**: dos queries nuevas —
`getChatConversationRoster(conversationId)` (roster completo, incluye a
quien pide, con rol/`is_blocked`/`is_active`; deliberadamente NO reemplaza a
`getChatConversationMembers`, que excluye al que pide y alimenta el
checklist de `ChatCreateModal` con un contrato distinto) y
`getChatConversationAgendaItems(conversationId)` (reusa
`hydrateChatMessages`, no reimplementa `can_access_event`/`can_access_task`;
descarta fichas que no hidrataron — acceso revocado — en vez de mostrar un
placeholder, distinto de `MessageCard` porque acá es un resumen, no el
hilo). La nota de regla al pie reusa `resolveChatEventVisibility`/
`explainChatEventVisibility` (`chat/lib/event-visibility.ts`) alimentadas
con "todos marcados", el mismo default que ya usa `ChatCreateModal` — no
reimplementa la regla de visibilidad una tercera vez.

Un bloqueado o dado de baja en el roster se muestra como tal (`badge
badge-rust` + `opacity-65`, mismo tratamiento que
`equipo-table.tsx`/`equipo-card-list.tsx`), nunca se filtra: "Equipo
completo" los incluye a propósito (`createEveryoneConversation`, seed).

El panel abre/cierra con `?info=` vía `useUrlState` (genérico,
`src/hooks/use-url-state.ts`), no un `useState` local — a diferencia del
widget flotante (estado local porque su conversación activa "no le
pertenece" a la URL de `/chat`), acá sí hay una URL de la que depender.
`shallow: true` evita repetir el fetch de servidor al togglear: los datos
del panel ya viajaron con la página. En mobile el mismo elemento (`absolute
inset-0`, sin breakpoint nuevo — el existente `lg:` alcanza) reemplaza la
conversación en vez de convivir con ella, angostándose a una franja de
288px superpuesta solo al hilo recién en `lg:`.

`pnpm lint && pnpm typecheck && pnpm test (596) && pnpm build &&
pnpm verify:leaks (68 OK · 0 FAIL) && pnpm verify:chat-visibility` en verde
tras un `supabase db reset` limpio. Verificado además visualmente con
Playwright contra el dev server real (login como creadora/no-creadora/owner,
rename de punta a punta, "Equipo completo" sin lápiz, directo sin sección
Miembros, estado vacío de fichas, viewport de 380px).

### Fuera de alcance, anotado

- **Agregar/quitar miembros de un grupo ya creado**: otra superficie de
  escritura, explícitamente pedida aparte.
- **El mismo panel en el widget flotante**: el prototipo nunca lo dibuja
  dentro de `esWidget` (`Chat Interno.dc.html:244-339`) — no es una omisión
  de esta pasada, es su propio diseño.
- **Borrar o reasignar un evento/tarea desde el panel**: el panel es de
  solo lectura para las fichas; `delete_event`/`delete_task`/`reassign_task`
  ya existen mencionados como pendientes en el README de `chat`, sin
  wrapper `'use server'` todavía.
- **`"chat_conversations: eliminar"`**: no se tocó — no existe ninguna
  acción que borre una conversación hoy, así que no había superficie que
  cerrar.
- **No se tocó `docs/rbac/`**: `chat_conversations` no aparece en
  `baseline.csv`/`baseline-policies.sql` (son el snapshot pre-chat de las
  Fases 0-3 del rediseño de roles, para revertir esa migración específica,
  no un inventario de toda policy RLS del repo) y el cambio de policy
  análogo anterior en chat (`20260904020000`) tampoco tocó ese directorio —
  mismo precedente.

## 2026-09-06 — Gate de escritura de leads en la capa de app (oportunidades y transferencia)

`20260905000000_lead_write_scope.sql` cerró la escritura sobre leads a nivel
SQL con `can_write_lead()` (creador o asesor con acceso vigente en
`lead_advisors`, sin mirar el rol), pero dejó dos caminos explícitamente
afuera, a propósito: **cambiar etapa de una oportunidad**
(`change_opportunity_stage`, policies `"opportunities: editar"`/`"eliminar"`
— documentado por su propio comentario y protegido por
`lead-write-scope.sql-parity.test.ts`, que sigue exigiendo que esas policies
mencionen `get_my_role`) y **transferir propiedad**
(`transfer_lead_ownership()`, que conserva bypass para el rol `owner` del
sistema). El primero sigue siendo admin/owner OR `advisor_id = auth.uid()`
de la oportunidad puntual — un predicado de la oportunidad, no del lead. El
segundo sobrevive para no romper `reassign_advisor()` de
`/configuracion/equipo`, un RPC completamente distinto.

**Qué se cambió**: sin tocar ninguna migración ni policy, se agregó un gate
en la capa de aplicación — `canWriteLead(profileId, leadId)` en
`leads/queries/lead-scope.ts` (wrapper de una línea sobre `getOwnedLeadIds`,
que ya implementaba exactamente el mismo predicado que `can_write_lead()`) —
consumido por `createOpportunity`, `changeOpportunityState` y
`transferLeadOwnership` (`leads/actions.ts`), y por
`changeOpportunityStage`, `linkVehicleToOpportunity`,
`unlinkVehicleFromOpportunity` y `addOpportunityFollowUp`
(`oportunidades/actions/actions.ts`). Es **más estricto que la base**:
bloquea a un admin/owner sin pertenencia sobre el lead aunque el RPC lo
dejaría pasar, sin cambiar nada para quien sí es dueño/asesor vigente del
lead. En la UI, `canManage` (cambiar etapa) y `canTransfer` (transferir) de
`leads/[id]/page.tsx` ahora exigen además `canWriteLead`, y `canDrag` del
board de oportunidades (`opportunities-board.tsx`) exige
`opp.canWriteLead` — un nuevo campo resuelto en `pipeline-board.ts` con el
mismo idioma barato que ya usan las páginas que tienen la fila del lead a
mano (`phone_visible || created_by === profileId`), sin query adicional.

Las tres actions de `leads/actions.ts` que reciben un id de oportunidad
aparte de un `leadId` (`changeOpportunityState`) o solo un `opportunityId`
(las cuatro de `oportunidades/actions/actions.ts`) resuelven el `lead_id`
real desde `opportunities` antes de gatear, en vez de confiar en un `leadId`
que mande el cliente aparte: confiar en él dejaría pasar un `leadId` propio
junto a un `opportunityId` ajeno.

**Brecha conocida, no se toca**: `transfer_lead_ownership()` sigue dejando
pasar al rol `owner` del sistema si se lo llama directo (RPC/Studio/psql),
sin pasar por `transferLeadOwnership()` de `leads/actions.ts`. El gate de la
app es la única defensa para el flujo real (UI, único caller de esa action —
confirmado por grep); no hay plan de tocar el RPC en sí.
