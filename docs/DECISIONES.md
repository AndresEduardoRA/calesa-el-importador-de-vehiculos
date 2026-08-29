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
