# Decisiones de arquitectura y entorno

Registro de decisiones que no son obvias leyendo el código solo — el
"por qué", no el "qué" (eso ya está en el diff). Formato: una entrada por
decisión, fecha real del cambio, problema → qué se cambió → por qué esa
opción y no otra.

Una entrada vive acá mientras siga restringiendo el código: si alguien que no
la conoce podría escribir mañana algo que la viole sin darse cuenta. Lo ya
resuelto no deja renglón.

## 2026-08-26 — Separación de puertos de Supabase entre `ip` y `coramo`

Esta máquina corre dos proyectos Supabase locales en paralelo (`ip` y
`coramo`) y ambos competían por los puertos default de la CLI.

Tres hechos que hay que respetar: `supabase/config.toml` lleva
`project_id = "ip"` (sin él la CLI nombra los contenedores con el ref del
proyecto remoto linkeado, no con un nombre estable local); **todos** sus
puertos van con offset **+20** sobre el default de cada servicio (`api`
54341, `db` 54342, `studio` 54343…); y `gen:types` en `package.json` tiene el
`--db-url` hardcodeado a `127.0.0.1:54342`.

Por qué offset fijo y no "parar un proyecto para levantar el otro": los dos
se usan a diario en paralelo, y alternar es fricción en cada cambio de
contexto.

## 2026-08-27 — Fórmula de cotización versionada, una por tipo de catálogo

**Problema**: la fórmula eran 33 columnas `quote_*` de la fila singleton
`app_settings`, sin historial y compartidas por los tres orígenes. **12 de
las 28 constantes versionables las leían USA y China de la misma columna** —
eso es lo que hace incompatible «una fórmula por origen» con que
`app_settings` siga siendo la proyección viva.

- **La fórmula es el juego de parámetros, no la estructura de cálculo.** Sin
  motor de expresiones: los tres motores no comparten estructura, corren en
  dos lados (browser para el preview, servidor para el recálculo
  autoritativo) y escriben columnas nombradas de `quotes` a las que un grafo
  de expresiones no tiene mapeo estable. `flags jsonb` queda reservado para
  la primera bandera de comportamiento real.
- **Sin mirror hacia `app_settings`.** Sincronizar las columnas versionadas
  desde la versión publicada evitaría migrar a los lectores, pero son dos
  representaciones escribibles del mismo número para siempre — el modo de
  falla que este repo ya rechazó tres veces (`ROLE_GATE`, el veredicto contra
  el token hook en `docs/rbac/00-diseno-rbac.md` §5.3,
  `CHINA_CONSTANT_KEYS`). Las columnas quedan **inertes**: nadie las lee, y
  `pnpm verify:formulas` vigila que las versiones publicadas no se hayan
  desviado de ellas hasta que se borren.
- **Sin clave de permiso nueva.** `update_quote_constants` sigue gobernando
  las 5 claves que no se versionan (3 de tipo de cambio + 2 de presentación),
  con el mismo gate de rol. Sembrar una clave RBAC ahora dejaría dos
  escrituras vecinas del mismo dato bajo dos mecanismos distintos; migran
  juntas en la Fase 4.
- **Oficina tiene 0 parámetros versionables** — una venta en plaza no importa
  nada. Son tres esquemas con la misma mecánica y distinto contenido (21 USA,
  19 China con 12 compartidos, 0 Oficina), no una abstracción común.

## 2026-08-27 — El modelo de fórmulas versionadas: `params jsonb`, un borrador por origen, revertir es publicar una copia

**`params jsonb`, no una tabla tipada por origen ni clave-valor.** Los tres
esquemas comparten cero columnas obligatorias: tres tablas tipadas
triplicarían la superficie de RLS, RPC, tipos y UI, y agregar un parámetro
sería un `ALTER TABLE` por origen. Clave-valor convierte «leer la fórmula
vigente» en un pivot y hace imposible validar el conjunto de una vez. Lo que
se sacrifica —Postgres no garantiza la forma del `jsonb`— se compensa con
`validate_quote_formula_params()`, llamada desde las tres RPC, en una tabla
que **no tiene ningún otro camino de escritura**. La validación de TypeScript
no es el candado: PostgREST expone las RPC al browser.

**Un borrador y una publicada por origen** (`qfv_one_draft_uq`,
`qfv_one_published_uq`). `version` se asigna **al publicar**, nunca al crear:
un borrador descartado dejaría un hueco y dos borradores simultáneos
pelearían por el mismo número. Los números no se reusan.

**Volver atrás = publicar una copia (append-only).** Volver a la v3 crea la
v7 con `source_version_id = v3`; la v3 nunca se reactiva, porque eso le daría
dos intervalos de vigencia disjuntos y `quotes.formula_version_id` dejaría de
decir _cuándo_. Ojo: `source_version_id` se setea en **todo** publish, no
sólo al revertir — el criterio de "copia de la vM" es `sourceVersion !==
version - 1` (`isRevertCopy`), no "`source_version_id` no nulo".

**Descartar un borrador es el único borrado que el modelo admite**: nunca se
publicó y ninguna cotización lo referencia. No hay ni va a haber una RPC que
borre una fila `published` o `archived`.

**La cotización queda atada con FK compuesta**
`(formula_version_id, import_source)`, que impide apuntar a la fórmula de
otro origen. Editar una cotización vieja recalcula con **su propia** versión.
`constants_snapshot` no se reemplaza: dice qué valores se usaron (overrides
del `XCell` incluidos); la versión dice de qué juego publicado salieron.

**`created_by`/`published_by` son `uuid` sueltos, sin FK a `profiles`.**
`supabase/seed/01_base.sql` hace `TRUNCATE ... profiles CASCADE`, y
`TRUNCATE CASCADE` arrastra a cualquier tabla con FK hacia la truncada **sin
mirar el `ON DELETE`**: con la FK puesta, cada `db reset` borraría las tres
v1. Misma razón por la que el catálogo RBAC tampoco la tiene; vale para
cualquier tabla de configuración nueva.

## 2026-08-28 — Buscador global: cinco consultas invoker, nunca un índice único

**Problema**: un buscador es una sola pregunta hecha contra ocho reglas de
visibilidad distintas a la vez — hay tablas `USING (true)`, tablas acotadas
por RLS por fila, tablas privadas por usuario, y campos protegidos sólo por
la lista de columnas del `SELECT`.

- **Nunca un índice único ni una vista materializada.** Obligan a
  reimplementar cada predicado de RLS _adentro_ del índice: una segunda
  representación escribible de la autorización. Con un agravante propio:
  cuando se desincroniza, **el buscador devuelve de más y funciona
  perfecto**.
- **Nunca `SECURITY DEFINER` con `UNION`** (ver la regla de la entrada
  siguiente).
- **El teléfono no es buscable, para nadie** — ni admin, ni owner. La regla
  general: **un campo es buscable sólo si el que busca puede VER ese campo en
  el resultado**. Un campo que filtra pero no se muestra convierte el
  buscador en un oráculo.
- **Ningún `count: 'exact'`**: un contador exacto es a la vez el problema de
  costo y el canal de fuga por existencia.
- **Piso de 3 caracteres, y no es UX**: los índices son GIN `gin_trgm_ops` y
  un trigrama necesita 3 caracteres; con 1 o 2 el índice no se usa y cae a
  seq scan sobre `leads` y `vehicles` enteras por pulsación.
- **El término no viaja en la URL** — excepción explícita a la regla del repo
  de que el estado de filtros vive en la URL con nuqs. Esa regla existe para
  que un enlace reproduzca una pantalla; acá el "enlace" sería un nombre
  completo o un teléfono en el historial, en el `Referer` y en el access log.
  Tampoco se loguea: el contador anti-barrido registra _que hubo_ un barrido,
  jamás qué se buscó.

**Regla que salió del inventario**: una columna correlacionada contra
`auth.uid()` conserva la regla de su origen; una columna copiada por un
trigger `DEFINER` la pierde. No depende de qué tabla la origina, sino de si
el dato se recalcula por lector o se escribió una vez para todos.

## 2026-08-28 — Cierre de F1, F2, F3 y F5: la regla de `SECURITY DEFINER`

La regla, escrita en el `COMMENT ON FUNCTION` de cada función tocada:

> `SECURITY DEFINER` sirve para **decidir un permiso**, o para **operar sobre
> una fila que el llamante nombró por id**. Nunca para **devolver un conjunto
> que el llamante no nombró**.

`get_vehicle_margin()` es el contraejemplo que la confirma: es `DEFINER`,
recibe un id concreto, chequea `has_permission()` adentro y devuelve un solo
objeto.

**Corolario**: un trigger `DEFINER` no devuelve nada al llamante, pero puede
**escribir en un lugar más visible que el origen** — la misma fuga por la
otra punta. Un trigger `DEFINER` no denormaliza un campo cuya visibilidad
depende de una policy.

De ahí la forma viva de `leads_safe`: `last_follow_up_summary`/`_type` **no
son una copia** sino subconsultas correlacionadas. Como la vista es
`security_invoker`, `"follow_ups: leer"` se evalúa por lector — el autor ve
la suya aunque sea privada, un co-asesor ve la última pública. Volver a
denormalizarla reabre la fuga.

`acquire_inactive_lead()` conserva a propósito su `p_lead_id` arbitrario (cae
del lado bueno de la regla) y compra el sigilo y la escala con lo demás:
aviso a creador ∪ asesores vigentes, `new_data` en `audit_logs`, y un techo
de **5 adquisiciones por asesor en 24 h**. La regla de los 3 meses se
verifica contra `follow_ups`, y sin seguimientos la referencia es
`leads.created_at`.

## 2026-08-28 — Regla: no denormalizar valores con reglas de visibilidad en una tabla con `GRANT` abierto a `authenticated`

Toda tabla base con RLS de este repo lleva `GRANT ALL ... TO authenticated`:
es lo que hace que una vista pueda ser `security_invoker` y evaluar las
policies del lector. Consecuencia: una columna copiada dentro de esa tabla
**hereda el `GRANT` de la tabla, no la policy de su origen**, y
`GET /rest/v1/<tabla>?select=<columna>` la entrega en crudo sin pasar por
ninguna vista.

No se denormaliza ahí ningún valor con reglas de visibilidad propias
(`visibility`, un `deleted_at` con su propia policy, cualquier columna cuya
policy de origen sea más estricta que la de la tabla destino).

Por qué no las alternativas: **revocar el `GRANT` por columna** rompería a la
vista `security_invoker` también, porque lee con los privilegios de quien
llama. Y **auditar caso por caso no alcanza** — es lo que dejó pasar F2: el
trigger que escribía la copia pasó revisión porque la vista que la exponía sí
filtraba bien, y nadie miró el `GRANT` de la tabla base. La alternativa que
funciona es la subconsulta correlacionada.

## 2026-08-28 — Buscador global implementado: cuatro entidades, y tres desvíos del diseño

- **El ámbito de leads es un `p_own_only boolean`, no un `p_advisor_id
uuid`.** Un uuid ajeno convierte el RPC en una sonda: AND-eado con la RLS del
  llamante devuelve la **intersección** («cuáles de mis leads los tiene
  también B»), que hoy no se puede averiguar. Y nunca hizo falta: el ámbito
  es siempre el id del propio llamante. `default true` para que olvidarlo
  recorte de más y nunca de menos. El predicado **no usa `can_access_lead()`**
  —trae adentro el bypass de admin/owner, justo lo que la perspectiva
  simulada quiere recortar— sino el `EXISTS` crudo sobre `lead_advisors`.
- **El gate de columnas vive en la base, no en `queries/`.** Los RPC declaran
  `RETURNS TABLE` con las columnas enumeradas, así que la lista vive en el
  schema: `POST /rpc/search_office_vehicles?select=id,min_price_usd` responde
  `column pgrst_call.min_price_usd does not exist`. Una lista de columnas en
  TypeScript no puede dar esa respuesta.
- **Un índice de expresión sólo sirve si el `WHERE` repite la expresión
  carácter por carácter.** Cambiar `name || ' ' || lot` por
  `coalesce(name,'') || ' ' || coalesce(lot,'')` deja el índice inservible y
  **nada falla**: la consulta sigue devolviendo lo correcto, más lento. Por
  eso `search_vehicles_global` reusa la expresión de
  `idx_vehicles_search_trgm` verbatim. Y un `OR` cuya otra rama no tiene
  índice deja sin usar también al de la primera: sin `idx_vehicles_vin_trgm`,
  hacer el VIN buscable habría hecho 8× más lenta la búsqueda por nombre.
- **Un RPC nuevo nace con `EXECUTE` para `anon`** por privilegios por
  defecto. Todo RPC nuevo lleva `REVOKE ALL … FROM anon` explícito.

Las cotizaciones quedan fuera del buscador hasta que su recorte esté en la
base: hoy vive sólo en `getQuotesList` (cap de 500 + filtro en memoria), y un
buscador que las incluyera serviría por otra puerta lo que esa pantalla
recorta.

## 2026-08-28 — Unificación del escapado de término de búsqueda, y el piso que tapaba el identificador exacto

Hay **dos** funciones legítimas en `@/lib/search-pattern.ts`, una por capa, y
no son intercambiables. `escapeLikePattern()` vuelve literales los comodines
de `LIKE`, y a un `.ilike()` de una sola columna le alcanza con eso.
`quoteFilterValue()` envuelve el valor en comillas dobles y hace falta
**además** en un `.or()`: la coma no es un comodín de `LIKE` sino el
separador de cláusulas de PostgREST, así que un término con coma no amplía el
resultado, **rompe el parseo** (`PGRST100`). Son dos problemas en capas
distintas y escapar la primera no toca la segunda.

Son **tres** caracteres escapados en SQL (`search_pattern()`) y **cuatro** en
TypeScript, y no es inconsistencia: el cuarto es el asterisco, que PostgREST
traduce a `%` en **su** sintaxis de filtros.

**Precedencia**: en `search_leads_scoped` la rama de identificador exacto va
agrupada como `(texto-con-piso OR identificador) AND ámbito`. Sin esos
paréntesis, `A or B and C` es `A or (B and C)` en SQL: el ámbito deja de
alcanzar a la rama de texto libre y una búsqueda por nombre completo filtra
leads fuera de alcance. El piso de 3 caracteres es por costo del `LIKE`, no
por seguridad, y una igualdad sobre `creator_seq` no paga ese costo.

## 2026-08-29 — «Convertir en venta»: qué se marca, cuál fuente manda, y por qué la venta no toca logística

**Qué se marca lo decide la FK de la fila de `quotes`, no `import_source`.**
Con `office_vehicle_id` (Oficina, y China con unidad física) se marca
`office_vehicles.status = 'sold'` + `sold_at = coalesce(sold_at, now())`. Con
sólo `vehicle_id` (USA) o sólo `catalog_vehicle_id` (China modelo), **nada**:
`vehicles.sale_status` es del scraper —significa «se remató en Copart», y el
próximo scrape la pisa— y una fila de `catalog_vehicles` es un **modelo** del
que se venden muchos.

**Manda la cotización, no la tabla.** `getSoldVehicleInfo` deriva «vendido»
de `kind='final' AND status='active'`; `office_vehicles.status` es un
**espejo**. Es la única fuente que existe para USA y China-sin-unidad (hacer
mandar a la tabla daría dos definiciones de «vendido» según el origen), y
`status` lo edita a mano un admin: si mandara la tabla, un `withdrawn` puesto
a mano «des-vendería» una venta cerrada. Las contradicciones se muestran y
**no se reparan en lectura**: reparar en lectura es escribir desde un
`SELECT`, y la capa de queries no muta.

**El `SECURITY DEFINER` de `convert_quote_to_sale` no es por la trampa de
`deleted_at`** —las dos policies de lectura son `USING (true)`, así que
ninguna escritura puede autoexcluir la fila—. Es porque `office_vehicles` es
admin/owner-only para escribir y la acción **no** lo es, porque la
autorización se repite en SQL (PostgREST es una puerta abierta) y porque toca
dos tablas en una transacción. Cada freno vive en la card **y** en la RPC: el
de la card es UX, el de la RPC es la defensa.

**La conversión es de ida**, y no se construye «deshacer venta»: `final`
habilita la tab Comprobantes, y un comprobante emitido es un documento con
número entregado (tanto que `delete_quote` se niega a borrar una cotización
que tenga alguno, incluso anulado). La salida que sí existe es invalidar, que
saca la fila de `getSoldVehicleInfo`; `office_vehicles.status` lo corrige el
admin en el editor de catálogo. Asimetría conocida, no un olvido.

**La venta no toca ninguna fase de logística.** La única puerta a
`vehicles.current_state_id` es `change_vehicle_state()`, que valida grafo,
requisitos y roles: pasar por ahí puede **fallar** y dejar la venta a medias;
saltárselo es lo que el módulo existe para impedir. Y no hay a dónde ir:
«vendido» no es una fase de importación (un vehículo se vende en origen, en
tránsito o en patio). Consecuencia explícita, para que nadie la lea como bug:
después de convertir, el stepper no cambia ni un pixel.

## 2026-08-30 — Fichas completas de China y Oficina: el inventario primero, y qué se descarta de la ficha de USA

Clonar la ficha de USA produce dos copias degradadas: la mitad de sus
secciones cuelga de tablas cuya FK apunta a `public.vehicles` y no existe
para los otros orígenes (intereses, reservas, pagos, seguimientos, specs de
subasta, `change_vehicle_state`).

- **La ficha de China es el drawer en ancho de página + la tab de
  cotizaciones**, a propósito: salvo la categoría, `custom_fields` y cuatro
  campos de auditoría, `catalog_vehicles` ya está entera en pantalla. No se
  inventan secciones para llenarla.
- **La tab de cotizaciones significa cosas distintas por origen.** En Oficina
  es un registro de venta; en China se rotula «Cotizaciones de este modelo» y
  **no lleva aviso de "ya se vendió"** — decirlo sería falso.
- **China no lleva Eliminar, y es una decisión.** La action existe y está
  gateada, pero ninguna superficie del origen la ofrece: borrar un modelo
  hace `SET NULL` en `quotes.catalog_vehicle_id` de **todas** sus
  cotizaciones históricas y borra su bucket de ficha técnica sin refcount.
- **Eliminar una unidad de Oficina con una cotización `final` está
  deshabilitado porque hoy falla en la base**: `quotes.office_vehicle_id` es
  `ON DELETE SET NULL`, y ese `SET NULL` re-evalúa el CHECK
  `quotes_final_requires_vehicle`. El gate es `EXISTS (… kind = 'final')`
  **sin** filtrar por `status` — diferencia deliberada con
  `getSoldVehicleInfo`, que sí exige `status='active'`: una `final`
  invalidada ya no es una venta, pero sigue teniendo la FK y sigue rompiendo
  el `DELETE`. Son dos preguntas distintas.
- **Una ficha despublicada por deep-link se muestra en lectura, nunca 404.**
  La policy es `USING (true)`, así que un 404 sería ocultamiento de UI sobre
  un dato que la base entrega igual. Se marca con el chip «Sin publicar».
- **Un `status='sold'` no bloquea cotizar**, sólo avisa: bloquear ahí sería
  frenar sobre el espejo. El freno real está en `convert_quote_to_sale`.
- **`MarkVisited` tiene que usar el `kind` del listado** (`vehicle`,
  `catalog-china`, `catalog-office`). Un `kind` inventado no compila (la
  unión es cerrada), pero **uno existente del otro listado compila y falla en
  silencio**: la ficha escribe una clave y la card lee otra.

## 2026-08-31 — Mapeo carrocería/combustible → tipo fiscal y transporte: por qué vive en las filas y por qué el combustible manda

**El mapeo vive en las filas de los catálogos que ya existen**
(`tax_vehicle_types.body_styles`/`fuel_types`, `transport_rates.body_styles`,
arrays con `DEFAULT '{}'`), no en una tabla aparte: esas tablas ya son la
fuente editable por admin/owner, y una tabla separada sería una segunda
fuente de verdad que sincronizar. Atado al `id` de la fila y no a su `label`,
renombrar «Camioneta / SUV» a «SUV» no rompe nada.

**El combustible tiene precedencia sobre la carrocería.** El caso que lo
obliga es la SUV eléctrica: por carrocería cae en «Camioneta / SUV» (GA 10%),
pero el beneficio fiscal boliviano depende del tren motriz, no de la forma.
Si el combustible matchea de forma inequívoca, esa fila gana **sin mirar**
carrocería. `resolveTransportRate` no tiene el problema y resuelve sólo por
carrocería.

**Sin match, o con más de uno igual de bueno, siempre es `null`.** Sugerir
mal un tipo fiscal es peor que no sugerir nada: corregir un `null` es un
flujo normal; confiar en un GA/IVA/ICE incorrecto es un error de negocio
silencioso. Por eso las dos funciones filtran `is_active` antes de matchear
(una fila desactivada nunca gana aunque sea el único candidato) y devuelven
`null` ante cualquier ambigüedad, en vez de "el primero".

## 2026-09-01 — Superficie pública conectada: marca/modelo en `vehicles`, grants explícitos y las cuatro migraciones que llegaron desde el repo de la web

**El CRM es el dueño del esquema**: el sitio público (`../elimportador-web`)
lo consume y no lo modifica, así que sus migraciones se copian acá y se
aplican desde acá — **nunca verbatim**. Dos repositorios que escriben
migraciones sobre el mismo esquema no pueden confiar en el número de versión
para saber qué hay del otro lado: una de las cuatro habría **regresado** en
silencio los labels en español de `web.vehiculos_china`, porque un
`CREATE OR REPLACE VIEW` no protesta cuando los tipos coinciden. Antes de
traer una migración de la web hay que mirar qué tocó el CRM desde entonces
sobre los mismos objetos.

**Grants explícitos por vista, nunca `ALTER DEFAULT PRIVILEGES … TO anon`.**
Con el default puesto, cualquier tabla o vista que alguien cree en `web` de
ahí en más queda legible desde internet sin que nadie lo decida. Costo
asumido: cada vista nueva necesita su `GRANT SELECT` a mano — si devuelve
«permission denied for view», falta el grant, no es un bug de PostgREST. El
barrido total de `public` se declinó a propósito: rompería lo poco que el CRM
sirve sin sesión.

**Exponer el esquema no lo hace ninguna migración**: es
`[api] schemas = [..., "web"]` en `supabase/config.toml`, y **`supabase db
reset` no basta** (no regenera la configuración de PostgREST: hace falta
`supabase stop && supabase start`). En la nube es manual, Panel › Settings ›
API › Exposed schemas.

**La marca se canoniza, el modelo no.** `web_partir_nombre_vehiculo` cierra
con `initcap()`, que produce «Bmw»/«Byd» mientras los catálogos guardan
«BYD»; como `web.vehiculos` une los tres orígenes, el filtro por marca
listaría dos facetas para el mismo fabricante. `v_siglas` restaura las
mayúsculas y `Mercedes Benz` se canoniza a `Mercedes-Benz`. El modelo sigue
con `initcap` a propósito: es texto de presentación, no una faceta de filtro,
y una lista de siglas de modelos no tiene fin.

**Un backfill masivo sobre `vehicles` apaga `trg_log_vehicles` y
`trg_vehicles_upd`** (si no: la bitácora entera llena de updates falsos con
dos copias JSON por fila, y todo el inventario como «modificado hoy»).
`trg_vehicles_public_slug` se deja corriendo: es no-op cuando ya hay valor,
así que no puede cambiar una URL pública viva.

## 2026-09-04 — Esquema de chat interno: cuatro tablas, tres helpers de RLS y dos trampas de Postgres

- **`chat_conversations.is_everyone` es una columna, no un nombre.** Lo que
  distingue al grupo del equipo no es cómo se llama sino que **su audiencia
  ES todo el mundo**, y eso no se recomputa desde las filas de membresía: un
  grupo que hoy contiene a todos no es lo mismo que uno que _significa_
  todos. Con `CHECK (NOT is_everyone OR kind = 'group')` y un único parcial.
  Sin la columna, el próximo código hardcodea un uuid o busca por `name`.
- **`tasks.assignee_id` es `NOT NULL`**: "Solo yo" apunta al creador. La UI
  ya colapsó la distinción entre "asignado a mí" y "sin asignar", y `mis
tareas` nunca necesita un caso especial para NULL.
- **El título de la ficha vive en `events`/`tasks`, y `chat_messages.body` es
  NULL** para `kind = 'event'/'task'` (CHECK): duplicarlo serían dos fuentes
  de verdad del mismo string. Un comentario junto a la ficha es un segundo
  mensaje `kind = 'text'`.
- **Manda `chat_messages.event_id`/`task_id`; `tasks.source_message_id` no
  existe.** Es la única dirección en la que el CHECK es expresable (un CHECK
  sólo ve su propia fila), es el idioma del repo (el lado que apunta es el
  dependiente) y dos FK mutuas obligarían a que ninguna sea `NOT NULL`. Las
  dos van **`RESTRICT`**: `SET NULL` emite un `UPDATE` que dispara el CHECK
  de payload y aborta el `DELETE` con un `23514` confuso sobre _otra_ tabla;
  `CASCADE` reescribiría la conversación en silencio. En ese CHECK, **`kind
NOT NULL` es dirimente**: un CHECK que evalúa a NULL pasa.
- **`is_blocked` va en INSERT/UPDATE/DELETE, no en `SELECT`.** En chat toda
  escritura la observan terceros. En `SELECT` sería código muerto
  (`requireProfile()` redirige a `/bloqueado` antes de renderizar) y además
  incoherente: ninguna policy de `SELECT` del schema lo lleva, así que
  ponerlo sólo acá no cierra nada. Si el producto quiere "bloqueado = cero
  acceso", el punto es la sesión, no 60 policies.
- **Los helpers `SECURITY DEFINER` llevan `SET search_path` siempre, y los
  dos atributos juntos no son ceremonia.** Un `LANGUAGE sql STABLE` escalar
  es justo la forma que el planner _inlinea_, y si lo hiciera las policies de
  la tabla del cuerpo se expandirían en el mismo paso de reescritura →
  recursión real. `prosecdef` y un `proconfig` no nulo la bloquean por
  separado: **quitar cualquiera de los dos re-arma la recursión en silencio**.
  Corolario: **nunca `FORCE ROW LEVEL SECURITY` en las tablas de chat** —
  quita la exención del dueño y la recursión vuelve como `54001 stack depth
limit exceeded`, mucho peor de diagnosticar que un `42P17`.
- **La RLS se aplica también a las subconsultas dentro de la expresión de una
  policy.** Por eso existe `is_chat_conversation_creator`: un `EXISTS` inline
  contra `chat_conversations` pasaría por su propia policy de lectura, que
  llama a `is_chat_member`, falso justo en el instante de sembrar la primera
  fila de membresía. Deadlock.
- **`INSERT ... RETURNING` exige la policy de `SELECT`**, aplicada como
  `WITH CHECK` sobre la fila nueva — y `.insert().select().single()` es la
  única forma de conocer el id nuevo. De ahí la rama `created_by =
auth.uid()` en `"chat_conversations: leer"`.
- **El borrado suave desde `authenticated` está roto por diseño de
  Postgres**: la policy de `SELECT` se combina con AND contra la fila
  **nueva** de un `UPDATE`, así que con `deleted_at IS NULL` en el `SELECT` un
  `.update({ deleted_at })` falla siempre con `42501`. Por eso
  `delete_chat_message`/`delete_task` son RPC. Sacar `deleted_at IS NULL` del
  `SELECT` las evitaría pero dejaría leer lo borrado a un cliente crudo.
- **`GRANT` por columna, porque la RLS no puede restringir columnas.** El
  `ALTER DEFAULT PRIVILEGES … GRANT ALL` del schema reparte `UPDATE` sobre
  todas las columnas apenas la tabla existe: sin el `REVOKE`, un
  `update chat_conversation_members set conversation_id = '<cualquiera>'
where member_id = auth.uid()` pasa el `USING`, pasa el `WITH CHECK` y
  auto-inscribe al usuario en cualquier conversación con lectura retroactiva
  completa.
- **`tasks: leer` no tiene rama admin/owner**, a propósito: el título de una
  tarea puede traer el texto de un mensaje directo. Es el caso original de
  «dos policies defendibles por separado que componen una fuga». Y
  `tasks: editar` tiene el **mismo** alcance que su `SELECT`: más angosta, el
  CTA "Marcar hecho" se comería un `42501` al tocarlo.

## 2026-09-04 — `chat_conversations.is_everyone` quedó sin dueño: gate de rol en vez de seed

El `WITH CHECK` de INSERT y UPDATE de `chat_conversations` lleva
`(NOT is_everyone OR get_my_role() = ANY (ARRAY['admin','owner']))` — un
disyunto, no un `AND` con el resto: sólo entra en juego cuando la fila
**resultante** tiene `is_everyone = true`, así que un asesor sigue
creando/editando sus grupos normales. Sin él, el primer asesor en escribir
esa bandera se queda con el slot único **para siempre**. Es el único caso del
repo que gatea **una sola columna** de una fila que un no-admin sigue
editando en sus otras columnas; el idioma habitual gatearía la fila entera.

**No se siembra la fila.** `supabase db reset` corre **todas** las
migraciones antes de los seeds, y `01_base.sql` arranca con
`TRUNCATE ... profiles CASCADE`: `profiles` está vacía en el instante en que
cualquier migración corre, así que un `created_by NOT NULL` no tiene a qué
apuntar.

Ojo con el `WITH CHECK`: evalúa la fila **resultante** completa, no un diff
contra `OLD`. Si `is_everyone` ya es `true`, **cualquier** `UPDATE` —toque o
no esa columna— exige admin/owner.

## 2026-09-04 — `create_chat_conversation` (RPC) + seed local del chat

**`SECURITY INVOKER`, no `DEFINER`** — la primera función `INVOKER` explícita
del repo, y el criterio para las que vinieron después. Las inserciones que
hace son exactamente las que el cliente ya podía hacer en dos pasos, con las
mismas policies, y bajo `INVOKER` esas policies siguen aplicando adentro
porque `auth.uid()` se resuelve por sesión. Si fuera `DEFINER` habría que
repetir a mano `created_by`, el gate de `is_everyone` e `is_blocked`. El
truco que lo hace posible: dos sentencias plpgsql separadas (no un solo
`INSERT ... RETURNING`), así la segunda ya ve la fila que commiteó la primera
dentro de la misma transacción. `assert_authenticated()`/
`assert_not_blocked()` se llaman igual, no porque la seguridad dependa de
ellas sino para fallar rápido con un mensaje claro.

**Dedup de directos: advisory lock + devolver el existente, no fallar.**
`pg_advisory_xact_lock` sobre el par normalizado; el segundo intento
concurrente espera y encuentra la fila del primero. Mismo idioma que
`create_lead` con un teléfono duplicado. Obligar al cliente a pre-chequear
antes de llamar a una RPC "atómica" derrota el propósito de tenerla, y por
eso la RPC **no distingue "creó" de "dedupeó"**: la UI nunca afirma "creada"
para un directo, sólo abre la conversación resultante.

## 2026-09-04 — Capa de lectura del chat: vista `chat_conversation_summaries` (no RPC, no N queries) + dos correcciones a `create_chat_conversation`

El no-leído por conversación compara `chat_messages.created_at` contra el
`last_read_at` **de ese miembro en esa conversación** — un corte que difiere
fila a fila y que el query builder no arma en una sola llamada. Una vista
`WITH (security_invoker = true)` corre entera, subqueries incluidas, con la
RLS de quien consulta; una RPC no se compone con `.select()`/`.order()`, y N
queries son N round-trips por carga de sidebar.

**Por qué esto NO viola la regla de acotar por los ids de una página** (ver
`CLAUDE.md`): "mis conversaciones" no tiene página — es el conjunto completo
donde el usuario es miembro, ya acotado por la propia RLS. Es la excepción de
dato agregado. El contraste está en la misma feature: `getChatMessages` **sí**
pagina, y resuelve las fichas de esa página con `.in('id', ids)` sacados de
las filas ya traídas. Esa paginación usa cursor por `created_at`, no
`range()` por offset: un chat recibe mensajes nuevos todo el tiempo y el
offset se corre bajo los pies.

## 2026-09-04 — Capa de escritura del chat: `actions/` + `chat_conversation_summaries` deja de mostrar conversaciones fantasma

**La vista exige membresía real con un `JOIN`, no un `LEFT JOIN`.** La rama
`created_by` de `"chat_conversations: leer"` es necesaria (sin ella el
`INSERT ... RETURNING` de la creación falla siempre), pero sigue valiendo
**para siempre**: un creador que se va deja una fila visible para él y vacía
para siempre, porque las demás lecturas exigen `is_chat_member`. Se cerró en
la vista y no impidiendo que el creador se salga —eso forzaría una
restricción de producto real para tapar un bug de visualización— ni
filtrando en TypeScript.

**Mensajes de error: se reusa lo que el RPC devuelve, no se remapea.** No hay
helper compartido para traducir errores de Postgres y los `RAISE EXCEPTION`
del chat ya están en español. Las dos excepciones son donde el rechazo viene
de RLS pura y no de un `RAISE`: el gate de rol de `is_everyone` (se traduce
después, porque `assert_not_blocked()` ya pasó adentro del RPC, así que un
`42501` ahí sólo puede ser el rol) y un `.insert()`/`.update()` directo de un
bloqueado (se chequea antes, con el texto exacto de `assert_not_blocked()`).
"No sos miembro" y "la conversación no existe" son indistinguibles bajo RLS,
y está bien que lo sean.

`markConversationRead` tiene una particularidad: un no-miembro no dispara RLS
en un `UPDATE` (el `WHERE` simplemente no matchea), así que hace falta
encadenar `.select().maybeSingle()` y chequear `data == null` a mano.

## 2026-09-04 — Crear evento/tarea desde el chat: la regla `visib`, `can_access_event` en vez de forzar recipients, y por qué las RPC recalculan `visibility` en SQL

**Las RPC recalculan `visibility` en SQL y nunca lo aceptan como parámetro.**
Están expuestas vía PostgREST: pasar por la Server Action es una conveniencia,
no una barrera. Si `create_chat_event` aceptara `p_visibility`, cualquier
conversación de dos personas podría declararse `'public'` y quedar visible
para toda la organización.

La regla: `is_everyone && todos marcados ? 'public' : seleccionados === 0 ?
'private' : 'selected'`. El caso que la define: **un grupo normal con TODOS
sus miembros marcados da `selected`, no `public`** — si fuera sólo "¿están
todos marcados?", `is_everyone` no tendría razón de ser. La forma vive además
como función pura testeada (`chat/lib/event-visibility.ts`) para el preview
de la UI; `pnpm verify:chat-visibility` fija que las dos copias no diverjan.

**`can_access_event` como rama extra de `"events: leer"`, en vez de forzar
`event_recipients`.** Forzar recipients corrompería el significado de
`visibility` —que es "en qué agenda personal aparece"— para resolver un
problema que es de **lectura del mensaje en el chat**. Prohibir el caso mata
la mitad de la regla: un evento `private` posteado en un grupo es producto,
no un bug. Calco de `can_access_task`.

**Las dos RPC son `INVOKER`**, mismo análisis y mismo truco de sentencias
separadas que `create_chat_conversation`. La regla de `DEFINER` no aplica: el
llamante nombra todo lo que se inserta, con sus propios permisos.

## 2026-09-04 — INCIDENTE: una ficha de chat concedía acceso a cualquier evento o tarea del sistema

Una ficha (`chat_messages` con `kind = 'event'/'task'`) era un **puntero**
cuando se diseñó el esquema, y pasó a ser un **permiso** el día que
`can_access_event` entró como rama de `"events: leer"`. Nadie releyó entonces
quién podía escribir esa fila: `"chat_messages: insertar"` no decía nada de
`event_id`/`task_id`, y **la verificación de una FK no pasa por RLS**. Un
asesor creaba un grupo propio, insertaba una ficha apuntando a cualquier
evento del sistema, y lo leía. Un índice único no era el control correcto:
limita a _una_ ficha sin preguntar _de quién_ — donde el único sí existía
(tareas), redujo el alcance y no cerró nada.

**Lo cierran dos mitades, y ninguna alcanza sola.** (A)
`can_see_event_directly`/`can_see_task_directly` en el `WITH CHECK` de
`"chat_messages: insertar"`: sólo se puede apuntar a algo que el remitente ya
alcanza por reglas propias. (C) `can_access_event`/`can_access_task`
evaluadas sobre `m.sender_id`: la ficha concede sólo si **quien la posteó**
alcanzaba la fila. (A) sola no es retroactiva (toda ficha ya plantada seguiría
siendo una capacidad permanente) y **no revoca** — un `WITH CHECK` es un
permiso de una sola vez, no una condición viva.

**`can_see_task_directly` no puede usar `assignee_id`** aunque
`"tasks: leer"` sí lo use: esa columna era escribible, así que el gate era
forjable en dos pasos (el atacante se autoasigna y el gate se abre solo).

**Las cuatro ramas están duplicadas a propósito entre la policy y el
helper.** El refactor obvio —`USING (can_see_event_directly(id) OR
can_access_event(id))`— cuesta **6,4×** sobre 50.000 eventos: envolver
`created_by = auth.uid()` en una función que re-selecciona la fila por id
convierte una comparación de columna en un index scan y mata el
corto-circuito del `OR`. Y sin `DEFINER` en el helper, ese mismo refactor da
`54001` (la recursión pasa por una llamada a función, que el detector del
rewriter no atrapa). La duplicación se paga con una aserción anti-deriva en
`pnpm verify:leaks`: si la policy se vuelve más restrictiva que el helper,
hay agujero.

**Lo que NO se cierra, a propósito**: un destinatario legítimo puede postear
la ficha en una conversación con terceros. Eso es desclasificación por alguien
que ya tenía acceso —el acto humano de reenviar—, que es literalmente la
función que el chat vino a construir. Se cierra el **bootstrap** (alcanzar
algo que nunca se pudo ver) y el **encadenamiento** (quien sólo alcanza un
evento _por_ una ficha no puede republicarlo; si no, borrar la ficha original
dejaría de revocar nada).

## 2026-09-04 — Corrección: la agenda personal NO había quedado intacta

`"events: leer"` es una policy **de tabla**, no del chat, y
`agenda-calendar.ts` delegaba el 100% de su recorte en ella. Con la rama del
chat puesta, un evento `private` creado desde un grupo aparecía en el
calendario de todos los miembros de esa conversación.

Es **la misma composición otra vez**, y por eso vale como patrón: una rama de
policy pensada para un consumidor (el chat) + una query que delega todo su
filtrado en la policy (la agenda). Cada mitad defendible sola.

**La agenda lee `events_agenda`; el chat lee `events` directo.** La vista
(`security_invoker`) aplica las cuatro ramas históricas y deja afuera la del
chat. Le pone nombre al concepto que faltaba: "lo que va en una agenda
personal" nunca fue lo mismo que "lo que puedo leer de `events`". No se
filtra en TypeScript: la regla ya vive en SQL.

**La regla que deja el hallazgo**: una query que delega todo su filtrado en
una policy compartida hereda cualquier rama que otra feature le agregue
después. `dashboard/queries/advisor-reminders.ts` no se vio afectado porque
replica las ramas a mano.

## 2026-09-04 — Corrección: `tasks.assignee_id` no estaba "Resuelto"

`assignee_id` estaba a la vez en el `GRANT UPDATE` de `tasks` y como rama de
`"tasks: leer"`: **una columna que otorga permisos y que el propio usuario
podía escribir**. Un `PATCH /rest/v1/tasks` no pasa por ninguna Server
Action.

Sale del `GRANT UPDATE`, y la capacidad vuelve por `reassign_task`. La regla
que esa RPC hace cumplir, y que es la definición de la fuga: **reasignar no
puede conceder acceso** — el destino ya tiene que alcanzar la tarea por
alguno de los caminos de `"tasks: leer"`. No es expresable en RLS de una sola
tabla: hay que comparar el _candidato_ a `assignee_id` (no el usuario actual)
contra la membresía de la conversación que trajo la ficha, y `tasks` no tiene
`conversation_id` propio.

**El criterio para el `GRANT UPDATE` no es "las columnas de metadatos", es
"las columnas que aparecen en una policy".**

## 2026-09-04 — Pendiente de decidir: el roster del modal de chat muestra a los bloqueados como marcables

No es un bug: es una decisión sin cerrar, y hay que leerla antes de
"arreglar" cualquiera de las dos mitades.

`getChatConversationMembers` **a propósito no filtra `is_blocked`**, porque
`create_chat_event` arma su conjunto de miembros con TODOS los de la
conversación y "todos marcados" (el umbral que decide `visibility =
'public'`) se mide contra ESE conjunto. Si el roster excluyera a un miembro
bloqueado, ningún grupo que tuviera uno podría llegar nunca a "todos
marcados".

La consecuencia queda abierta: un bloqueado sigue apareciendo marcable como
destinatario o responsable. Dos caminos, ninguno tomado — (A) dejarlo así
(cosmético: un bloqueado no puede actuar sobre nada) o (B) que la RPC ignore
a los bloqueados al contar "todos" **y** el roster los filtre. **Las dos
partes de (B) tienen que cambiar juntas**: hacer sólo una reabre el mismo bug
en la dirección contraria.

## 2026-09-04 — Crear conversaciones desde el chat: directo, grupo, y "Equipo completo" ya tiene quién la crea

**"Equipo completo" vive en el chat, no en `/configuracion/equipo`.** Toda su
lógica —columna, RLS, RPC, action, mensajes de error— ya vive en
`src/features/chat/`, y ninguna action de `configuracion/equipo` toca una
tabla de chat. Meter el botón ahí cruzaría el sentido de dependencia entre
features sin necesidad.

**`createEveryoneConversation` no filtra `is_active` ni `is_blocked`** al
resolver "todos los perfiles": el propio seed de "Equipo completo" incluye a
un miembro bloqueado y a uno dado de baja, así que filtrar sería adivinar
contra el fixture que este repo ya diseñó. Es lo contrario del picker de
candidatos para un grupo nuevo, que **sí** filtra: ahí no hay membresía
previa que preservar y no tiene sentido invitar a quien no puede participar.

**Hallazgo vivo**: `useChatRealtime` suscribe sólo `chat_messages`. Una
conversación nueva sin mensajes no dispara nada, así que otra pestaña con
`/chat` abierto no la ve aparecer sin recargar.

## 2026-09-05 — Widget de chat flotante: las reglas de encaje

- **En `/chat` el lanzador entero devuelve `null`** — ni burbuja ni panel.
  Es un guard de render puro: no toca el estado persistido, así que al salir
  el widget reaparece tal cual estaba.
- **Sin widget en mobile, y AUSENTE del DOM, no `hidden lg:block`.** El corte
  se hace con `matchMedia` en JS: un `hidden lg:block` dejaría la burbuja en
  el DOM (sólo `display:none`), alcanzable por lectores de pantalla y queries
  del DOM. Debajo de `lg` sólo existe la ruta `/chat`.
- **Abierto/cerrado va en `sessionStorage`, no `localStorage`**: que el panel
  reaparezca solo en una pestaña nueva días después es peor sorpresa que
  perder una preferencia. La conversación elegida es `useState` sin storage:
  en `/chat` ese dato vive en la URL (`?c=`) y el widget no puede robarse el
  slot de URL de la página en la que esté sin corromper sus links.
- **El lado lista queda siempre montado; el de conversación se monta y
  desmonta de verdad** (`key={selectedConversationId}`). Si quedara
  vivo-pero-oculto, `MessageList` seguiría marcando leída una conversación
  que el usuario ya no mira — lo hace con sólo estar montado para ese id.
- **`useChatRealtime` rastrea `openConversationId ?? widgetConversationId`.**
  "¿Qué conversación tiene alguien bajo la mirada ahora mismo?" es
  genuinamente una sola pregunta; duplicar la lógica de mark-read en el
  widget serían dos preguntas parecidas que después divergen.

## 2026-09-05 — Informe de avalúo: una sola tabla de montos, y por qué son cuatro tramos y no cinco

**El flete y los gastos hasta Bolivia NO se suman al total.** El prototipo
los sumaba ($1.155) y el motor no: en `build-quote-usa.ts` el CIF es
**únicamente la base imponible**, y ni él ni sus componentes entran al total
— sólo producen los impuestos. Una barra apilada cuyos segmentos suman el
total no puede tener un tramo de flete, y sumarlos cambiaría el total de toda
cotización USA nueva. Van a `taxBase`, la composición del CIF. La alternativa
descartada —dejar la fila con monto pero sin ancho ni porcentaje— se descartó
porque una fila con monto en una tabla que suma invita a sumarla.

**Cinco tramos es el caso USA, no la forma del modelo**: USA 4, China 3 (el
snapshot fusiona impuestos y póliza), Oficina 1. Por eso la derivación es de
N tramos con base de conversión declarada (`rateBasis`), no de cinco fijos.

**Manda el par (`computed_total_usd`, `computed_total_bob`)**, el único
internamente consistente con la barra. `totalUsdBlue` es `totalBob /
paralelo`, una tercera presentación del mismo dinero, no la suma de nada.

**Todo se suma en centavos enteros** (`sumTramosUsd`/`sumTramosBob`): sumar
montos de dos decimales en flotante da `59526.579999999994` donde la tabla
dice `59526,58`. El total es la columna guardada, no `Σ tramos`; el residuo
lo absorbe el tramo mayor y se expone en `residualUsd`/`residualBob` para que
un residuo grande se vea (sería un bug, no un redondeo).

**La garantía no se puede sumar por accidente, y el candado es de tipos**:
`AppraisalAside` vive fuera de `tramos`, `tramos` es `readonly`, y el monto
se llama **`asideUsd`, no `amountUsd`**. Meter el aside en el arreglo produce
una unión cuyo acceso a `.amountUsd` no compila.

## 2026-09-05 — Informe de avalúo: rediseño visual, dos páginas carta sin `<doc-page>`

**Dos componentes React de tamaño carta fijo (816×1056px), cada uno capturado
por separado**, en vez de capturar la card entera en un canvas alto y cortarla
en franjas de píxeles: el corte queda limpio porque es un corte de
_componentes_, no de píxeles (el pipeline viejo podía partir una fila de tabla
a la mitad). **Oficina es un informe de 1 página** (`tramos.length > 1`
decide): un único tramo ya se ve completo en la barra y la tabla.

**Los dos `quote-appraisal-amounts.ts` homónimos son a propósito** — tipos y
sumas puras en `share/lib` (sin imports de `cotizaciones`), builder de
dominio en `cotizaciones/lib`. Mismo reparto que el par `quote-appraisal.ts`;
renombrar uno rompería la simetría y no invertiría ninguna dependencia.

**La nota de conversión mixta se deriva de los tramos**
(`describeRateBasis`): un string fijo por origen mentiría en China (3 tramos,
agrupación distinta) y en Oficina (1 tramo, sin mezcla).

## 2026-09-05 — Cierre de la verificación pendiente: causa raíz del login en Playwright + las tres mediciones del informe de avalúo, automatizadas

**El `mounted` de `panel-form.tsx` no es ceremonia.** El `<form>` no tiene
`action`/`method` y los `<input>` no tienen `name`, porque el submit siempre
se manejó por JS. Si el clic ocurre antes de que el bundle del cliente
termine de descargarse **y ejecutarse**, nada intercepta el submit: el
navegador hace su GET nativo a la URL actual y, sin `name`, no serializa nada
— recarga a `/auth/login?`, estado perdido. El flag deshabilita el botón
hasta que React confirma que montó (sin mismatch: el server renderiza `false`
y el primer render del cliente también). Y dos `ref`s leídas **en el mismo
efecto** siembran lo que se haya tecleado antes de hidratar: si no, el primer
`setState` reconcilia el input controlado contra el estado vacío y el
navegador borra lo escrito. Tiene que ser el mismo efecto para que las tres
llamadas batcheen en el mismo commit. Le pasa igual a un usuario real
tecleando rápido en una conexión mala, no sólo a un script.

**El piso tipográfico del informe es por rol de texto, no uno solo.**
`MIN_FONT_PX = 12` es el default para texto "de valor";
`MIN_LABEL_FONT_PX = 9` es **opt-in** con `data-text-role="label"` en el
contenedor, para la densidad de tabla de un informe impreso. Un nodo nuevo
sin marcar cae en el piso alto, nunca al revés. `pnpm verify:appraisal-report`
lo hace cumplir midiendo el DOM real.

**`--color-ink-faint` no sirve como color de texto en modo claro**: `#717c93`
sobre blanco da **4,19:1**, por debajo del piso de 4,5:1. En oscuro no falla.
En el informe queda reservado a relleno. Fuera del informe son **734 usos en
286 archivos** —es el color "mudo" por default de toda la UI, `components/ui`
incluido— y **no se tocó ninguno**: subir el tono del token afecta a todas las
pantallas de un saque, y auditar 734 usos es una sesión aparte.

## 2026-09-05 — Cuenta especial USA entra a la base de la comisión por giro

`specialUsa` se declara **antes** de `transferUsa` y entra a su base:
`(auction + fees + specialUsa) * transfer_percent`. El orden de esos `const`
es lo que hace el cálculo correcto — antes se calculaba más abajo y se sumaba
directo a `usdCosts`, sin pagar giro.

No es doble conteo: `usdCosts` sigue sumando `specialUsa` una vez como gasto,
y aparte ese monto genera su comisión. `hybrid_export_cost` queda fuera de esa
base a propósito. Con la cuenta especial deshabilitada `specialUsa` es `0`,
así que el número no se movió byte a byte.

Se movió el orden del `const` en vez de agregar una fórmula paralela: es un
cambio de **estructura** de la fórmula, no de sus parámetros, así que no toca
`app_settings` ni `quote_formula_versions`.

## 2026-09-05 — Editor de artes: el arrastre de un nodo paneaba la cámara, y el modelo de herramientas/teclado

**`if (e.target !== e.target.getStage()) return` al principio de
`handlePanDragStart`/`handlePanDragEnd`.** Konva burbujea `dragstart`/
`dragend` desde el nodo arrastrado hasta el `Stage`, así que sin el guard
`e.target.x()`/`y()` era la posición del **nodo** escribiéndose como
`panOffset` de cámara. Las manijas del `Transformer` son a su vez nodos
`draggable`, así que redimensionar disparaba el mismo salto; el guard es
agnóstico a qué produjo el bubbling.

**Herramienta persistente y transitoria, separadas de verdad**:
`tool: 'mover' | 'mano'` nunca se entera de `spacePanning`. `isHandActive =
tool === 'mano' || spacePanning` es la única derivación, y el botón de mano
refleja **sólo** `tool` — mantener espacio no debe iluminar el ícono de la
herramienta elegida. Por construcción, soltar el espacio no puede pisar
`tool`: no hay código que la escriba desde `spacePanning`.

**`T` no es una tercera herramienta persistente**: dispara la misma acción que
clickear "Texto", sin agregar un valor al union ni inventar una interacción de
"click para crear" que no existe para ningún tipo de nodo.

**Todo el mapeo tecla→acción vive en `editor/lib/keyboard.ts`, puro.** El repo
corre vitest con `environment: 'node'`, sin jsdom: cualquier lógica de
decisión que necesite test tiene que poder llamarse con objetos planos, no con
un `KeyboardEvent` real.

## 2026-09-05 — Una tarea puede nacer en la agenda, sin conversación

**`is_standalone_task()` consulta `chat_messages` SIN filtrar `deleted_at`**,
al revés que `can_access_task()`. Si filtrara, `delete_chat_message` sería un
paso de **lavado**: borrás la ficha, la tarea de chat "pasa a ser suelta", y
su creador puede repartirle a un tercero un título que puede ser el texto de
un mensaje directo. Por el mismo motivo es `SECURITY DEFINER`, y acá el
atributo es **correctitud, no costo**: bajo RLS `authenticated` no ve las
fichas borradas, así que un `INVOKER` contestaría "es suelta" justo en el caso
que debe dar false.

**Reasignar suma una sola rama: creador AND tarea sin ficha.** La regla
—reasignar no puede conceder acceso— queda intacta; el creador **redactó** el
contenido, y ya podía llegar al mismo estado final borrando y recreando (lo
que pierde `id`, `created_at` e historial). Lo que la rama no permite: que el
**responsable actual** reparta a un tercero algo que no escribió.

**`due_at` es obligatorio en la Server Action, no en SQL, y acá eso es
correcto**: no aparece en ninguna policy, así que no otorga permisos. Una
regla de producto va donde vive el producto, y la asimetría es la barata:
relajarla después es trivial, endurecerla rompe llamadores.

**Sin RPC de alta.** Una tarea suelta es **una** fila; el motivo por el que
`create_chat_task` sí es RPC es que escribe `tasks` y `chat_messages` juntas.
`reassignAgendaTask` sí envuelve una RPC, porque `assignee_id` no está en el
`GRANT UPDATE`.

**Anotado, no cerrado**: `"tasks: insertar"` sigue aceptando cualquier
`assignee_id` por PostgREST. Cerrarlo sin cambiar el comportamiento del chat
no es posible hoy — a la hora del `INSERT` toda tarea es todavía suelta (la
ficha se inserta en la sentencia siguiente), así que la policy no puede
distinguir origen.

## 2026-09-05 — Panel de detalle de la conversación + renombrar grupo: "Equipo completo" deja de ser editable, no solo no-renombrable

El `WITH CHECK` de `"chat_conversations: editar"` lleva `AND NOT
is_everyone`. El gate de rol anterior protegía el **slot** contra un asesor
cualquiera, no el **nombre** contra su propio creador legítimo (que es
admin/owner por construcción). Efecto buscado: la fila `is_everyone = true`
deja de aceptar cualquier `UPDATE`, no sólo el rename — la lectura correcta de
"es del sistema". `USING` no se tocó: sigue sin rama admin/owner, así que
"admin y dueño no renombran grupos ajenos" ya se cumple sin código nuevo.

**Hay dos rosters a propósito**: `getChatConversationRoster` (completo,
incluye a quien pide, con rol/`is_blocked`/`is_active`) y
`getChatConversationMembers` (excluye a quien pide, alimenta el checklist de
creación). Contratos distintos; uno no reemplaza al otro. Un bloqueado o dado
de baja se **muestra** como tal, nunca se filtra.

## 2026-09-06 — Gate de escritura de leads en la capa de app (oportunidades y transferencia)

`can_write_lead()` cerró la escritura sobre leads a nivel SQL, pero dejó dos
caminos afuera a propósito: **cambiar etapa de una oportunidad** (predicado de
la oportunidad, no del lead — `lead-write-scope.sql-parity.test.ts` sigue
exigiendo que esas policies mencionen `get_my_role`) y **transferir
propiedad** (conserva bypass para el rol `owner`, para no romper
`reassign_advisor()` de `/configuracion/equipo`, un RPC distinto).

**El gate de la app es más estricto que la base, a propósito.**
`canWriteLead(profileId, leadId)` (`leads/queries/lead-scope.ts`) bloquea a un
admin/owner sin pertenencia sobre el lead aunque el RPC lo dejaría pasar. Lo
consumen las actions de oportunidades y transferencia, y la UI lo suma a
`canManage`/`canTransfer`/`canDrag`.

Las actions que reciben un `opportunityId` **resuelven el `lead_id` real desde
`opportunities` antes de gatear**, en vez de confiar en un `leadId` que el
cliente mande aparte: confiar en él dejaría pasar un `leadId` propio junto a
un `opportunityId` ajeno.

**Brecha conocida, no se toca**: `transfer_lead_ownership()` sigue dejando
pasar al rol `owner` si se lo llama directo (RPC/Studio/psql). El gate de la
app es la única defensa para el flujo real.

## 2026-09-08 — Mapeo hex → token de los mockups del rediseño

Los cuatro mockups (`docs/rediseno/{chat,dashboard,finanzas,logistica}.dc.html`)
usan 57 hexes únicos en ~1620 apariciones; ~1390 ya coincidían dígito por
dígito con un token oscuro existente. Quedaban 40 hexes sin resolver. Tabla
completa con los 57 en `docs/rediseno/TOKENS.md`. Acá quedan los tres puntos
que pedían medir, no adivinar.

**`#7592ff` (68 usos, los cuatro mockups) vs. `--color-copper-ink` oscuro
(`#9cb9ff`).** Contraste medido sobre los fondos oscuros relevantes:

| Color                            | `--color-paper-soft` | `--color-surface` |
| -------------------------------- | -------------------- | ----------------- |
| `#7592ff`                        | 5.68:1               | 5.07:1            |
| `--color-copper-ink` (`#9cb9ff`) | 8.38:1               | 7.49:1            |

Los dos pasan 4.5:1, pero `--color-copper-ink` ya lo consumen 27 archivos en
producción (logística, leads, chat — links, badges, texto de énfasis) con su
valor actual. Subir el token a `#7592ff` habría retonificado esas 27
pantallas por una diferencia de tono de un mockup que ni siquiera está peor
en contraste. Además `#7592ff` es, dígito por dígito, `--color-brand-400` —
todo indica que se tomó ese swatch de la rampa cruda en vez del token
semántico. Decisión: **`--color-copper-ink` no cambia de valor; el rediseño
usa el token y `#7592ff` no se escribe a mano en ninguna pantalla nueva.**

**`#ffb95e` y `#f5a03c` — no existía `--color-amber-ink`.** El propio script
de `logistica.dc.html:973` los nombra `AMBER` (`#f5a03c`) y `AMBER_INK`
(`#ffb95e`), el mismo patrón fill/texto que ya tienen pine/copper/rust. Se
agregó `--color-amber-ink` a `globals.css` (bloque `@theme` y bloque `.dark`):

|                               | claro     | oscuro    |
| ----------------------------- | --------- | --------- |
| `--color-amber` (sin cambios) | `#f79009` | `#f79009` |
| `--color-amber-ink` (nuevo)   | `#a15d05` | `#ffb95e` |

Contraste de `--color-amber-ink`:

| Fondo        | claro (`#a15d05`) | oscuro (`#ffb95e`) |
| ------------ | ----------------- | ------------------ |
| `paper`      | 4.84:1            | 10.35:1            |
| `surface`    | 5.06:1            | 8.57:1             |
| `paper-soft` | 4.95:1            | 9.59:1             |

El valor oscuro es el hex exacto que ya usan los mockups (10 veces, sobre
badges/links/íconos). El claro se derivó bajando la luminosidad de
`--color-amber` en su mismo matiz (H 34°, S 94%) hasta que las tres
superficies claras pasan 4.5:1 — `--color-amber` sin ajustar mide 2.21-2.31:1
en claro (el mismo problema que ya tiene documentado `--viz-status-warn`, que
por eso usa `warning-600` en vez de `--color-amber` en modo claro); probar
`warning-600` (`#dc6803`) como candidato directo tampoco alcanzaba
(3.28-3.43:1), así que hizo falta un tono propio, no reusar uno existente.

`#f5a03c` (el otro hex del par) es el relleno — dots de estado, ícono de "En
nacionalización" — y sigue la regla ya escrita en `CLAUDE.md`: el hue base
manda en rellenos sin variante de tema, así que colapsa a `--color-amber`
(sin cambio de valor), no a un token nuevo.

**Resto de los 40** (vecinos de un token ya existente: `#1f2532`/`#262d3a`
contra surface/line, `#6f7889`/`#8b93a4`/`#8a93a3`/`#9ca3af` contra
ink-faint, `#1d2939`/`#1a2231`/`#171c26` contra la familia paper, `#22b8cf`/
`#0891b2` y otros tres contra colores de estado, `#b9aefc` contra visited, y
~20 más) — colapsados por distancia RGB al token oscuro más cercano, con el
razonamiento caso por caso (y las dos excepciones donde el nivel intermedio sí
se preservó con un token existente en vez de colapsar) en
`docs/rediseno/TOKENS.md`. Cinco hexes (`#eab308`, `#f59e0b`, `#22b8cf`,
`#4f9cf9`, `#0891b2`) no entran en la tabla de tokens: son color de
estado/fase configurable (patrón `vehicle_states`, ya documentado en el
comentario de `--viz-*` de `globals.css`), no un color de diseño — en la
pantalla real saldrían de la fila de datos, no de un token.

No se tocó `--color-ink-faint` (823 usos con fallo de contraste en claro,
tarea aparte — ver `2026-09-05`). No se migró ninguna pantalla existente a
los tokens nuevos ni se tocaron los mockups: esta entrada solo agrega y
documenta.

## 2026-09-08 — Cierre: el roster del modal de chat muestra a los bloqueados como marcables, con chip "Bloqueado"

Cierra la decisión dejada pendiente en
`2026-09-04 — Pendiente de decidir` (arriba). Se tomó el camino (A) de los
dos que quedaron anotados — **dejarlo así**, un bloqueado sigue siendo
marcable como destinatario de evento o responsable de tarea en
`ChatCreateModal` — y se lo completa con la mitad visual que faltaba: el
mockup del rediseño (`chat.dc.html`, roster de `EQUIPO`) muestra a un
bloqueado en la lista con un chip "Bloqueado" en vez de dejarlo
indistinguible de cualquier otro miembro. (B) — que la RPC ignore
bloqueados al contar "todos" y el roster los filtre — sigue sin tomarse:
cambiar el criterio de `visibility` no es un cambio de UI y el prompt del
rediseño fue explícito en no tocar `queries/`/`actions/`/RLS.

**Por qué el chip no necesitó abrir `getChatConversationMembers`**: esa
query (y su gemela `Client` del widget) sigue exactamente igual — el
prompt del rediseño prohibió tocar `queries/`/`actions/` sin excepción, y
agregar `is_blocked` a su `SELECT` habría sido justamente eso.
`getChatConversationRoster` (sin cambios tampoco, ya traía
`is_blocked`/`is_active`/`role` para el panel de detalle) resultó ser el
mismo conjunto de filas que `getChatConversationMembers` — la membresía
completa de la conversación — así que `src/app/(dashboard)/chat/page.tsx`
(una ruta, no una query) dejó de llamar a `getChatConversationMembers` y en
su lugar deriva `members` filtrando `roster` para excluir a quien pide.
Cero SQL nuevo, cero fila pedida dos veces — la única query menos que se
ejecuta por render. `getChatConversationMembers`/`Client` quedan
exportadas sin cambios (el widget flotante las sigue usando tal cual, ver
abajo).

**Asimetría aceptada entre `/chat` y el widget**: el widget flotante
(`chat-widget-panel.tsx`) sigue pidiendo el roster de `ChatCreateModal` vía
`getChatConversationMembersClient` (sin `is_blocked` en su `SELECT`,
tampoco tocado) — no hay, dentro del widget, un fetch de roster completo
ya resuelto del que derivar el enriquecido gratis como en `/chat`, y crear
uno nuevo (una `getChatConversationRosterClient`) sí sería una función
nueva dentro de `queries/`, fuera de alcance de un prompt de rediseño
visual. `ChatConversationMemberOption['is_blocked']` quedó **opcional** a
propósito: `ChatCreateModal` trata "ausente" igual que `false` (sigue
marcable, solo sin el chip) — el widget no deja de ofrecer la opción, solo
no muestra la distinción visual todavía. Queda anotado como punto de
extensión en el README de `chat`.

## 2026-09-08 — Fichas de evento/tarea en vivo: la señal viaja por `chat_messages`, no publicando `events`/`tasks`

**Problema**: una ficha de evento/tarea embebida en un hilo de chat mostraba
el estado que tenía al cargar la página. Si alguien marcaba la tarea hecha
desde la agenda, la ficha en el chat seguía diciendo "pendiente" hasta un
refresh manual. `ALTER PUBLICATION supabase_realtime` tenía `chat_messages`,
`chat_conversation_members`, `notifications` y `quote_comments`, pero no
`events` ni `tasks`, y `chat-realtime.client.ts` abría un único canal sobre
`chat_messages`.

**Qué se hizo** (`20260908140000_chat_ficha_live_signal.sql`): un trigger
`AFTER UPDATE` sobre `events` y sobre `tasks` marca (`updated_at = now()`) el
`chat_messages` que ancla la ficha. Esa tabla ya está publicada, así que el
`UPDATE` viaja por el canal que ya existía y el cliente lo trata como lo que
es —una señal— y re-consulta la ficha bajo su propia RLS
(`fetchChatMessagesByIds` + `useFichaLiveSync`). Cero canales nuevos: un hilo
con 30 fichas sigue teniendo una sola suscripción, la de la sesión.

### Por qué NO publicar `events` y `tasks`

Era la opción obvia y la que el problema pedía a gritos. Se descartó por tres
razones, en orden de peso.

**1. El reparto sería el de la RLS de esas tablas, que no es "los miembros de
esta conversación".** `postgres_changes` decide a quién entregar corriendo la
policy de SELECT por suscriptor, así que publicar `events` reparte por
`"events: leer"`: creador, **admin/owner**, **`visibility = 'public'`** y
**`event_recipients`**. Ninguna de esas tres últimas ramas tiene nada que ver
con quién está en el hilo. Medido contra el seed y fijado como assert
(`CHAT-12e` de `leak-guardrails-smoke.sql`): una ficha de evento en una
conversación de **3 miembros** habría despachado a **7 de 8** usuarios
activos. Con `tasks` el hueco casi no se abre (`"tasks: leer"` es
responsable/creador/`can_access_task`, casi la conversación), pero la
asimetría entre las dos tablas es justamente la trampa: la regla se habría
visto correcta probándola con una tarea.

Hay que decirlo con precisión, porque es la parte que se presta a confusión:
**eso no es una fuga**. Walrus aplica la misma policy de SELECT que aplicaría
un `select`, así que nadie recibe una fila que no pudiera consultar por su
cuenta — se verificó. Es un reparto 2.3× más ancho del necesario, y un
acoplamiento: la visibilidad de una ficha en el chat es una regla del chat
(`can_access_event`, "una ficha concede acceso"), y hacerla depender además
de que la RLS de agenda siga diciendo lo mismo es dos fuentes de verdad para
un solo comportamiento.

**2. El costo cae sobre TODO el realtime del proyecto, no sobre el chat.**
Walrus evalúa la policy una vez por sesión conectada y por cambio, en el
mismo camino por el que pasan los mensajes de chat y las notificaciones.
Publicar esas dos tablas metía `can_access_event`/`can_access_task`
—`SECURITY DEFINER`, 3 y 4 joins— en ese camino, para cada `UPDATE` de
cualquier evento o tarea de la app.

**3. No resolvía el caso que más se quería resolver.** Ver abajo.

### El límite: `postgres_changes` no puede notificar un borrado suave

Esto no es una limitación de la opción elegida: es de `postgres_changes`, y
la opción descartada la tenía igual. `realtime.build_prepared_statement_sql`
arma, por suscriptor, un `select exists(select 1 from <tabla> where <pk> =
<valor>)` **contra la tabla real**; toda policy de lectura de este repo exige
`deleted_at IS NULL`. Verificado contra la base local: tras un borrado suave
esa fila no la ve **nadie** —ni el creador, ni el responsable, ni los
miembros— así que el cambio no se despacha a ningún suscriptor. (Y en el otro
extremo, un `DELETE` duro se despacha a **todos** sin pasar por RLS:
`apply_rls` tiene un `if not is_rls_enabled or action = 'DELETE'` explícito.
Es una razón más para no sumar tablas de dominio a la publicación a la
ligera.)

Consecuencia práctica, que quedó asimétrica y conviene saberla:

- **Borrar un evento sí llega en vivo.** `delete_event` solo toca `events`; la
  ficha sigue viva, el trigger la marca, el cliente re-consulta, el evento ya
  no resuelve y `MessageCard` degrada al estado "sin acceso" que ya existía.
- **Borrar una tarea no llega.** `delete_task` borra en suave **también** el
  `chat_messages` de la ficha (a propósito, ver su `COMMENT`), y ese `UPDATE`
  tampoco se despacha, por lo mismo. La ficha queda a la vista hasta el
  siguiente refresh — o hasta la re-sincronización por reconexión.

Se dejó así en vez de reordenar `delete_task` para señalizar antes de borrar
el mensaje: eso solo movería el problema a "cómo reacciona el cliente a un
mensaje que ya no resuelve", que es la semántica del borrado de mensajes —
hoy igual de estancada, y un frente aparte. El camino real, si algún día pesa,
es `realtime.broadcast_changes` sobre un topic privado (autorizado por la RLS
de `realtime.messages`), que no depende de que la fila siga siendo legible.
`CHAT-12f` fija el hecho como assert: si algún día pasa a fallar, es que
alguien aflojó un `deleted_at IS NULL` en una policy de lectura, que es mucho
más grave que una ficha vieja.

### Correcciones a documentación previa

El comentario de `subscribeToChatMessages` y el README de `chat` daban por
sentado que el `UPDATE` del canal cubría el borrado suave de un mensaje ("que
llega como update con la fila completa"). No lo cubre y no puede, por lo de
arriba. Corregido en los dos lados.

### Detalles menores, pero deliberados

- **`updated_at` y no una columna nueva**: nada lee
  `chat_messages.updated_at` (`chat_conversation_summaries` ordena y
  previsualiza por `created_at`; ningún componente lo toca) y el trigger
  BEFORE `trg_chat_messages_upd` ya lo mantiene. Lo que viaja como señal es el
  evento de realtime, no el valor de la columna: una columna nueva habría sido
  superficie de schema sin un solo lector.
- **`SECURITY DEFINER` es obligatorio, no comodidad**: `authenticated` tiene
  `GRANT UPDATE("body")` sobre `chat_messages`, así que escribir cualquier
  otra columna da 42501 aunque el valor no cambie; y `"chat_messages: editar"`
  exige `sender_id = auth.uid()`, que casi nunca es quien marca la tarea
  hecha. La función no escribe datos del usuario ni devuelve nada, y el
  reparto lo sigue gobernando `"chat_messages: leer"`, no ella.
- **Sin lista de columnas en el trigger**: la ficha y su drawer muestran
  título, estado, fecha, responsable, descripción, ubicación y `visibility` —
  casi la tabla entera. Una lista que hay que acordarse de ampliar es una
  fuente silenciosa de fichas viejas.
- **Reconexión**: `postgres_changes` no reenvía lo perdido mientras el socket
  estuvo caído, así que `subscribeToChatMessages` avisa (`onResync`) cuando el
  canal vuelve a `SUBSCRIBED` después del primer join. El hilo re-pide la cola
  en vivo entera; el panel de detalle re-consulta sus fichas. Sin eso, una
  caída de red dejaba la pantalla vieja indefinidamente — y era el único caso
  en que la feature parecía andar y no andaba.
- **El pub-sub local (`emitFichaStatusChange`) no se sacó**: sigue dando el
  parche instantáneo y sin round-trip a quien tocó el botón. La señal llega un
  instante después con el mismo valor y aplicarla de nuevo es idempotente.

## 2026-09-08 — Rediseño del panel de inicio: `advisor-view.tsx` se cablea, y qué tarjetas del mockup se quedan afuera

**`views/advisor-view.tsx` se cablea en `page.tsx`, no se borra.** Estaba
huérfana desde hacía rediseños (`README.md` de `dashboard` lo señalaba
explícitamente), pero no era un borrador: `AdvisorReminders` +
`getAdvisorReminders` ya resolvían el feed completo (recordatorios de agenda

- seguimientos de leads/vehículos, agrupados vencido/hoy/próximo, con
  `EventQuickDrawer` y `NewEventForm` reusados de `agenda` tal cual). Lo único
  que faltaba era el punto de montaje: `page.tsx` redirigía cualquier
  perspectiva que no fuera admin/owner a `/leads` antes de que `role` pudiera
  ser `'advisor'`. Se sacó esa rama del `if` y se agregó "Inicio" al nav del
  asesor (`lib/layout/nav.ts`), apuntando a `/dashboard` igual que admin/owner.

De paso, `PerspectiveSwitcher.homeFor()` todavía mandaba a `'/leads'` al
simular asesor —una asunción que dejó de ser cierta con este cambio— y
`EventCard` (el único consumidor es esta vista, nunca se había probado a
380px) desbordaba horizontal porque su `<button>` no tenía `min-w-0` dentro
del `grid` de una sola columna de `AdvisorReminders`: sin él, `truncate` no
tiene contra qué recortar y la card crece al ancho de su texto más largo.
Los dos se corrigieron en el mismo cambio — el segundo es exactamente el tipo
de bug que una vista huérfana nunca iba a exponer.

**Las ocho tarjetas del mockup (`docs/rediseno/dashboard.dc.html`) no
sobrevivieron todas.** La consigna era aditiva en datos: si una tarjeta pide
un número que ninguna query devuelve, se anota y se deja afuera en vez de
escribir la query. De las ocho, cinco no tienen de dónde salir hoy:

- **Cartera por asesor** — cuenta `lead_advisors` vigentes por asesor. No
  existe ninguna query de dashboard (ni de `leads`) que agregue asignaciones
  por persona.
- **Actividad** — cuenta acciones de `audit_logs` por día/actor. Ninguna
  query del panel lee `audit_logs`; hoy solo `actividad` (la bitácora) lo
  hace, con su propia paginación, no una agregación por semana.
- **Leads nuevos (7 días)** — cuenta `leads.created_at` reciente. Ninguna
  query de `dashboard` lee `leads`; `getAdvisorReminders` lee `follow_ups`
  pero no altas de lead.
- **Cotizaciones abiertas** — cuenta `quotes` por estado. Ninguna query de
  `dashboard` lee `quotes`.
- **Personas activas** — cuenta `profiles` con rol vigente y actividad
  reciente. No hay query que cruce roles vigentes con último acceso.
- **Ganancia por mes (gráfico de 6 meses)** — `getOwnerMargins()` solo trae
  el **mes en curso** (a propósito, ver su comentario: el RPC de margen es
  1+N por vehículo cerrado, y ampliarlo a 6 meses multiplicaría ese costo
  por seis solo para un gráfico). La tarjeta "Cerrados del mes" que ya existía
  cubre la misma pregunta ("¿ganamos este mes?") con el dato real que sí hay.

Ninguna de las seis se resuelve escribiendo una query nueva en `dashboard`
porque cruza tablas que hoy son de otras features (`leads`, `quotes`,
`audit_logs`) sin una lectura acotada ya pensada para esto — es trabajo de
diseño de query, no de UI, y no era lo que pedía este cambio.

**"Estado del patio" (mini-franja de 4 números en la sección de dueño) se
descartó por una razón distinta: no falta dato, sobra tarjeta.** En el mockup
esDueño/esAdmin son ramas exclusivas de una sola pantalla, así que esa franja
es la única forma en que el dueño ve esos 4 números. En la app real el dueño
ya ve la fila de KPI completa de operación (`OperationsOverview`, compartida
con admin) en la misma página, con los mismos 4 números — repetirlos en una
tarjeta aparte no agrega información, la duplica.

**Lo que sí se agregó sin query nueva** — "Antigüedad de lo trabado" y "Qué
documento falta más" son buckets calculados en TypeScript
(`lib/admin-insights.ts`) sobre las filas que ya trae `getAdminOperations()`:
no es una excepción a la regla de arriba, es la misma regla aplicada al
revés — el dato ya estaba en memoria, lo que faltaba era una vista distinta
de él.

## 2026-09-09 — Rediseño de logística (1/2): nav + Embarques, y qué se cayó por ser aditivo en datos

Primera mitad del rediseño de `docs/rediseno/logistica.dc.html`: la nav de la
sección y las dos pantallas "Embarques · lista" / "Embarque · detalle".
Declaraciones y la ficha de vehículo quedan para el prompt siguiente — no se
tocó `customs*` ni `vehicle-page/` en este cambio.

**La nav ya estaba agrupada como el mockup — no hizo falta tocarla.**
`lib/logistics-nav.ts` ya define los tres grupos exactos del prototipo
("Trabajo" / "Se agrupan en" / "Respaldo") con la misma etiqueta y el mismo
orden, herencia de G0. La premisa de que el mockup "deja fuera 6 rutas" no
era exacta: de las seis nombradas, **La cadena, ¿Dónde está? y Medición ya
están dibujadas** en el grupo "Trabajo"/"Respaldo" del propio
`logistica.dc.html` (`<li>` de la barra lateral, líneas 37-38 y 48). Las
únicas tres realmente ausentes del dibujo —`/logistica/panel`,
`/logistica/nacionalizacion` y `/logistica/fase/[stateId]`— **ya no viven en
la nav desde G11**: las tres son redirects 308 (`PanelRedirectPage`,
`NacionalizacionRedirectPage`, `FaseRedirectPage`), preservando query, hacia
`/logistica/medicion`, `/logistica/declaraciones` y
`/logistica/cadena?fase=…` respectivamente. Ninguna ruta viva quedó sin forma
de llegar: las tres redirigen a un destino que sí tiene ítem de nav.

**El contador "N esperan algo tuyo" del encabezado no se escribió — no hay
de dónde sacarlo.** `logistics-metrics.ts` y `getLogisticsNavBadges()` ya
resuelven "qué espera algo tuyo" para la Bandeja del día
(`lib/inbox-buckets.ts`, por VEHÍCULO) y para Archivos por tareas
(`lib/document-task-buckets.ts`, por DOCUMENTO), pero ninguna de las dos es
"qué embarque espera algo tuyo" — esa partición no existe. Inventarla acá
—qué hace que UN EMBARQUE, como entidad, "espere algo"— es la misma clase de
decisión de producto que ya fijó la Bandeja del día (seis buckets, un solo
orden de precedencia, un test que agota combinaciones); tomarla de apuro
para un subtítulo sería repetir el error que esa pantalla evitó a propósito.
Header dice `{N} embarques`, sin la segunda cláusula.

**El "qué falta / cta" de cada card de la lista NO es
`getEntityVehiclesReadiness` agregado por embarque.** Esa función ya existe
y es la fuente real de "cuántos vehículos pueden avanzar" — la usa
`ShipmentDetailClient` para `readyCount`/`blockedCount` — pero corre sobre
transiciones + documentos aprobados por vehículo. Agregarla para hasta 20
embarques en cada carga de la lista multiplicaría esas consultas (board
states + transition context + documentos aprobados) para una card que solo
necesita un indicio, no el motivo exacto que sí tiene la página de detalle.
`lib/shipment-card-hint.ts` cae a lo que la lista sí trae barato —`status` +
`vehicleCount` + `eta`— y lo dice en esos términos ("Arribado: revisar
vehículos y documentos", no "2 de 4 pueden avanzar"). Las cuatro tiles del
encabezado (Planificado/Tránsito/Arribado/Cerrado) sí llevan conteo real:
`getShipmentStatusCounts()` trae la columna `status` de `shipments` entera
(sin `.in()` de por medio, la tabla no es de escala de vehículos) y agrega en
TypeScript, sobre TODO el alcance — son filtros, y filtrar sobre lo ya
paginado mentiría en cuanto hubiera un "Ver 20 más" pendiente.

**"Sigue en aduana" (la mini-card del detalle que cruza contra la
declaración aduanera de cada vehículo) se cayó del todo.** Cruzar
`shipment_vehicles` contra `customs_declaration_vehicles` es exactamente el
dato que vive del lado de `customs*`, el módulo que este prompt tiene
prohibido tocar. Construir esa consulta acá habría sido decidir de apuro,
desde el lado equivocado, una superficie que el prompt siguiente todavía no
diseñó. La tarjeta "Datos del embarque" ocupa sola la columna derecha del
detalle en su lugar.

**El riel de pasos del embarque (`Planificado → Zarpó → Arribó → Cerrado`)
es un componente nuevo (`shipment-page/shipment-stepper.tsx` +
`lib/shipment-journey.ts`), no una reutilización literal de
`LogisticsStepper`/`deriveLogisticsSteps`.** Ese derivador trabaja sobre las
12 fases reales de `vehicle_states` (`LogisticsStep.state: VehicleState`); un
embarque no tiene fase, tiene `status` + tres fechas (`created_at`,
`departure_at`, `arrived_at`). Forzarlo al tipo `VehicleState[]` habría
significado inventar cuatro filas de catálogo que no existen — el precio de
"reusar el archivo" habría sido falsear el dato que muestra. Lo que sí se
reusa es el vocabulario visual (los mismos tres tonos pine/copper/línea que
ya pinta `LogisticsStepper`), para que las dos superficies se lean como la
misma app. El cuarto paso se llama `Cerrado`, no "Nacionalización" como en el
prototipo: ese nombre describe un cruce contra declaraciones que este prompt
no construye (mismo motivo que "Sigue en aduana").

**Bug de layout encontrado y corregido de paso, no introducido por este
cambio pero destapado por él**: la fila superior de `ShipmentCard` (ícono +
referencia truncada + badges de estado) no tenía `min-w-0` en el contenedor
flex de la izquierda. Con la card fija a un ancho chico (`grid-cols-1` en
mobile, o el nuevo `auto-fill,minmax(300px,1fr)`), el texto sin recortar
empujaba el `<Link>` — y con él la grilla entera — más ancho que el viewport:
a 380px la página scrolleaba horizontal 63px. Mismo bug, mismo arreglo, que
ya documentó la entrada de `dashboard` del 2026-09-08 sobre `EventCard`: sin
`min-w-0` en el contenedor del texto, `truncate` no tiene contra qué
recortar.

## 2026-09-09 — Rediseño de logística (2/2): Declaraciones + ficha de vehículo, y el dato de aduana que el prompt anterior dejó afuera

Segunda mitad del rediseño de `docs/rediseno/logistica.dc.html`: Declaraciones
(lista + detalle) y la ficha de vehículo. Embarques y la nav quedaron cerrados
en la mitad anterior (entrada del 2026-09-09 de arriba) y no se tocaron acá,
salvo la única pieza que el prompt de esta mitad pedía explícitamente agregar
—ver el tercer punto.

**El riel de dos tramos de la ficha del vehículo ("JAPÓN"/origen ·
"BOLIVIA · ACÁ") no se construyó.** El anclaje pedía derivarlo de
`lib/vehicle-journey.ts`, pero ese archivo no tiene ninguna noción de país —y
no la puede tener sin agregarla—: `vehicle_states` no tiene una columna que
diga a qué tramo geográfico pertenece cada fase, y las 12 fases reales de la
cadena (`supabase/seed/02_catalogos.sql`) tampoco reparten limpio en el "USA /
MAR / CHILE / BOLIVIA" de cuatro columnas que dibuja el mockup — el catálogo
real es USA → Chile → Bolivia, sin un estado propio para "en el mar" separado
de `Embarcado (naviera)`. Clasificar cada fase por su `name` (buscar
"Chile"/"Bolivia" como substring) o por rango de `sort_order` es exactamente
el error que `lib/board-phases.ts` ya tiene documentado y corregido en su
propio comentario: _"ANTES esto derivaba el conjunto de un rango de
`sort_order`... era un stand-in explícitamente provisorio: `vehicle_states` es
un catálogo editable, así que el rango se rompía en silencio apenas alguien
reordenara o agregara un estado desde configuración."_ Repetir esa heurística
acá —con nombres en vez de rangos, pero el mismo problema de fondo— habría
sido ignorar una lección que el propio repo ya pagó una vez. La forma correcta
de resolverlo es agregar el flag que le faltaba a `board-phases.ts` en su
momento (una columna en `vehicle_states`, con backfill), y este prompt es
"cero schema, cero migraciones" — así que el dato se cae, no se inventa un
sustituto fragil. `LogisticsStepper` (el recorrido de 12 nodos, ya construido
y con tokens) sigue siendo el único riel de la ficha.

**El encabezado de Declaraciones dice `{N} declaraciones · {M} vencidas`, sin
"hoy".** `getOverdueDeclarationsCount()` (`customs-tax-status.ts`) ya existe y
es exactamente lo que pide el punto 1 del prompt — se usó tal cual, en
`--color-rust-ink`, sin reinterpretarla. Lo que sí cambió es la palabra: el
prototipo dice "vencidos **hoy**", pero la condición real (`logistics_customs_
overdue_count`, la misma de `taxDueLabel()`) es "`tax_due_date <= hoy` y sin
pagar", sin importar hace cuántos días — una DUI vencida hace 12 días cuenta
igual que una que vence hoy. Copiar "hoy" habría prometido una precisión
horaria que la fecha no tiene.

**Las tiles de Declaraciones son 4, no los 5 "pasos" del prototipo** (`Sin
número · Tributos por pagar · En aforo/levante · Lista para cerrar ·
Cerrada`). Ninguno de "en aforo/levante" ni "cerrada" tiene un hecho real
detrás —`aforo_channel` dice qué tan estricta es la revisión, no si ya se
hizo; no hay columna de cierre en `customs_declarations`, a propósito, ver su
`COMMENT`—. Lo que sí existe, ya resuelto y con su propio orden de precedencia
documentado, es `customsRowAction()`: la misma función que ya decide el botón
"Siguiente" de cada fila de la tabla. Las tiles (`getCustomsActionCounts()`)
son ese mismo bucket, contado sobre todo el alcance — cuatro números reales en
vez de cinco inventados. Son informativas, no filtros: convertir el "paso" en
un `?paso=` de la URL exigiría traer todas las declaraciones a la app para
filtrar ahí (la tabla pagina en SQL), más aparato del que un resumen de 4
números necesita.

**El riel de 4 pasos de la declaración (`lib/customs-journey.ts` +
`customs-page/customs-stepper.tsx`) es una copia deliberada, no una
generalización de `shipment-journey.ts`/`shipment-stepper.tsx`.** Las dos
formas son estructuralmente idénticas (`{label, status, at}`, los mismos tres
tonos), y lo prolijo habría sido extraer un solo componente genérico — pero
esos dos archivos son de la mitad de Embarques, que el prompt de esta sesión
tiene prohibido tocar ("no los retoques"). Refactorizarlos para compartir la
base habría sido tocarlos. La duplicación (~80 líneas, documentada en el
comentario de cada archivo) es el costo concreto de esa restricción, igual que
el README ya documenta para "Prorratear flete vs. Cargar tributos": dos copias
chicas con un motivo real por delante de un genérico prematuro.

Por el mismo motivo que el de embarques, el último paso ("Lista para cerrar")
no es un booleano de la base: es "todos los vehículos activos pueden salir de
nacionalización" (`getEntityVehiclesReadiness()`, ya calculado para la
tarjeta "Siguiente acción"), pasado como `allReady` en vez de re-derivarlo.

**"Sigue en aduana" se agregó al detalle de embarque — la única pieza de
Embarques que este prompt tocó, a propósito.** Es el dato que el prompt
anterior dejó afuera por depender de `customs_declaration_vehicles`, del lado
de declaraciones. `getShipmentVehiclesCustomsSummary()` (`queries/customs.ts`)
cruza los vehículos de un embarque contra esa tabla, acotado a ese conjunto
chico y cerrado — mismo patrón de escala que `getShipmentVehiclesReadiness`.
**Sin botón "Asignar"**: el prototipo lo dibuja, pero no existe ninguna
`action` que sume un vehículo a una declaración desde la página del embarque
—`addVehicleToCustomsDeclaration` y su combobox viven del lado de la
declaración—. Cablear un botón que navegara mudo a otra pantalla sin llevar el
vehículo puesto habría sido peor que la tarjeta informativa sin botón, que es
lo que el prompt pedía hacer en ese caso.

**Los 4 atajos de la ficha del vehículo no son los del prototipo**
(Documentos/Gastos, con conteos de ejemplo): esta página real ya muestra el
checklist de documentos y el panel de gastos **completos**, en la misma
pantalla — el prototipo, que no los dibuja, sí necesitaba un atajo a un panel
que no existía ahí. Elegidos por lo que la ficha real no muestra ya en otro
lado: **Ficha comercial** (`/vehiculos/usa/{id}`, la vista de venta — distinta
del link a Relaciones de `BelongsToCard`, que ancla a la sub-vista de cliente
y cotización dentro de la misma página, no a la ficha entera), **Archivos**
(`/logistica/archivos/vehiculo/{id}`, el explorador G9, que trae todo el
historial de documentos y no solo lo esperado hasta la fase actual),
**Gastos** (ancla a `ExpensesPanel`, más abajo en la misma página) y **La
cadena** (`/logistica/cadena?fase={id}`, mismo `?fase=` que ya resuelve esa
pantalla, filtrado en la fase actual del vehículo).

**Bug de layout encontrado y corregido de paso, mismo patrón que la mitad
anterior**: el formulario de subida de `DocumentHistoryPanel` (`<select>` de
tipo de documento + `<input type="file">`) desbordaba 17 px a 380 px. Acá no
era `min-w-0` faltante en el contenedor del texto, era el mismo problema un
nivel más abajo: un `<select className="w-auto">` y un `<input type="file">`
sueltos, sin envoltorio, como hijos directos de un `flex flex-wrap` — los dos
elementos tienen un ancho intrínseco (la opción más larga; el render nativo
del picker de archivo) que un `flex-wrap` no puede achicar si el propio ítem
no tiene `min-w-0` para permitirlo. Se envolvió cada uno en un
`<div className="min-w-0">` (el `<input>` además con `max-w-full`) y el
`<select>` volvió a `w-full` con `sm:w-auto` para conservar el ancho
compacto en escritorio.

## 2026-09-09 — Modo de cambio por origen: seis columnas aditivas en `app_settings`, el drop va aparte

**Problema.** `app_settings.quote_exchange_mode` / `quote_show_bob` son un
único default de presentación para los tres orígenes (usa/china/office). El
estado del cotizador (`new-quote-switcher.tsx`) es compartido entre los tres
wizards, así que elegir "Oficial" en el tab USA y tabular a China persistía
`exchange_mode: 'official'` en la fila China sin que el usuario lo hubiera
visto ni elegido — y en China ese modo pinta el total del **paralelo**
(`total_usd_blue === total_usd` siempre) con la etiqueta **"Oficial"**. No era
una opción inerte, era una que mentía. Ver la entrada del 2026-09-06 de más
arriba ("China no muestra selector de tipo de cambio") para el estado
previo — sigue vigente hasta que el selector y el header dejen de compartir
estado (paso posterior a éste).

**Forma elegida: seis columnas, no jsonb ni tabla propia.**
`quote_exchange_mode_{usa,china,office}` + `quote_show_bob_{usa,china,office}`,
cada una con su propio CHECK. Se descartaron:

- **`jsonb quote_display_by_source`** — pierde el CHECK por valor (haría
  falta un trigger o un CHECK con `jsonb_each`, y el tipo generado por
  `pnpm gen:types` sería `Json`: cast + parseo a mano en cada lectura, lo
  contrario de "confiar en los tipos generados" que documenta CLAUDE.md).
- **Tabla propia `quote_display_defaults(import_source pk, …)`** — sigue el
  precedente de `quote_formula_versions` (una fila por origen), pero suma
  tabla + RLS + grants + una segunda query en los cinco sitios que hoy leen
  `app_settings` de un saque. Su único beneficio real —agregar un origen sin
  migración— es falso: `import_source` ya es un enum de la BD, agregar un
  origen ya es una migración.
- **Meterlo en `quote_formula_versions.params`** — refutado por el propio
  repo: `PRESENTATION_KEYS` (`configuracion/lib/quote-formula.ts`) excluye
  a propósito el modo y el show_bob del versionado. Cambiar cómo se muestra
  un precio publicaría una versión N+1 y el historial (`quote_revisions`)
  registraría un cambio de precio que nunca ocurrió.

**China tiene su propio CHECK, más chico**, y no sólo su propia entrada en
`EXCHANGE_MODES_BY_SOURCE` de TypeScript
(`src/features/configuracion/lib/quote-settings.ts`):
`app_settings_exchange_mode_china_chk` sólo admite `blue`/`unified`. No existe
una línea "oficial" distinta que mostrar en China, así que `official`
pintaría el número del paralelo con la etiqueta equivocada y `both` —que
promete dos líneas— degeneraría en "paralelo + Bs", que ya hace el checkbox
"Ver total Bs". El CHECK lo impide a nivel de fila aunque alguien escriba
directo por SQL/PostgREST, sin pasar por la RPC ni por TypeScript. Un test de
paridad nuevo (`configuracion/lib/quote-exchange-mode-by-source.sql-parity.test.ts`)
ata `EXCHANGE_MODES_BY_SOURCE` a la definición real de los tres CHECK, así que
tocar uno sin el otro cae en rojo — esta migración agregó soporte para CHECK
constraints al lector de `sql-parity` (`test/sql-parity/catalog.ts` /
`build-snapshot.ts`), que hasta acá sólo congelaba funciones, policies,
triggers, grants por columna y sondas.

**Backfill, no default ciego.** La fila singleton ya tenía un valor real:
usa/office heredan literalmente `quote_exchange_mode`/`quote_show_bob`; China
mapea `official`/`both` → `blue` (el número que ya se veía en pantalla, con
el oficial todavía visible al lado) y conserva `unified` si ya estaba ahí.

**Por qué el drop fue en su propia migración, al final, y no acá.** Esta
migración (`20260909010000_quote_exchange_mode_by_source.sql`) fue
**puramente aditiva**: agregó las seis columnas y las backfilleó, pero dejó
`quote_exchange_mode`/`quote_show_bob` vivas y `update_quote_constants`
escribiéndolas exactamente igual que antes, para que ningún lector de `src/`
se enterara del cambio en el mismo commit que agregaba el storage nuevo. Es
el mismo criterio que `app_settings.quote_unified_dollar` /
`quotes.unified_dollar` / `quotes.computed_total_unified` (comentadas como
vestigiales en vez de dropeadas de una, ver la entrada de `docs/PLAN.md`
sobre `unified`), con la diferencia de que acá el motivo era más fuerte: las
columnas viejas no eran vestigiales desde el día uno, tenían lectores
activos mientras duraba la migración de los pasos siguientes. **El drop ya
pasó** — ver la entrada de cierre más abajo.

## 2026-09-09 — China SÍ muestra selector de tipo de cambio, pero de sólo dos modos (deroga la entrada del 2026-09-06)

**Reemplaza la decisión del 2026-09-06** ("China no muestra selector: hereda
el modo del ajuste global"), que quedó incompleta más que equivocada: es
cierto que `official`/`both` no tienen nada que mostrar en China
(`total_usd_blue === total_usd` siempre, `computeChinaQuote` en
`build-quote-china.ts`), pero `unified` SÍ cambia algo real y observable —
deshabilita el XCell "Dólar oficial" del wizard y relabela el paralelo como
"Dólar unificado" — y hasta ahora China no podía elegirlo: heredaba lo que
fuera el ajuste global (compartido con USA/Oficina), incluido, en el peor
caso, un `'official'` que en China pinta el número del paralelo con la
etiqueta equivocada.

**La solución no es "mostrar los cuatro" ni "seguir escondiendo los cuatro"**:
es ofrecer sólo los DOS que tienen lectura válida. `blue` | `unified` en
`EXCHANGE_MODES_BY_SOURCE.china` (`configuracion/lib/quote-settings.ts`) es la
fuente única de la que salen el segmentado del cotizador real
(`quote-config-header.tsx`), la vista previa de `/configuracion/cotizacion`
(`quote-client-preview.ts` → `resolvePreviewControls`) y su leyenda
(`formula-exchange-legend.tsx`) — las tres superficies que la entrada del
2026-09-06 señalaba como fuentes que podían divergir sin que nadie se diera
cuenta, ahora leen la misma constante en vez de tres criterios en paralelo.

**El storage detrás también es por origen, no un default global compartido**
(`20260909010000_quote_exchange_mode_by_source.sql`):
`app_settings.quote_exchange_mode_china` tiene su propio CHECK restringido a
`blue`/`unified`, así que la restricción vive en la base y no sólo en
TypeScript — un test de paridad
(`configuracion/lib/quote-exchange-mode-by-source.sql-parity.test.ts`) ata las
dos mitades para que no puedan divergir en silencio. Cambiar de origen en el
wizard conserva el modo elegido a mano si sigue siendo válido en el nuevo
origen, y si no, cae al default de ESE origen — nunca se arrastra un modo
inválido de un tab a otro (`new-quote-switcher.tsx#selectSource`).

**Cotizaciones China guardadas antes de este cambio con `'official'`/`'both'`
no se reescriben**: es historia, no default. El segmentado simplemente no
resalta ninguna opción para esas filas (`SegmentedControl` no rompe con un
`value` fuera de su set de `options`); guardar sin tocar el modo vuelve a
persistir el mismo valor histórico.

## 2026-09-09 — Cierre: drop de `app_settings.quote_exchange_mode` / `quote_show_bob`

**Cierra la migración `20260909010000`** (entrada "Modo de cambio por origen:
seis columnas aditivas..." más arriba), que dejó el drop pendiente a
propósito hasta que ningún lector de `src/` quedara colgado de las dos
columnas globales. Ese momento llegó: el commit que movió los lectores
(el ⚙, el header del cotizador, `/configuracion/cotizacion`, los ~12 sitios
que resolvían `quote.exchange_mode ?? default`) a las seis columnas por
origen es anterior a este, y desde entonces
`grep -rn "quote_exchange_mode\b\|quote_show_bob\b" src/` (con límite de
palabra — las `_usa/_china/_office` no cuentan) no devuelve nada fuera de
`database.generated.ts`.

**`20260909020000_drop_quote_exchange_mode_global.sql`** se lleva la
columna, su CHECK (`app_settings_exchange_mode_chk` — cae solo al dropear la
columna, sin necesitar `CASCADE`) y el `COMMENT ON COLUMN` de deprecación que
la migración anterior le había dejado. `update_quote_constants` deja de
validarlas y de escribirlas: hasta acá lo seguía haciendo por compatibilidad
hacia atrás, que es justo lo que este paso retira.

**Ningún test de `sql-parity` se puso rojo** — `update_quote_constants`
nunca entró a `MANIFEST_FUNCTIONS` (no había ningún test que congelara su
cuerpo), y las tres CHECK que sí están en el manifiesto
(`app_settings_exchange_mode_{usa,china,office}_chk`,
`configuracion/lib/quote-exchange-mode-by-source.sql-parity.test.ts`) no se
tocaron. `pnpm gen:sql-snapshot` sólo movió el `migrationsDigest` y sumó el
archivo nuevo a `migrationFiles`.

**No se tocó, a propósito, lo que se confunde fácil con esto**:
`quotes.exchange_mode` / `quotes.show_bob` (el override por cotización,
sigue vivo — nunca fue lo que este trabajo reemplazó) y
`quote_unified_dollar` / `quotes.unified_dollar` /
`quotes.computed_total_unified` (vestigiales de `unified`, siguen sin
dropear por la decisión de `20260905010000`, que esta migración no
revisita).

## 2026-09-09 — `claim_lead_by_phone()`: reclamo de lead dormido por teléfono, sin exponer su id

**Problema**: un asesor que da de alta un lead ya escribió el teléfono; si
ese número pertenece a un lead dormido (sin seguimiento en 3+ meses) fuera de
su alcance, hasta ahora `check_lead_phone()` no tenía forma de decírselo, y
aunque lo supiera no había ningún RPC que reclamara por teléfono —
`acquire_inactive_lead()` sólo recibe un id, y ese id nunca sale de la rama
fuera-de-alcance de `check_lead_phone()` (por diseño, ver el comentario de esa
función desde `20260828030000`: para un lead ajeno sólo viaja que el número
está tomado y el nombre de quien lo tiene).

**Lo que sigue sin salir de la base**: el id de un lead fuera de alcance.
Eso no cambió — es el mismo residuo aceptado de siempre (confirmar que un
teléfono está registrado es inseparable de prevenir duplicados, y es
inseparable de decir a quién pedírselo). Lo nuevo es que también se acepta
revelar **que ese lead está inactivo**: un booleano `reclaimable` en la rama
fuera de alcance de `check_lead_phone()`. No identifica CUÁL lead es — eso ya
se sabía desde antes de este cambio (que el número está tomado y quién lo
tiene) — sólo agrega su antigüedad de seguimiento, y es la única señal que
permite cerrar el flujo: sin ella el asesor no tiene ningún indicio de que
vale la pena intentar el reclamo.

**El techo de 5 reclamos por asesor en 24 h se excluyó a propósito de
`reclaimable`**: es estado del LLAMANTE, no del lead, así que meterlo en el
booleano haría que el mismo lead pareciera "no reclamable" para un asesor
que ya gastó su cupo y "reclamable" para cualquier otro — una señal que
depende de quién pregunta no describe al lead. Sigue viviendo sólo dentro de
`acquire_inactive_lead()`, que lo rechaza con su mensaje de siempre si se
supera.

**`is_lead_dormant(p_lead_id)` es la única fuente de la regla de 3 meses**
(`20260909030000_claim_lead_by_phone.sql`), extraída de donde vivía inline
—sólo dentro de `acquire_inactive_lead()`— para que `check_lead_phone()`
pueda usarla sin arriesgarse a copiarla mal. Fijado con un test de
`sql-parity` (`leads/lib/lead-dormant-claim.sql-parity.test.ts`) por el
mecanismo de `MANIFEST_FUNCTIONS` + `MANIFEST_PROBES` —no
`MANIFEST_CHECK_CONSTRAINTS`, que es para `CHECK (...)` literales sobre una
columna, no para una función reutilizable—: una sonda sobre
`interval '3 months'` prueba que el literal vive en una sola función, y otra
sobre `is_lead_dormant` prueba que `check_lead_phone()` y
`acquire_inactive_lead()` son las únicas dos que delegan en ella. Si alguna
vez una tercera función necesitara "¿está dormido?", este test obliga a que
también llame a `is_lead_dormant()` en vez de reimplementar el intervalo.

**`claim_lead_by_phone(p_phone)` no recibe un id del cliente**: resuelve el
teléfono a un lead ella misma, en el momento del reclamo, y delega el resto
—creador, acceso vigente, dormancia, techo de 5/24h, auditoría,
notificación— en `acquire_inactive_lead()` sin reimplementar ninguna de esas
reglas. Por eso, si el teléfono cambió de dueño entre el chequeo y el
reclamo, siempre opera sobre el lead que HOY tiene ese número — nunca sobre
el que lo tenía cuando el asesor miró el formulario — y si ese lead no
cumple alguna condición, falla limpio con el mensaje de `acquire_inactive_lead()`.

**No se tocó la UI**: `AcquireButton`, `use-lead-form.ts` y
`contact-fields.tsx` quedan igual — sólo se agregó `reclaimable?: boolean` a
`CheckLeadPhoneResult` (`leads/actions.ts`). Conectar el botón de reclamo por
teléfono al formulario de alta es trabajo aparte.

## 2026-09-09 — Cierre: el reclamo por teléfono se conecta al formulario de alta; se saca `AcquireButton`

**Cierra la entrada anterior** ("`claim_lead_by_phone()`: reclamo de lead
dormido por teléfono, sin exponer su id", más arriba), que dejó la UI para
después. Ese después llegó en el mismo día: `contact-fields.tsx` ahora ofrece
un botón «Reclamar lead» apenas `checkLeadPhone` marca `reclaimable` en su
rama fuera de alcance, y `use-lead-form.ts` (único dueño del estado del
formulario) gana `claiming`/`claimError`/`claimLead()` para manejarlo.

**Se sacó `AcquireButton`, su punto de montaje en `lead-contact-card.tsx` y
la action `acquireInactiveLead`** (`docs/PLAN.md` ya lo señalaba: el botón
sólo podía dar error, porque para un asesor `!phone_visible` implica
`created_by = auth.uid()`, y ese es justo el caso que `acquire_inactive_lead()`
rechaza). No se le dio una pantalla propia con una lista de leads
reclamables — la alternativa que quedaba abierta en esa nota — porque no
hacía falta: el asesor ya tiene el teléfono a mano al escribirlo en el alta,
así que no hay ningún conjunto que enumerar. `hasAccess` y el mensaje "No
tienes acceso a este lead" en `lead-contact-card.tsx` siguen — sólo se sacó
el CTA que nunca podía tener éxito.

**Los dos caminos del duplicado terminan en el mismo estado.** Si el
debounce de 500 ms no llegó a tiempo y el usuario ya envió el formulario,
`create_lead()` rechaza con `{ duplicate }` — una respuesta que nunca calculó
`reclaimable`, porque ese campo es de `check_lead_phone()`, no de
`create_lead()`. En vez de mostrar ese mensaje genérico,
`use-lead-form.ts#handleSubmit` vuelve a llamar `checkLeadPhone` con el mismo
número (sólo en `mode: 'create'`) y pinta lo que esa respuesta diga —
`reclaimable` incluido. El mensaje del RPC de creación queda como respaldo
únicamente si esa segunda consulta también falla. **El flujo de EDITAR el
teléfono (`update_lead_phone`) no se tocó**: ahí un duplicado significa que
el número ya es de otro lead, punto — no hay CTA porque no aplica reclamar
nada.

**Sin id inventado para navegar.** `claimLeadByPhone` (la action) sólo
devuelve `{ ok } | { error }` — mismo criterio que el RPC, que tampoco
devuelve el id. Tras un reclamo exitoso, `claimLead()` vuelve a llamar
`checkLeadPhone` con el mismo número: reclamado el lead, esa consulta cae en
la rama `is_mine` y trae `existing_lead.id`, que es lo que dispara
`onClaimSuccess(id)` — un prop nuevo y distinto de `onSuccess` (que sigue
siendo "se creó un lead"; reclamar no crea nada, así que reusar `onSuccess`
habría mostrado "Lead creado" para un lead que ya existía). `new-lead-button.tsx`
lo conecta igual que `onSuccess`: `toast.success('Lead reclamado')`, cierra el
modal, `router.push(/leads/{id})`.

**El teléfono se deshabilita mientras el reclamo está en vuelo**
(`disabled={claiming}` en el input y en `CountryDialCodeSelect`): cierra en
la UI el caso "el usuario reclama y después cambia el teléfono en el mismo
formulario" sin necesitar lógica de carrera — el número que se reclama es el
que se capturó al hacer clic, antes del primer `await`, y no hay forma de
tocarlo hasta que la respuesta vuelva.

**Verificado en el navegador** (Playwright headless contra el dev server
local, dos asesores seed): con un lead dormido de prueba fuera del alcance de
`asesor2`, el formulario mostró el mensaje de inactividad + botón, el clic
disparó el toast «Lead reclamado» y navegó a `/leads/{id}`, y la ficha del
lead pasó a mostrar el teléfono completo (`full_access`). Sin errores de
consola. Datos de prueba borrados después (`leads`/`lead_advisors`/
`audit_logs`/`notifications` del id de prueba).

## 2026-09-09 — `shipments.departure_at`/`eta`/`arrived_at` se anclan a medianoche de Bolivia, no hora real

**Problema**: las tres son `timestamptz`, pero se editan con
`<input type="date">` (`shipment-form-modal.tsx`) y el `FormData` crudo
(`"YYYY-MM-DD"`) se insertaba directo contra la columna en
`parseShipmentFields` (`shipments-actions.ts`); `markShipmentArrived()` tenía
la misma clase de bug por otro lado, escribiendo `boliviaToday()` —pensado
para columnas `date`— directo en una columna `timestamptz`. Postgres
interpreta ese string como medianoche UTC, que en Bolivia (UTC-4, sin DST)
son las 20:00 del día anterior: el día calendario mostrado quedaba corrido
un día para atrás. Detectado y scopeado primero en `docs/fechas-inventario.md`
(§4, §6 paso 6).

**Qué se cambió**: `parseShipmentFields` y `markShipmentArrived` ahora anclan
el día elegido a medianoche de Bolivia como instante UTC real, vía
`boliviaMidnightISO()` (`src/lib/dates.ts`, compone `parseDateOnly` +
`zonedInputToInstant`, ya existentes — no hubo que escribir la conversión de
cero). Se agregó un backfill de una sola vez
(`supabase/migrations/20260909040000_backfill_shipments_bolivia_midnight.sql`)
para las filas que ya se habían escrito con el bug: identifica la firma
exacta "componente horario 00:00:00 UTC" y le suma 4 horas, sin mover el día
calendario. Es idempotente — una fila ya corregida cae en 04:00 UTC y deja de
calzar con el predicado.

**Por qué esta opción y no empezar a capturar hora real de zarpe/ETA/arribo**:
nadie muestra hoy la hora de estas 3 columnas (`fmtDate`, nunca `fmtDateTime`)
y el único consumidor SQL de `eta` (`logistics_inbox_facts()`) ya la castea a
`::date` en hora Bolivia antes de comparar — el negocio ya consume esto a
nivel de día. Capturar hora real, además, no tiene con qué anclarse hoy:
haría falta saber en qué zona horaria zarpa/arriba cada embarque, y `ports`
no tiene el equivalente de `vehicles.yard_time_zone` — no hay columna de zona
horaria de la que partir para un puerto extranjero. **Si en el futuro hace
falta hora real, el prerrequisito es agregar esa columna a `ports` primero**;
mientras no exista, anclar a medianoche es la única opción sin inventar una
zona horaria implícita.

## 2026-09-11 — Retención de `web_events`/`web_contact_requests`: asimetría borrar-vs-anonimizar, por `pg_cron`

**Problema**: `elimportador-web` publicó `/legales/privacidad` declarando dos
plazos de retención (`web_events` se borra a los 12 meses; en
`web_contact_requests` no se borra ninguna fila, pero se anonimiza el
`visitor_token` a los 12 meses en las que nunca se vincularon a un lead) que
hoy no tenían ningún mecanismo detrás — la propia página lo admitía
("el mecanismo automático que los ejecute todavía no está construido").
Origen: `elimportador-web/docs/LEGALES-BRIEF.md` P-13/P-14 (respondidas
2026-09-10), anotado como ítem 8 de `elimportador-web/docs/PENDIENTES-CRM.md`.

**Qué se cambió**: dos funciones `SECURITY DEFINER` nuevas
(`web_purge_old_events()`, `web_anonymize_stale_contact_requests()`) y dos
`pg_cron.schedule` (`web-purgar-eventos`, `web-anonimizar-contactos`), en
`supabase/migrations/20260911100000_web_retencion_datos.sql`. La asimetría es
exacta: `web_events` se borra entero; `web_contact_requests` nunca pierde una
fila, solo se le vacía `visitor_token` cuando `lead_id IS NULL` y pasaron 12
meses desde `created_at`. Las vinculadas por `link_web_contact_to_lead`
quedan intactas para siempre — el trigger `trg_follow_ups_web_contact` las
necesita así, y son registro comercial.

**Por qué un centinela y no `NULL`**: `web_contact_requests.visitor_token` es
`NOT NULL` con `CHECK (visitor_token ~ '^[A-Za-z0-9_-]{16,64}$')`, sin el
`IS NULL OR` que sí tiene el check gemelo de `web_events`. Relajar esa
constraint hubiera significado tocar un `DROP CONSTRAINT`/`ALTER COLUMN`
existente; en cambio, "vaciar" el identificador se resolvió con un valor fijo
que cumple el formato y no identifica a nadie (`'anonimizado_retencion_12m'`),
manteniendo la migración puramente aditiva.

**Por qué van activos desde el día uno** (a diferencia de los cron de
subastas de `20260802130003`, que quedaron `active = false` por el riesgo de
procesar de golpe un backlog viejo): la superficie web tiene ~10 días de vida
al momento de esta migración, así que no existe ninguna fila de +12 meses
todavía — la primera corrida de cada job no toca nada.

## 2026-09-11 — Consentimiento de testimonios: el registro vive en la tabla, el filtro vive en la vista

**Problema**: `web.testimonios` ya tenía `GRANT SELECT` a `anon` y expone
nombre, ciudad y foto de clientes reales sin ningún registro guardado de que
hayan autorizado la publicación (el permiso existente es verbal o por
WhatsApp — vale como consentimiento, no como prueba). Bloqueaba la fase 3
entera del sitio público. Origen: `elimportador-web/docs/LEGALES-BRIEF.md`
P-18 (respondida 2026-09-10), ítem 7 de
`elimportador-web/docs/PENDIENTES-CRM.md`.

**Qué se cambió**
(`supabase/migrations/20260911110000_web_testimonios_consentimiento.sql`):
tres columnas nuevas y nullable en `public.web_testimonials`
(`consent_given_by`, `consent_given_at`, `consent_channel`, esta última con
`CHECK` de valores permitidos), y el `WHERE` de `web.testimonios` ahora exige
las tres además de `is_published`. La vista no cambia de columnas expuestas
(`cliente/ciudad/texto/vehiculo/foto/orden`), solo de qué filas devuelve.

**Por qué el filtro va en la vista y no en un `NOT NULL` de tabla**: en el
schema `web` (`security_invoker = false`) el `WHERE` de cada vista **es** la
frontera de seguridad — no hay RLS por debajo que la respalde. Un `NOT NULL`
en la tabla además hubiera roto cualquier fila existente/futura sin permiso
cargado, cuando lo que se quiere es justo lo contrario: que pueda existir un
testimonio en borrador sin consentimiento, y que sea la vista la que decida
que no sale a internet mientras falte. Consecuencia esperada: tras esta
migración, `web.testimonios` devuelve cero filas hasta que alguien cargue el
consentimiento de al menos una — no hay UI para eso todavía (ítem 7 de
`PENDIENTES-CRM.md`, sin construir en este cambio).

## 2026-09-11 — Tablero de la cola web: corte de medición y a quién se le muestra

Ítem 3 de `docs/web-publica.md`, `/configuracion/cola-web`
(`src/features/configuracion/queries/cola-web.ts` +
`components/cola-web/`).

**El corte `2026-09-11T04:00:00Z`.** El botón «Contacté»
(`WebContactActions` → `confirm_web_contact`) y «Vincular a lead»
(`LinkWebContactLeadModal` → `link_web_contact_to_lead`) recién quedaron
alcanzables desde la UI hoy, commit `45c253f` (02:30 hora de Bolivia). Las
dos RPC existen en SQL desde el 1 de septiembre, pero
`web_contact_requests` no tiene policy de `UPDATE` para el asesor — son
`SECURITY DEFINER`, solo invocables por RPC — así que sin UI no había forma
humana de llamarlas. Toda solicitud `assigned` anterior a hoy venció por
`contact_ttl_minutes` y se reasignó por fuerza (`web_expire_stale_requests`,
hasta 3 intentos). `web_advisor_queue.contacted_total` y `.expired_total`
son contadores de por vida que nunca se resetean, así que
`web_queue_status.tasa_contacto_pct` arrastra esa ventana rota para
siempre: no prescribe sola, y usarla tal cual mediría una falla estructural
del sistema, no el desempeño de ningún asesor.

Por eso el tablero **no** lee `assigned_total`/`contacted_total`/
`expired_total`/`tasa_contacto_pct` del view. Calcula su propia tasa (y su
propio conteo de vencidas) agregando `web_contact_requests` con
`created_at >= '2026-09-11T04:00:00Z'` — medianoche de Bolivia del día en
que confirmar se volvió posible, mismo criterio de anclar a medianoche
boliviana que ya usa `shipments.departure_at`
(entrada `2026-09-09 — shipments.departure_at/eta/arrived_at se anclan a
medianoche de Bolivia, no hora real`). Las demás columnas del view sí se
usan tal cual (`is_enabled`, `is_available`, `abiertas`, `cupo`,
`last_assigned_at`, `tiene_whatsapp_publico`): son estado en vivo, no
acumulados históricos, y no tienen el problema de arriba. La métrica
`unassigned` (visitante que se quedó con el WhatsApp general por falta de
cupo) tampoco lo tiene — es un problema de disponibilidad, no de
confirmación — así que se cuenta desde siempre, sin el corte.

Si dentro de unos meses esta fecha parece un número arbitrario: no lo es,
es el día en que la confirmación de contacto dejó de ser imposible.

**A quién se le muestra.** `/configuracion/cola-web` exige
`requireRole('admin', 'owner')`, igual que cada `page.tsx` del resto de
`/configuracion` (`equipo`, `puertos`, `roles`…) y que `actividad`. Se
decidió así porque el repo ya distingue roles con acceso a métricas de
equipo (la bitácora de auditoría es el precedente directo) y una tabla con
la tasa de contacto de cada asesor es una decisión de gestión, no una
consulta que cualquier asesor necesite sobre sus compañeros. Aparte: la RLS
de `web_advisor_queue` ya deja leer **todas** las filas a cualquier
`authenticated` (`web_advisor_queue: leer autenticado`, `USING (true)`) —
preexistente, no se tocó en este cambio. El guard real de "quién ve el
tablero" es la ruta del CRM, no la política de la tabla.

## 2026-09-11 — Editor de `web_settings` en el CRM: qué campos quedan afuera y por qué

Ítem 6 de `docs/web-publica.md`, `/configuracion/sitio-web`
(`getSitioWebData`/`updateWebSettings`,
`src/features/configuracion/components/sitio-web/`). Hasta ahora la fila
única de `public.web_settings` se cargaba a mano por SQL; esta pantalla
edita 9 de sus 20 columnas.

**Por qué quedan afuera `site_tagline`, los 4 interruptores de vitrina y
los 4 campos de política de cola.** `site_tagline` es una afirmación
comercial ("Importamos el auto que buscás...") y hoy no hay ninguna
validada para poner ahí — el enunciado del pedido fue explícito en no
inventar una. `show_usa`, `show_china`, `show_office` y `show_prices_bob`
son interruptores de **vitrina** (qué inventario y qué precio en
bolivianos se muestra en el sitio, no la cola de asesores): ya tienen
defaults sanos (`DEFAULT` de la migración) y apagar uno sin querer esconde
un origen entero de la vitrina pública. `queue_enabled`,
`contact_ttl_minutes`, `sticky_days` y `max_open_requests_default` son
**política de cola**: un valor mal puesto desarma el reparto de contactos
entre asesores documentado en `docs/DECISIONES.md` (2026-09-11, "Tablero
de la cola web"). Los 8 siguen cargándose por SQL a propósito, sin UI.

**La regla de `whatsapp_fallback` es más estricta que el `CHECK` de la
base.** `web_settings_whatsapp_chk` acepta `^\+?[0-9]{8,15}$` — un número
local de 8 dígitos sin `+` pasa el constraint pero arma un enlace `wa.me`
que no abre sin código de país. `validateWebSettingsInput`
(`lib/web-settings-validation.ts`) exige `+` obligatorio y más de 8
dígitos, y además no deja guardar el campo vacío si ya había un número
cargado — sólo cambiarlo por otro. El resto del formulario se guarda igual
mientras `whatsapp_fallback` siga en `NULL`; la pantalla lo avisa arriba,
de forma fija, en vez de bloquear el resto de los campos.

**`legal_business_name`/`tax_id` no se unifican con
`app_settings.company_legal_name`/`company_tax_id`.** Son dos columnas
físicas en dos tablas con el mismo significado de negocio (razón social y
NIT) pero propósito distinto — `web_settings` alimenta las páginas legales
del sitio público, `app_settings` los comprobantes de venta — separación ya
documentada en el `COMMENT ON TABLE` de `web_settings`. La pantalla muestra
el valor de `app_settings` como referencia de sólo lectura junto a cada
campo, con un aviso si ambos existen y difieren, pero edita sólo
`web_settings`: unificarlas invertiría esa separación deliberada.

## 2026-09-11 — Aviso de revalidación al sitio público: por sentencia, con `EXCEPTION`, y la URL también en `vault`

**Problema**: nadie llamaba a `POST /api/revalidar` del sitio
(`elimportador-web`) cuando cambiaba `web_settings`, `web_faqs` o
`web_articles` desde el CRM. El perfil de caché más largo (`ajustes`, sobre
`web_settings`, perfil `max` en
`elimportador-web/src/app/api/revalidar/esquemas/entrada.ts`) puede tardar
hasta 30 días en reflejar un cambio si nadie lo purga a mano.

**Qué se cambió**: `supabase/migrations/20260911163000_web_revalidate_webhook.sql`
agrega `public.notify_web_content_revalidate()` y un trigger **por
sentencia** (`FOR EACH STATEMENT`, no por fila) `AFTER INSERT OR UPDATE OR
DELETE` en cada una de las tres tablas, que manda la etiqueta que le
corresponde: `web_settings` → `ajustes` + `catalogo` (los `show_*` filtran
las vistas de vehículos), `web_faqs` → `preguntas`, `web_articles` →
`guias`. `web_testimonials` queda afuera: el sitio no tiene etiqueta de
testimonios en su esquema de entrada, así que mandarla daría `400` sin
revalidar nada. `vehicles` y `profiles` también quedan afuera a propósito:
sus cachés (`catalogo`, `asesores`) vencen solas cada hora y el scraper
escribe vehículos todo el día — un trigger por fila ahí saturaría el
webhook sin necesidad.

**Mismo patrón que `notify_push_webhook`** (`20260907123007`: lee un
secreto de `vault.decrypted_secrets`, llama `net.http_post`), con dos
diferencias deliberadas:

1. **La URL del sitio también sale de `vault`** (`web_revalidate_url`), no
   del código. `notify_push_webhook` la tiene hardcodeada porque su backend
   es siempre el mismo; acá no — el sitio todavía no está desplegado y
   local/producción van a apuntar a hosts distintos
   (`localhost:3001` vs. el dominio real). Sin los dos secretos
   (`web_revalidate_url` y `web_revalidate_secret`, que debe coincidir con
   `REVALIDATE_SECRET` del sitio) el trigger no hace nada — ni error, ni
   request.
2. **Sí tiene `EXCEPTION WHEN OTHERS`.** `notify_push_webhook` no lo tiene,
   y por eso un fallo suyo aborta la transacción de `notifications` que lo
   disparó (documentado en `docs/rbac/README.md`). Para contenido del sitio
   eso sería inaceptable: nadie debería perder un `UPDATE` de
   `web_settings` porque el sitio esté caído o falte cargar un secreto.

**Por qué por sentencia y no por fila**: la función no necesita ninguna
columna de la fila tocada, solo la etiqueta según qué tabla cambió. Un
`UPDATE`/`DELETE` masivo dispara una sola llamada al webhook en vez de una
por fila — verificado en local: un `UPDATE`/`DELETE` que afecta 0 filas
igual dispara el trigger una vez (comportamiento estándar de Postgres para
triggers `FOR EACH STATEMENT`), lo cual es aceptable acá porque el costo de
una revalidación de más es un `revalidateTag` ocioso, no una operación
cara.

**Ningún secreto ni URL en migración ni seed**, igual que
`notifications_push_webhook_secret`: se cargan a mano por entorno. Paso
agregado a `docs/web-publica.md` (ítem 6 de "Pasos obligatorios después de
aplicar", explícitamente después de desplegar el sitio, porque recién ahí
existe una URL real de producción). Verificado en local con los dos
secretos cargados desde `../elimportador-web/.env.local`: el contenedor de
la base no llega al `127.0.0.1:3001` del host (visto desde adentro del
contenedor no es el host — comportamiento esperado, no se tocó la red de
Docker), pero la escritura que dispara el trigger no se abortó, y la
request desencolada por `pg_net` (capturada antes de que el worker la
procese) tenía la URL, la cabecera `x-secreto` y el cuerpo
`{"etiquetas": [...]}` exactos que exige el contrato del sitio.

## 2026-09-11 — `web_faqs` despublicada hasta revisión: qué afirma cada fila sin validar y qué la bloquea

**Problema**: `public.web_faqs` se sembró con
`20260907130000_restore_seed_data_lost_in_squash.sql` (antes,
`20260901030000`). Como la columna tenía `is_published DEFAULT true`, las
diez filas quedaron publicadas en `web.faqs` sin que nadie las contrastara
contra lo que el sitio puede sostener hoy. Cruzadas con
`elimportador-web/docs/LEGALES-BRIEF.md`, varias afirman cosas que ese
documento todavía tiene como pregunta `[bloqueante]` sin responder, o que
la propia home del sitio ya retiró de su copy:

| Fila(s) (`sort_order`) | Pregunta                                                                | Afirma, textual                                                                                                               | Lo bloquea                                                                                                                                                                                                                                                                        |
| ---------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1                      | «¿Cuánto tarda importar un vehículo desde Estados Unidos?»              | «Entre 8 y 12 semanas...» / «En el portal del cliente usted ve en qué fase está el suyo, en todo momento.»                    | **P-01** `[bloqueante]`: desde qué hito exacto se cuenta el plazo y hasta cuál, sin responder. Ni siquiera coincide con el plazo que sí publica la home («45 a 70 días», LEGALES-BRIEF.md §3.3). Además, portal (ver fila 7).                                                     |
| 2                      | «¿El precio que veo en la ficha es el precio final?»                    | «...una cotización cerrada con todo incluido —transporte, flete, impuestos, trámites y nuestro servicio—...»                  | **P-08**/**P-09** `[bloqueantes]`: qué incluye exactamente "Puesto en Bolivia" y qué queda afuera, sin lista cerrada todavía. **P-10**: si el rango puede subir después, sin responder. "Cerrada" es justo la palabra que el brief no puede respaldar hoy.                        |
| 6                      | «¿Qué diferencia hay entre... Estados Unidos, ... China y ... oficina?» | «Los de China son unidades nuevas... con garantía de fábrica.»                                                                | **P-11**: si la empresa ofrece alguna garantía, sigue sin decidir — a propósito, dejada abierta por el dueño. Mientras tanto "no se escribe la palabra garantía en ninguna de las cinco páginas [legales]"; esta FAQ sí la escribe.                                               |
| 7                      | «¿Cómo sé en qué anda mi vehículo?»                                     | «Su asesor le entrega un acceso al portal del cliente. Con ese código usted ve la fase..., los documentos..., y los pagos...» | Portal del cliente es **fase 4, sin construir** (LEGALES-BRIEF.md §3.4 y P-15: ni la ruta ni el RPC de sesión existen todavía). La home ya retiró esa misma promesa de su copy («Acceso de solo lectura al estado de tu vehículo», marcada "todavía no existe (fase 4)" en §3.3). |
| 8                      | «¿Cómo se paga?»                                                        | «Cada pago que usted hace queda registrado y visible en su portal.»                                                           | Mismo bloqueo de portal que la fila 7.                                                                                                                                                                                                                                            |
| 9                      | «¿Qué pasa si pierdo la subasta?»                                       | «La garantía de participación no se pierde, queda para la próxima puja.»                                                      | **P-04** `[bloqueante]`: si no se gana la subasta, ¿se devuelve el 100 % de lo entregado? Sigue sin responder — la FAQ ya asume una política de devolución que nadie confirmó.                                                                                                    |
| 3                      | «¿Qué significa que un vehículo tenga título salvage?»                  | «Buena parte del parque importado en Bolivia entra así y queda impecable después de chapería.»                                | Sin `P` todavía; va al brief del sitio. Ninguna cifra ni evidencia del repositorio respalda "buena parte" ni "queda impecable" como resultado general.                                                                                                                            |
| 4                      | «¿Cuánto cuesta nacionalizar un vehículo en Bolivia?»                   | «...no hay un número escondido al final.»                                                                                     | Sin `P` todavía; va al brief del sitio. Es una garantía de transparencia sobre el desglose que nada en el repositorio compromete ni audita.                                                                                                                                       |
| 5                      | «¿Puedo importar un vehículo de cualquier año?»                         | «Antes de que usted ponga un peso, verificamos que el vehículo que le gustó sea importable. Es lo primero que revisamos.»     | Sin `P` todavía; va al brief del sitio. Roza **P-03**/**P-35** (qué paga el cliente antes del remate y qué determina si hay anticipo): promete un orden de verificación ("antes de... un peso") que el repositorio no define ni condiciona.                                       |
| 10                     | «¿Trabajan en todo el país?»                                            | «Coordinamos la entrega en el departamento que le quede cómodo.»                                                              | Sin `P` todavía; va al brief del sitio. No hay cobertura geográfica ni logística de entrega definida en el repositorio que respalde "en el departamento que le quede cómodo".                                                                                                     |

El criterio no es "choca con una `P-` `[bloqueante]`" — es que **lo que el
repositorio no respalda no está validado**, tenga o no una pregunta
numerada del brief detrás. Las filas 3, 4, 5 y 10 no tienen todavía su
propia `P-` en `LEGALES-BRIEF.md` (dos de ellas, 5 y 10, tocan preguntas
existentes de refilón), pero afirman resultados, garantías de transparencia
y procedimientos sin ningún respaldo verificable en el repositorio — el
mismo motivo por el que se despublican las otras seis. Quedan anotadas acá
para que, si se agrega una `P-` nueva en el brief del sitio, sea sobre esta
base y no desde cero. **Ninguna de las diez filas se vuelve a publicar sin
que el dueño la revise** — marcada con `P-` conocida o no.

**Qué se cambió**:
`supabase/migrations/20260911171500_web_faqs_despublicar_y_fix_comentario_revalidate.sql`
pone `is_published = false` en **toda** fila existente de `web_faqs` — no
solo las diez de arriba: no hay forma de saber desde acá si producción
tiene otras, y despublicar es reversible, publicar de más no tanto — y
cambia el `DEFAULT` de la columna a `false`, igual que ya tenía
`web_articles`. Mismo criterio que `is_client_visible` en el portal del
cliente y `is_public_listing` en vehículos: preferible que una fila nueva
no salga a internet hasta que alguien la revise. **Ningún texto se edita ni
se borra** — decidir qué corregir en cada respuesta es tarea del dueño,
aparte, y sigue sin pantalla en el CRM (se carga por SQL, igual que antes).

**Por qué no hizo falta un `supabase db reset` para confirmarlo**: se
revisaron los nueve archivos de `supabase/seed/` (`grep -rn "web_faqs\|
is_published" supabase/seed/*.sql`, cero resultados) — ninguno vuelve a
publicar una fila de `web_faqs`, así que aplicar la migración sobre la base
local ya en pie (`supabase migration up`) alcanza para verificar que
`web.faqs` pasa a devolver cero filas.

**Bloque aparte, misma migración**: corrige un `COMMENT ON FUNCTION`
desactualizado de `notify_web_content_revalidate()`
(`20260911163000_web_revalidate_webhook.sql`, ver la entrada anterior). El
comentario decía que la función arma la URL concatenando
`<vault.web_revalidate_url>/api/revalidar`; el código nunca hizo eso —
siempre usó `v_url` tal cual sale de `vault`, sin agregarle ningún sufijo,
que es además lo que ya pedía `docs/web-publica.md` (paso 6: cargar la URL
"con el path completo"). Sin cambio de comportamiento del trigger, solo del
texto que lo describe.

## 2026-09-11 — Pantalla de administración de `web_faqs` en el CRM

Ítem 7 de `docs/web-publica.md`, `/configuracion/sitio-web/preguntas`
(`getWebFaqs` en `queries/web-faqs.ts`; `createWebFaq`, `updateWebFaq`,
`setWebFaqPublished`, `deleteWebFaq`, `reorderWebFaqs` en
`actions/web-faqs-actions.ts`; `PreguntasScreen` en
`src/features/configuracion/components/preguntas/`), enlazada desde
`/configuracion/sitio-web`. Cierra el hueco que dejó la entrada anterior
("`web_faqs` despublicada hasta revisión"): hasta ahora publicar o corregir
una pregunta se hacía a mano por SQL; ahora hay listado, alta, edición,
orden, publicar/despublicar y borrar, calcado del patrón de
`/configuracion/sitio-web` (`web_settings`). No hizo falta ninguna
migración: la policy `"web_faqs: admin/owner gestionar"` ya cubre las
cuatro operaciones para admin/owner.

**Publicar exige confirmación explícita, despublicar no.** El pedido fue
que el diálogo deje explícito que el texto sale tal cual en el sitio y que
tiene que estar validado por el dueño — mismo mecanismo (`useConfirm`) que
ya usan `roles-admin.tsx` y `flujos-screen.tsx` para acciones que no se
pueden deshacer con un click. Despublicar es la operación reversible por
naturaleza (siempre se puede volver a publicar), así que no lleva el mismo
paso.

**La respuesta se exige no vacía por UX, no por la base.**
`web_faqs_q_not_blank_chk` sólo protege la pregunta; una fila con
`answer = ''` pasaría el `CHECK` pero el sitio la imprimiría en blanco.
`validateWebFaqInput` (`lib/web-faqs-validation.ts`, con test) agrega esa
regla y valida `category` contra los 6 valores de
`web_faqs_category_chk` (`general`, `usa`, `china`, `oficina`, `pagos`,
`legal`), la misma lista que puebla el `<select>` del formulario.

**El orden se persiste por índice, no por drag nativo con `sort_order`
ya resuelto en el servidor.** La pantalla usa
`components/ui/use-reorderable-list.ts` (el mismo hook de los galerías de
imágenes de `vehiculos`) para el arrastre local y optimista; al confirmar
con «Guardar orden», `reorderWebFaqs` reescribe `sort_order` de cada fila
como su índice en el array recibido. El guard de "otra pestaña ya borró la
fila" es el mismo patrón que `updateWebSettings`: un `UPDATE` con RLS de
por medio nunca lanza error con cero filas afectadas, así que
`updateWebFaq`/`setWebFaqPublished` comprueban `!data` tras el
`.select('id').maybeSingle()` y devuelven un mensaje explícito en vez de
"Guardado".

**Las diez filas sembradas en la migración anterior no se tocaron.** Se
probó todo el flujo (alta, edición, publicar/despublicar, reordenar,
borrar, y el caso de guardar una fila ya borrada desde otra pestaña) contra
filas nuevas creadas y borradas para la prueba —
`select count(*) filter (where is_published), count(*) from
public.web_faqs` siguió devolviendo `0, 10` al terminar.

## 2026-09-11 — Pantalla de administración de `web_articles` en el CRM

Ítem 8 de `docs/web-publica.md`, `/configuracion/sitio-web/guias`
(`getWebArticlesData` en `queries/web-articles.ts`; `createWebArticle`,
`updateWebArticle`, `setWebArticlePublished`, `deleteWebArticle`,
`reorderWebArticles` en `actions/web-articles-actions.ts`; `GuiasScreen` en
`src/features/configuracion/components/guias/`), enlazada desde
`/configuracion/sitio-web`. Mismo patrón que la entrada anterior
("Pantalla de administración de `web_faqs` en el CRM"): sin migración —
`"web_articles: admin/owner gestionar"` ya cubre las cuatro operaciones — y
mismo mecanismo de confirmación (`useConfirm`) para publicar. La portada
(`cover_url`) queda fuera de esta pantalla a propósito, por pedido
explícito: se administra en otra pieza de trabajo aparte.

**La vista previa usa `micromark` en el CRM, la misma versión mayor y sin
opciones que `elimportador-web/src/shared/markdown.ts`.** Es la única
dependencia nueva del repo (`"micromark": "4.0.2"`, pineada sin `^`, igual
que en el sitio). `renderArticleMarkdown()` (`lib/web-articles-markdown.ts`)
es literalmente `micromark(markdown)`, sin extensiones ni segundo
argumento: `allowDangerousHtml` queda en su default `false`, que es la
única frontera de sanitización real (un `<script>` o un `onerror=` salen
escapados como texto, un enlace `javascript:` sale con `href=""`). El test
replica los 6 casos de ataque de `markdown.test.ts` del sitio, más uno
propio: una tabla en sintaxis GFM no se convierte en `<table>`, porque
ninguno de los dos repos tiene instalada la extensión GFM — es CommonMark
puro en los dos lados, a propósito, para que la vista previa nunca prometa
algo que el sitio real no va a renderizar igual.

**El slug se sugiere, no se autogenera en cada tecla.** `slugifyTitle()`
(`lib/web-articles-slug.ts`, con test) arma una sugerencia a partir del
título (sin acentos, minúsculas, separado por guiones simples, cumple
`web_articles_slug_format_chk`) detrás de un botón «sugerir», no un
`useEffect` que reescriba el campo mientras el usuario tipea el título —
eso pisotearía una edición manual del slug sin avisar. `sin-guias-publicadas`
está reservado (`generateStaticParams` del sitio lo usa como slug falso
para no violar la regla de Next de no poder devolver cero params mientras
`web_articles` esté vacía) y `validateSlugFormat` lo rechaza explícitamente.
La unicidad del slug no es una regla pura — se comprueba en la action con
una consulta a `web_articles` acotada al propio slug, excluyendo la fila
que se está editando.

**El slug queda fijo desde la primera publicación, no mientras está
publicada.** La pantalla lee `published_at` (no `is_published`) para
decidir si el campo se puede editar: una guía despublicada después de
haber salido alguna vez sigue con el slug bloqueado, porque el pedido fue
que cambiarlo "rompe su URL" — y esa URL pudo haber quedado indexada o
compartida aunque hoy la guía esté despublicada. `updateWebArticle`
repite el mismo chequeo del lado del servidor (comparando el slug entrante
contra `published_at` de la fila actual), no confía en que el campo
deshabilitado del formulario alcance.

**`published_at` se fija una sola vez, `setWebArticlePublished` lee antes
de escribir.** Publicar no es un `UPDATE` directo a `is_published = true`:
primero lee `published_at` de la fila, y solo lo completa con `now()` si
todavía es `null` (`web_articles_publicado_chk` exige que no sea nulo
cuando `is_published`). Publicar, despublicar y volver a publicar un mes
después deja el mismo `published_at` del principio — el sitio lo muestra
como "fecha de la guía", no como "última vez que se tocó".

**`reading_minutes` se calcula en el servidor, nunca se manda desde el
formulario.** `computeReadingMinutes()` (misma función que arma el
`payload` en `validateWebArticleInput`) cuenta palabras separadas por
espacio sobre el cuerpo ya recortado, a 200 palabras por minuto, con un
mínimo de 1 — no desarma la sintaxis de Markdown a propósito, es una
estimación y no vale la pena que diverja del cálculo del servidor por un
caso raro de parseo. El formulario muestra la misma estimación en vivo
junto al editor (llamando a la misma función, solo para mostrar un número
mientras se escribe) pero el `FormData` que se manda al servidor no incluye
ningún campo `reading_minutes`: la action siempre lo recalcula del cuerpo
validado.

**El autor solo sale de perfiles con `is_public_profile = true`.**
`web.guias` no filtra por esa columna en su `LEFT JOIN` a `profiles` (a
diferencia de `web.asesores`), así que nada en la base impedía asignar de
autor a un perfil que nunca activó ser público — el pedido fue restringir
esto del lado del CRM porque el sitio publica nombre y foto de quien se
elija ahí. `getWebArticlesData` trae dos conjuntos de perfiles: los
elegibles para el selector (`is_public_profile = true`) y, aparte, los que
ya están asignados como autor de alguna guía (elegibles o no), acotados a
esos ids — para poder seguir mostrando el nombre de un autor al que le
sacaron `is_public_profile` después de asignarlo, sin que la pantalla lo
haga desaparecer en silencio.

**Borrar una guía publicada avisa que su URL deja de existir; despublicar
no pide confirmación.** Mismo mecanismo que "Publicar" en `web_faqs`
(`useConfirm`, con el mismo texto: "el texto sale tal cual en el sitio,
confirmá que el dueño ya lo validó"), pero el diálogo de borrado agrega la
ruta pública (`/guias/<slug>`) cuando `is_published` es `true`. Despublicar
es reversible (se puede volver a publicar) y no lleva confirmación, igual
que en preguntas.

**No se creó ninguna guía de ejemplo.** Se probó el flujo completo (alta
con sugerencia de slug, vista previa, selector de autor restringido,
publicar con confirmación, edición con slug bloqueado tras publicar, y
borrado de una guía publicada con el aviso de URL) contra una fila nueva
creada y borrada para la prueba — `select count(*) from public.web_articles`
volvió a dar `0` al terminar.

## 2026-09-11 — Portada de guías (`cover_url`) + `web.guias` exige autor público en el join

Cierra lo que la entrada anterior ("Pantalla de administración de
`web_articles`...") dejó explícitamente afuera: "la portada (`cover_url`)
queda fuera de esta pantalla a propósito... se administra en otra pieza de
trabajo aparte". Migración `20260911180000_web_articles_cover_storage.sql`
(detalle técnico en `docs/web-publica.md`, sección "Portada de guías
(`web-articles`) y autor no público en `web.guias`").

**Bucket propio (`web-articles`), no `catalog`/`office`.** Los objetos se
nombran por hash de contenido (`uploadImageByHash`), así que dos catálogos
compartiendo bucket compartirían objeto — y la limpieza de huérfanos de
uno borraría la foto que el otro seguía usando. Mismo tamaño/mime types que
`office` (5 MB, `webp`/`jpeg`/`png`, sin HEIC) y mismo patrón de policies
(lectura pública, escritura `admin`/`owner` vía `public.get_my_role()`).

**Las cuatro capas contra huérfanos, con una sola columna en vez de una
tabla hija.** A diferencia de `office_vehicle_images`/`catalog_vehicle_images`
(una fila por foto), `web_articles.cover_url` es una sola columna de texto
— no hay tabla de imágenes que sincronizar con `syncOfficeImages`. El
refcount (`cleanupOrphanWebArticleCoverObjects` en
`web-articles-actions.ts`, calco de `cleanupOrphanOfficeObjects`) cuenta
filas de `web_articles` con ese `cover_url` exacto antes de borrar el
objeto, así que dos guías con la misma imagen (mismo hash) comparten objeto
sin que borrar una se lo lleve a la otra — verificado a mano con dos filas
compartiendo portada (ver `docs/web-publica.md`). El rollback si la fila
falla tras subir (slug ocupado, autor inválido, error del `insert`/`update`)
se resuelve con el mismo refcount: como recién subida no tiene aún ninguna
fila que la referencie, contar 0 y borrar es exactamente lo que corresponde
— no hace falta una rama de código aparte para "deshacer". Cascada al
borrar: `deleteWebArticle` ahora lee `cover_url` antes del `DELETE` (antes
no leía nada) y corre el refcount después.

**Subida diferida al cliente, no al server action.** Igual que
`OfficeVehicleModal`: el `File` vive en el estado de `ArticleFormModal`
hasta que se aprieta Guardar (`uploadNewWebArticleCover`, que comprime con
`compressImage` y sube con `uploadImageByHash`); cancelar el modal no deja
nada en Storage. La portada se manda como URL ya subida dentro del mismo
`FormData` que el resto del formulario (`cover_url`), no como archivo — los
server actions de Next tienen el límite de 2 MB del `CLAUDE.md` raíz.

**`web.guias` ahora exige `is_public_profile` en el join, no solo en el
CRM.** La entrada anterior documentó a propósito que esa vista no filtraba
por esa columna en su `LEFT JOIN` (a diferencia de `web.asesores`) y que la
restricción vivía solo del lado de `resolveAuthorId`. Se revisa esa
decisión: con `web.guias` otorgada a `anon`, un `author_id` escrito por
fuera del CRM, o un autor al que le sacan `is_public_profile` después de
asignarlo a una guía ya publicada, seguía exponiendo nombre y foto sin que
nada en la base lo impidiera. Se agrega la condición al `LEFT JOIN`
(`p.id = a.author_id and p.is_public_profile`), no a un `WHERE`: la guía
sigue publicándose, solo que `autor`/`autor_avatar`/`autor_handle` salen
`NULL` en vez de desaparecer la fila o seguir publicando datos de un
perfil no público. Mismas columnas, mismo orden, mismos tipos — el
contrato del sitio no cambia. El selector de autor del CRM sigue
restringido a perfiles públicos como antes; este cambio es la red de
seguridad del lado de la base, no un reemplazo.

**Verificado con los tres roles reales (`supabase-js`, no
`service_role`):** `admin@importadora.bo` sube al bucket nuevo y la URL
pública responde `200` sin sesión; `asesor1@importadora.bo` (no
admin/owner) y un cliente anónimo reciben ambos "new row violates row-level
security policy" al intentar subir. `pnpm gen:types` no cambió
`database.generated.ts` (columna ya existía en `public`); `pnpm
gen:sql-snapshot` sí, por el hash de la migración nueva — sin agregar
ningún test a `test/sql-parity/manifest.ts`, porque esta migración no
introduce ninguna regla que hoy dependa de TypeScript. `select count(*)
from public.web_articles` y `select count(*) from storage.objects where
bucket_id = 'web-articles'` volvieron a dar `0` al terminar.

## 2026-09-11 — Alcance del consentimiento de testimonios (qué autorizó, no solo que autorizó) + bucket sin lectura pública

Cierra P-19 de `elimportador-web/docs/LEGALES-BRIEF.md` ("¿cubre foto,
nombre y ciudad?, ¿se puede retirar?"), que la entrada anterior
("Consentimiento de testimonios...") dejó explícitamente abierta: esa
migración prueba QUIÉN autorizó, CUÁNDO y por QUÉ CANAL, pero no QUÉ
autorizó — un testimonio con las tres columnas cargadas publicaba ciudad,
foto y vehículo aunque el cliente solo hubiera autorizado el texto.
Migración `20260911190000_web_testimonios_alcance_y_bucket.sql` (detalle
técnico y verificación completa en `docs/web-publica.md`, sección "Alcance
del consentimiento y retiro").

**Solo base — sin pantalla.** Igual que la migración anterior de
consentimiento, esto no construye ninguna UI en el CRM para cargar el
alcance ni para retirarlo; queda para otra pieza de trabajo, explícitamente
pedida así.

**Tres casillas `NOT NULL DEFAULT false`, no nullable como
`consent_given_by/at/channel`.** A diferencia de esas tres (donde `NULL`
significa "todavía no hay registro" y bloquea toda la fila), acá no hace
falta un tercer estado: si nadie cargó el alcance de un dato, lo correcto
es no publicar ese dato — no dejarlo en un limbo. `ADD COLUMN ... DEFAULT
false` alcanza también a las filas que ya existían, así que ningún
testimonio previamente publicado con foto/ciudad/vehículo sigue
publicándolos después de esta migración sin que alguien revise
explícitamente y prenda la casilla — incluso si ya tenía consentimiento
completo cargado. El nombre (`client_name`) y el texto (`quote`) quedan
sin casilla a propósito: el nombre se publica tal como se carga (iniciales
si eso fue lo autorizado, no un segundo campo "nombre público") y sin
texto no hay testimonio.

**Retirar no borra, se suma.** `consent_withdrawn_at` es otra columna,
no un `UPDATE` que pisa `consent_given_by/at/channel` a `NULL`: la
migración anterior ya había decidido que esas tres son "evidencia, no
display" (ver su propio comentario en `consent_given_by`), y borrarlas al
retirar destruiría esa evidencia justo cuando más importa (quién autorizó
originalmente sigue siendo relevante después de un retiro). `web.testimonios`
excluye con `consent_withdrawn_at IS NULL` en el `WHERE`, junto a las
condiciones que ya existían.

**El filtro de alcance va en el `SELECT` (`CASE WHEN ... THEN ... ELSE
NULL END`), no en el `WHERE`.** La fila se sigue publicando aunque una
casilla esté apagada — solo ese dato puntual sale `NULL` — a diferencia del
retiro, que si saca la fila entera. Mismas 6 columnas, mismo orden, mismos
tipos que siempre; `CREATE OR REPLACE VIEW` conserva los grants por no
cambiar la lista de columnas, y se restatan explícitos igual, por el mismo
régimen que ya usa el resto del schema `web`.

**Bucket `web-testimonials`: público a nivel de storage, sin policy de
lectura pública.** Mismo formato que `web-articles` (5 MB,
`webp`/`jpeg`/`png`), pero con una sola diferencia deliberada: no lleva la
policy `select ... to public` que sí tienen `office`/`catalog`/
`web-articles`. Verificado en local que las dos cosas que parecen
contradictorias son ambas ciertas a la vez: la URL pública de un objeto
conocido (`/storage/v1/object/public/web-testimonials/<path>`) sigue
sirviendo la imagen sin sesión (`200`), porque esa ruta de descarga
puntual la habilita el flag `public` del bucket en sí, independiente de
las policies de `storage.objects` — pero `list()` del bucket devuelve
`0` objetos tanto para `anon` como para un asesor autenticado sin rol
admin/owner, porque esa operación sí pasa por RLS y no hay ninguna policy
de `select` que la autorice para esos roles. Son caras de clientes reales:
que se puedan mostrar de a una (el uso real, desde `photo_url`) sin que se
puedan enumerar todas juntas.

**No se tocó ninguna policy de otro bucket, ninguna RLS existente de
`public.web_testimonials` (la de "admin/owner gestionar" ya cubre las
cuatro columnas nuevas, son parte de la misma fila) ni las columnas
públicas de `web.testimonios`.** Tampoco se agregó el trigger de
revalidación: el sitio no tiene etiqueta `testimonios` en
`elimportador-web/src/app/api/revalidar/esquemas/entrada.ts` (documentado
ya en la migración `20260911163000`).

**Verificado con los tres roles reales (`supabase-js`, no
`service_role`)** y con los tres casos SQL de `web.testimonios` (alcance
apagado, alcance prendido, consentimiento retirado) — ver
`docs/web-publica.md`. `pnpm gen:types` esta vez sí cambió
`database.generated.ts` (cuatro columnas nuevas en `public`, sin alias
nuevo en `database.ts` porque ningún código de aplicación consume todavía
esta tabla); `pnpm gen:sql-snapshot` también, por el hash de la migración.
`select count(*) from public.web_testimonials` y `select count(*) from
storage.objects where bucket_id = 'web-testimonials'` volvieron a dar `0`
al terminar.

## 2026-09-11 — Editor de `web_testimonials` en el CRM

Ítem 9 de `docs/web-publica.md`, `/configuracion/sitio-web/testimonios`
(`getWebTestimonialsData` en `queries/web-testimonials.ts`;
`createWebTestimonial`, `updateWebTestimonial`,
`setWebTestimonialPublished`, `withdrawWebTestimonialConsent`,
`deleteWebTestimonial`, `reorderWebTestimonials` en
`actions/web-testimonials-actions.ts`; `TestimoniosScreen` en
`src/features/configuracion/components/testimonios/`), enlazada desde
`/configuracion/sitio-web`. **Sin migración**: las dos anteriores
(`20260911110000`, `20260911190000`) ya dejaron toda la base que esta
pantalla necesita — esto es solo la UI/CRUD encima.

**Calco deliberado de guías, no una pantalla nueva desde cero.** Mismo
patrón de acciones `'use server'`, mismo `useConfirm` para publicar
(idéntico texto: "Este texto va a aparecer tal cual en el sitio
público...") y borrar, mismo `useReorderableList` para el orden por drag &
drop, y la misma subida de foto con las cuatro capas contra huérfanos
(commit diferido, rollback si la fila falla tras subir, refcount al
reemplazar/quitar, cascada al borrar) sobre el bucket `web-testimonials`
que ya existía. La única pieza nueva de UI ajena a guías es el selector de
lead: reutiliza `LeadCombobox` (`@/features/leads/components/lead-combobox`)
tal cual, el mismo componente que usa `LinkWebContactLeadModal` en
notificaciones — no se escribió un combobox propio.

**El trío quién/cuándo/canal se bloquea después de la primera carga, y
esa condición vive en la action, no solo en la UI.** `updateWebTestimonial`
lee `consent_given_by` de la fila actual antes de tocar nada: si no es
`null`, ignora lo que venga en el `FormData` para los tres campos y
conserva los valores existentes — aunque alguien manipulara el DOM o
llamara la action a mano, no hay forma de pisarlos desde el cliente. El
formulario ni siquiera renderiza esos tres inputs una vez cargados: los
muestra como texto, con la instrucción explícita de que un error se
corrige borrando y recreando, no editando.

**Apagar el alcance de foto no es un cambio de columna, es un borrado de
Storage.** `photo_url` es una URL pública directa a un objeto de un bucket
público — ocultarla en la vista (`web.testimonios` ya hace esto desde la
migración anterior) no le saca visibilidad a quien ya tiene el link. Por
eso `updateWebTestimonial`, cuando `consent_scope_photo` pasa de `true` a
`false`, fuerza `photo_url = null` en el mismo `UPDATE` sin importar qué
mandó el cliente, y corre el mismo refcount por hash que usa guías
(`cleanupOrphanWebTestimonialPhotoObjects`, calco de
`cleanupOrphanOfficeObjects`) para borrar el objeto del bucket si ya nadie
más lo referencia.

**Prender una casilla de alcance después de guardar es un permiso nuevo,
no una edición — y esto se decidió que se aplica siempre, no solo mientras
el consentimiento sigue sin registrar.** `validateScopeTransition`
(`lib/web-testimonials-validation.ts`) rechaza cualquier transición
`false → true` en un `UPDATE`, independientemente de si el testimonio ya
tiene consentimiento completo o sigue siendo un borrador: la regla pedida
fue "no prender después de guardadas", sin excepción para el caso
borrador. Consecuencia práctica: el flujo esperado es cargar contenido +
consentimiento + alcance completos en una sola alta; un testimonio creado
sin alcance no puede "completarse" después por edición, solo con una fila
nueva. Se decidió no suavizar esta regla porque así se pidió
explícitamente y la alternativa (permitir prender antes de que el
consentimiento esté completo) reintroduciría la ambigüedad de "qué se
guardó vs. qué se autorizó" que esta pieza de trabajo vino a cerrar.

**Retirar es idempotente y no toca la evidencia original.**
`withdrawWebTestimonialConsent` en un testimonio ya retirado devuelve
`{ ok: true }` sin volver a escribir nada (evita un error confuso si se
hace doble clic); en uno vigente, fija `consent_withdrawn_at`, despublica,
borra la foto (mismo refcount) y dejó explícitamente afuera del `UPDATE`
a `consent_given_by`/`consent_given_at`/`consent_channel` — quién y
cuándo autorizó siguen siendo ciertos después de un retiro, es el permiso
de publicar el que se revoca, no el hecho histórico de que alguna vez se
autorizó. Un testimonio retirado pierde Editar y Publicar en el listado
(`TestimonialList`) y `updateWebTestimonial` lo rechaza también del lado
del servidor si igual se lo intentara editar.

**Casos borde, todos cubiertos sin código nuevo porque ya son el patrón
establecido de guías/preguntas.** Advisor por URL directa →
`requireRole('admin', 'owner')` en la página, igual que el resto de
`/configuracion`. Error de base sin perder lo tipeado → el `catch`/rama de
error del formulario nunca resetea los campos de texto. Fila borrada en
otra pestaña → mismo mensaje "ya no existe... recargá la lista" que ya
usan `updateWebArticle`/`updateWebFaq`. Subida de foto que falla a mitad →
se sube primero desde el cliente (antes de armar el `FormData`); si falla,
nunca se llama a la action, así que la fila nunca queda a medio escribir.

**Verificación**: sin browser headless disponible en este entorno
(`chromium-cli` no está instalado), no se pudo manejar la UI a clicks. Se
verificó en cambio de punta a punta contra la base y el storage reales, con
dos escenarios completos: alta con consentimiento + foto → publicar →
apagar el alcance de foto (confirma que se borra el objeto y `foto` sale
`NULL` en `web.testimonios`); y alta publicada → retirar consentimiento con
foto (confirma que se despublica, se borra la foto, `web.testimonios` deja
de devolver la fila, y quién/cuándo/canal siguen intactos). `pnpm build`
generó la ruta `/configuracion/sitio-web/testimonios` sin errores y las 22
pruebas puras nuevas cubren fecha futura, canal ajeno, prender una casilla
después de guardar, publicar sin consentimiento y publicar un retirado.
`public.web_testimonials` y `storage.objects` (bucket `web-testimonials`)
quedaron en `0` filas/objetos al terminar. Sin migración: no hubo que
correr `gen:types` ni `gen:sql-snapshot`.

## 2026-09-12 — Alta del portal del cliente + casillas `is_client_visible` en el CRM

Cierra los puntos 4 y 5 de "Lo que hay que construir en el CRM"
(`docs/web-publica.md`). Las funciones (`grant_lead_portal_access`,
`revoke_lead_portal_access`) y las columnas (`is_client_visible`,
`client_label`, `client_description` en `vehicle_states`;
`is_client_visible` en `vehicle_documents` y `vehicle_follow_ups`) ya
existían en la base — trabajo puro de aplicación, **sin migraciones, sin
policies ni grants nuevos**.

**`vehicle_states` va directo a la tabla, no por `update_vehicle_state()`.**
El RPC existente (`updateState` en `vehicle-state-actions.ts`) es el único
camino de escritura hoy en `/configuracion/flujos`, pero no tiene parámetros
para los tres campos nuevos. Extenderlo hubiera significado sumarle
parámetros a una función `SECURITY DEFINER` que existe únicamente para que
la mutación y su fila de `audit_logs` viajen juntas en una transacción (la
policy de `audit_logs` es `WITH CHECK (false)` para `authenticated`) — y
estos tres campos no tienen requisito de auditoría en el pedido. La policy
`"vehicle_states: owner CRUD"` (`FOR ALL` a `owner`) ya cubre un `UPDATE`
directo por PostgREST, así que `updateStateClientVisibility` (nueva action
en `vehicle-state-actions.ts`) escribe directo a la tabla, con el mismo gate
(`denyUnlessCanConfigStates`) y el mismo `revalidateFlujos()` que las otras
cuatro. Se decidió así en vez de "corregir" después a RPC: la policy ya
alcanza, y sumar auditoría a estos tres campos no era parte del pedido.

**El gate del panel de portal (`canManagePortalAccess`) reusa señales
existentes en vez de reimplementar el chequeo de la RPC.** `grant_lead_
portal_access()`/`revoke_lead_portal_access()` exigen ser asesor con
`lead_advisors` vigente sobre el lead (cualquier `access_type`, no solo
`owner`) o admin/owner por **rol real** (`get_my_role()`, no la perspectiva
simulada). `/leads/[id]/page.tsx` ya calculaba `canWriteLead` (mismo
predicado, sin el bypass de rol) para gatear edición/tags/oportunidades —
sumarle `profile.role === 'admin' || profile.role === 'owner'` (rol real,
no `isAdmin` que sí seguiría la perspectiva) reconstruye exactamente el
predicado de la RPC sin una tercera implementación del mismo chequeo. Las
server actions (`grantLeadPortalAccess`/`revokeLeadPortalAccess`) gatean
además con `canWriteLead(profileId, leadId)` de `queries/lead-scope.ts` —
mismo helper que ya usan `createOpportunity`/`transferLeadOwnership` — antes
de llamar al RPC, que queda como defensa en profundidad.

**La lectura del estado del portal no necesitó una función nueva.** La
policy de `SELECT` sobre `lead_portal_access` (`"lead_portal_access: asesor
dueño del lead"`) ya scoped a "asesor activo del lead o admin/owner", así
que `getLeadPortalStatus` es un `.from('lead_portal_access').select('*')`
llano — la RLS hace todo el trabajo de scoping.

**El código IPV-XXXXX no es secreto, pero el flujo lo trata como si lo
fuera la primera vez.** El comentario de la tabla en la base ya aclara que
el código "no es secreto por sí solo — la clave es la que protege", así que
`LeadPortalAccessPanel` lo sigue mostrando en el estado persistente (con
copiar) después del alta — no tendría sentido esconderlo si el asesor
necesita volver a dictarlo en una llamada futura. Lo que sí se refuerza es
el momento del alta/reset: un modal de resultado aparte, con el código en
grande y un botón de copiar, para que quede claro que hay que dictarlo
ahora. La clave la escribe siempre el asesor (mínimo 8, validado por la
RPC) — no se generó ni se propuso ninguna acá, según lo pedido.

**Reset vs. reactivación vs. alta son la misma RPC, pero el modal avisa
distinto antes de que la aprieten.** `grant_lead_portal_access()` hace
upsert y conserva el `access_code` si ya existía una fila (esté habilitada
o revocada) — la única diferencia visible para el asesor es qué le va a
pasar a la clave/código. `LeadPortalAccessPanel` deriva el modo (`grant` /
`reset` / `reactivate`) de `status` y cambia el texto de advertencia antes
del submit, nunca después.

**Los tres campos de visibilidad arrancan y quedan en `false`/vacío — no se
sembró ninguno.** Ni las 24 etiquetas de `vehicle_states.client_label` (las
define el dueño, no este trabajo) ni ningún documento/seguimiento existente
quedó marcado visible. `is_client_visible` en documentos/seguimientos se
prende en dos lugares por diseño: al cargar (checkbox en el formulario de
alta/subida) y en el propio listado (`Switch` de `src/components/ui/
switch.tsx` en cada fila de `DocumentHistoryPanel`/`SeguimientosTab`) — a
propósito, no sólo dentro de un modal de edición, porque el pedido fue
explícito ("visible en el listado, no escondida en un modal"). El checklist
principal de documentos (`DocumentChecklistPanel`/`TypedUploadButton`) no se
tocó: comparte la misma lista `documents` que `DocumentHistoryPanel` (ambos
paneles renderizan uno debajo del otro en la ficha del vehículo), así que el
toggle de un solo lado ya cubre todos los documentos, y el checklist
mantiene su diseño deliberado de "nunca un campo extra al lado del archivo".

**Verificación**: `pnpm typecheck && pnpm run lint && pnpm test && pnpm build`
en verde (958 pruebas, incluidas las nuevas de `grantLeadPortalAccess`/
`revokeLeadPortalAccess` en `src/features/leads/actions.test.ts`, mismo
arnés `fakeSupabase`/`canWriteLead` que ya usaba el archivo). Sin migración:
no hizo falta correr `gen:types` ni `gen:sql-snapshot`.

## 2026-09-12 — `web.portal_snapshot` nunca cae al nombre interno de fase

`fase` y cada hito de `linea_tiempo` armaban el nombre con
`coalesce(s.client_label, s.name)`. Con las tres casillas de visibilidad
recién dadas de alta (entrada anterior) y todavía en `false`/vacío, el bug
no se había notado, pero era real: una fase marcada `is_client_visible =
true` sin `client_label` cargado le mostraba al cliente el nombre interno
(«En yarda Anai», «Esperando título ZAC»), que además revela con qué
proveedores trabaja la empresa — exactamente lo que prohíbe
`.claude/rules/portal.md` de `elimportador-web`, y lo contrario de lo que
`flow-inspector.tsx` ya le promete al dueño («sin ese nombre cargado, la
fase no aparece en el portal aunque esta casilla esté prendida»).

**Qué se cambió**: migración nueva
(`20260912100000_portal_snapshot_requires_client_label.sql`) con
`CREATE OR REPLACE FUNCTION` sobre `web.portal_snapshot` — no se edita el
dump (`20260907123007_remote_schema.sql`), la regla del repo es no tocarlo a
mano. Las dos subqueries de `fase` y `linea_tiempo` agregan `client_label is
not null` a su `where` (junto al `is_client_visible` que ya estaba), y el
`coalesce(s.client_label, s.name)` pasa a ser directamente `s.client_label`
— con el filtro garantizado, el fallback al nombre interno ya no puede
dispararse, así que dejarlo hubiera sido una promesa falsa en el código
mismo. `fase` sigue devolviendo `null` sin fila visible (no se envolvió en
`coalesce`, es el comportamiento pedido); `linea_tiempo` sigue devolviendo
`[]` sin ningún hito con etiqueta (el `coalesce(..., '[]'::jsonb)` que ya
envolvía el `jsonb_agg` no cambió).

**Verificado a mano contra la base local**, no hay test automatizado que
cubra `portal_snapshot` (ni `sql-parity` ni otro): contra el lead de
`IPV-PRUEB` (Ford F-150, 14 hitos de historial), con las 24 etiquetas reales
todavía sin cargar la base arrancó en `fase: null` / `linea_tiempo: []`.
Prendiendo `client_label`/`is_client_visible` en tres fases de prueba (la
fase actual, un hito del historial, y una tercera con `is_client_visible =
true` pero **sin** etiqueta) confirmó los tres casos: la fase actual
etiquetada aparece, el hito etiquetado aparece, y la fase visible-sin-
etiqueta queda afuera de `linea_tiempo` — y revirtiendo las tres filas
`portal_snapshot` volvió exactamente al `null`/`[]` de partida. No se dejó
ninguna casilla real prendida ni ninguna etiqueta cargada; eso lo decide el
dueño.

**Verificación**: `pnpm typecheck && pnpm run lint && pnpm test && pnpm build`
en verde tras `pnpm gen:sql-snapshot` (la migración nueva movía el hash que
vigila `snapshot-freshness.test.ts` — ver
[Tests de `sql-parity`](web-publica.md) / `CLAUDE.md`).

## 2026-09-12 — `web.portal_snapshot` recorta `embarque` y `aduana`

La entrada anterior blindó `fase`/`linea_tiempo` para que nunca revelen el
nombre interno de una fase (con qué proveedor trabaja la empresa), pero
`embarque` y `aduana` no tienen ningún flag de visibilidad y salían
enteros: el cliente recibía el nombre de los puertos de origen y destino,
la referencia del embarque y el nombre del almacén aduanero — el mismo tipo
de dato interno que el filtro de fases acababa de esconder del otro lado.
Con eso adentro, esconder el nombre interno de una fase no protegía nada.

**Qué se cambió**: migración nueva
(`20260912160000_portal_snapshot_trims_embarque_aduana.sql`) con
`CREATE OR REPLACE FUNCTION` sobre `web.portal_snapshot`, partiendo del
cuerpo vigente de `20260912100000` (no del dump). `embarque` pierde
`referencia`, `origen` y `destino` — quedan `estado`, `zarpe`, `eta`,
`arribo`. `aduana` pierde `canal` y `almacen` — quedan `dui`, `aceptada`,
`vence_impuesto`. Los dos `left join public.ports` (alias `po`/`pd`) que
solo alimentaban `origen`/`destino` se sacaron de la función por quedar sin
uso; la tabla `ports` sigue viva fuera de ella. `pagos` no se tocó: su
`referencia` es la del pago del cliente, no un dato de proveedor. El resto
del cuerpo (`cliente`, `asesor`, `fase`/`linea_tiempo` con su filtro
`client_label is not null`, `documentos`, `notas`) se copió sin cambios.

**Verificado a mano contra la base local**, mismo lead `IPV-PRUEB` que la
entrada anterior (recreado a mano tras `supabase db reset`, no persiste en
seeds): con la fase «Alistamiento / preparación final» prendida a mano
(`is_client_visible = true`, `client_label = 'Alistamiento final'`, ya que
en local el `UPDATE` por nombre de `20260912130000`/`20260912140000` no
matchea nada — corre antes que los seeds que insertan `vehicle_states`) y
un embarque/declaración de prueba con las 7 columnas que quedan y las 5 que
se sacan, `portal_snapshot` devolvió `fase.nombre = "Alistamiento final"`,
`embarque` con exactamente `estado`/`zarpe`/`eta`/`arribo` y `aduana` con
exactamente `dui`/`aceptada`/`vence_impuesto` — sin `referencia`, `origen`,
`destino`, `canal` ni `almacen`. Revertido todo después (fase, lead,
embarque y declaración de prueba): no queda ninguna casilla prendida ni
dato de prueba en la base local.

**Verificación**: `pnpm typecheck && pnpm run lint && pnpm test && pnpm build`
en verde tras `pnpm gen:sql-snapshot` (mismo motivo que la entrada
anterior: la migración nueva mueve el hash de `snapshot-freshness.test.ts`).

## 2026-09-12 — Cuatro `.update()` que reportaban "Guardado" sin escribir nada

PostgREST no distingue "no había nada que cambiar" de "no tenías permiso": un
`.update().eq('id', x)` cuya fila rechaza la policy RLS de `UPDATE` devuelve
`{ data: null, error: null }` — cero filas afectadas, sin error. Cuatro
escrituras tomaban ese `error: null` como éxito: `updateStateClientVisibility`
(`vehicle-state-actions.ts`), `updateVehicleFollowUp` y
`setVehicleFollowUpClientVisible` (`vehiculos/actions/actions.ts`), y
`setVehicleDocumentClientVisible` (`vehicle-documents.client.ts`). No era
teórico: la policy `"vehicle_follow_ups: editar"` exige `created_by =
auth.uid()` o admin/owner, así que un asesor editando el seguimiento de un
colega veía "Guardado" sin que nada se guardara — y si era la casilla de
visibilidad para el cliente, el cliente nunca se enteraba de la novedad.

**Qué se cambió**: las cuatro pasan a `.update(...).select('id').maybeSingle()`
y comprueban `!data` antes de reportar éxito — la misma convención que ya
usaba `updateCompanyInfo` (`settings-actions.ts`) y las acciones de
testimonios/FAQs/guías de la web pública. `updateStateClientVisibility` y las
dos de `vehicle_follow_ups` son inambiguas: la policy de `SELECT` de
`vehicle_states` es `USING (true)` y la de `vehicle_follow_ups` es un
superconjunto estricto de la de `UPDATE` (mismo `deleted_at IS NULL AND
(creador u admin/owner)`, más el caso `visibility = 'public'` que sólo agrega
la de `SELECT`), así que cualquier fila que el `UPDATE` alcanza a escribir
siempre se puede releer después — `!data` sólo puede significar que RLS
rechazó la escritura.

`vehicle_documents` es distinto: su policy de `UPDATE` exige
`has_permission('logistics.document.write')` y la de `SELECT` exige
`has_permission('logistics.read.all') OR
can_access_vehicle_logistics(vehicle_id)` — predicados independientes, sin
relación entre sí. Postgres filtra el `RETURNING` de un `UPDATE` por la
policy de `SELECT`, así que un rol con `document.write` pero sin ninguno de
los dos caminos de lectura escribiría la fila igual y el `.select()` la
devolvería vacía de todos modos: indistinguible de un `UPDATE` bloqueado. Con
los roles de hoy (owner/admin siempre tienen ambos permisos juntos; advisor
no tiene ninguno) esto no ocurre, pero nada en el esquema lo garantiza para un
rol futuro creado vía `rbac_create_role`. Se resolvió con una desambiguación
explícita: si `!data`, se llama a la nueva server action
`checkCanWriteVehicleDocuments()` (`vehiculos/actions/actions.ts`), que
delega en `getLogisticsPermissions()`/`getEffectivePermissions()` — el único
gate de permisos permitido por el lint del repo
(`no-restricted-syntax` en `eslint.config.mjs`, que prohíbe llamar
`has_permission()`/`my_permissions()`/`my_effective_permissions()` como RPC
fuera de `@/features/auth/lib/permissions`, precisamente para que no vuelva
`ROLE_GATE`, la copia en TypeScript del `CASE` de SQL que la Fase 3 del RBAC
borró — ver `docs/rbac/00-diseno-rbac.md §6.4`). Si el permiso da `true`, la
fila sí se escribió y el mensaje lo dice explícitamente en vez de reportarla
como bloqueo; si da `false`, es un bloqueo real.

No se tocó ninguna policy RLS ni se convirtió ninguna de las cuatro en RPC de
Postgres nueva — `checkCanWriteVehicleDocuments` es una Server Action de
Next.js que envuelve lectura ya existente, no una función nueva en la base.

**Verificación**: `pnpm typecheck && pnpm run lint && pnpm test && pnpm build`
en verde (958 pruebas). A mano, con Playwright contra `pnpm dev` y la base
local: logueado como `asesor1@importadora.bo` (rol Asesor) sobre un
seguimiento del Subaru Outback (`d0000000-…-068`) creado por
`admin@importadora.bo`, togglear "visible para el cliente" mostró el toast
rojo `"No se pudo guardar: no tenés permiso para editar este seguimiento (o
ya no existe)."` y el switch quedó sin cambiar tras la respuesta — de control,
creando una nota propia con el mismo usuario y prendiendo su switch se vio el
toast verde `"Nota registrada"` y el switch sí cambió de estado. Sin
migración: no hizo falta `gen:types` ni `gen:sql-snapshot`.

## 2026-09-12 — Admin administra `/configuracion/flujos` igual que el dueño (cierra G2)

El encabezado de `20260907140001_config_vehicle_state_rpcs.sql` (líneas
48-54) documentaba una asimetría deliberadamente no resuelta, marcada "G2":
`vehicle_state_requirements` se gatea con la clave
`has_permission('logistics.state_config.write')`, mientras `vehicle_states` y
`vehicle_state_transitions` —dos policies más las 4 RPC `SECURITY DEFINER`
que las escriben— se gateaban con el rol base `get_my_role() = 'owner'`.
Coincidían por accidente (sólo `owner` tenía la clave), no por diseño: en
cuanto un rol aditivo tuviera la clave sin ser `owner`, `canConfigStates` (ya
basado en la clave) dejaría escribir por la UI y RLS lo rechazaría igual.

`docs/logistica-redesign-v2.md`, que originalmente definía G2 en su §D y
decía que el admin entraría en **solo lectura**, ya no existe: se borró junto
con ~20 docs de diseño/planificación en el commit `9dffd867` ("Refactor code
structure...", 2026-09-08), sin mover contenido a ningún lado y sin que
quede sucesor. Esta entrada reemplaza esa decisión vieja y es, desde ahora,
el único registro de esto: el admin pasa a administrar el flujo **completo**,
igual que el dueño — crear, renombrar, reordenar y jubilar fases; agregar y
quitar transiciones; las casillas de visibilidad del portal con
`client_label`. Ya no es una pantalla de solo lectura para admin.

**Qué se cambió** (migración `20260912110000_admin_vehicle_state_config_write.sql`),
seis lugares unificados bajo la misma clave:

1. Las 4 RPC (`create_vehicle_state`, `update_vehicle_state` —su versión
   vigente de 7 parámetros, redefinida en `20260907150000`—,
   `add_vehicle_state_transition`, `remove_vehicle_state_transition`):
   `get_my_role() <> 'owner'` → `not has_permission('logistics.state_config.write')`,
   mismo patrón textual que ya usan `add_state_requirement` y las otras RPC
   de requisitos.
2. Las policies `"vehicle_states: owner CRUD"` y
   `"vehicle_state_transitions: owner CRUD"`: `ALTER POLICY` (no
   `DROP`+`CREATE`, conserva el nombre — no aparece en ninguna UI y ningún
   test lo referencia) con el mismo `USING`/`WITH CHECK` que ya usa
   `"vehicle_state_requirements: gestionar"`.

`updateStateClientVisibility` no se tocó: escribe directo a `vehicle_states`
confiando en su policy, así que heredó el gate nuevo solo. "Jubilar" un
estado (`is_active = false`) no tiene HOY ningún camino de escritura en la
app —ni para owner—, así que no se agregó: la policy reescrita ya lo cubre a
nivel RLS para cuando exista un botón (es un `UPDATE` de fila completa, sin
distinguir columnas); se verificó por SQL directo, no por UI.

Seed: `role_permissions` gana `('admin', 'logistics.state_config.write')`, y
`('owner', 'logistics.state_config.write')` se reinserta con `ON CONFLICT DO
NOTHING` — defensivo, no se asumió que la fila ya existía (la base local
puede diferir de producción). El catálogo (`public.permissions`) también se
actualizó: su `description`/`enforced_at` describían el alcance viejo ("Toca
el motor de estados entero, por eso queda solo en el rol dueño"), que
`/configuracion/roles` le sigue mostrando a quien mire qué significa la
clave — dejarlo así hubiera sido la misma clase de mentira que arreglan las
policies.

**Ese `INSERT` deshabilita `rbac_guard_permission_admin_role_permissions`
alrededor suyo.** Hallazgo al correr `supabase db reset`: el `INSERT` (una
fila nueva de verdad, a diferencia de las migraciones anteriores que sólo
tocan filas ya sembradas) hacía fallar la migración entera con "Esta
operación dejaría al sistema sin ninguna persona capaz de administrar
permisos (§9.1)" — el chequeo de `rbac.*`, no el nuevo. Aislado con
bisección manual (variando el archivo migración a migración hasta un solo
`INSERT` de una fila): el mismo `INSERT`, corrido a mano por `psql` directo
contra el contenedor, respeta bien el GUC transaccional `rbac.admin_before`
(se salta el chequeo porque todavía no hay perfiles, estamos antes de que
corran los seeds); corrido por el runner de migraciones de la CLI de
Supabase, no. Es una particularidad de esa herramienta con esta migración
puntual, no un bug de la lógica de §9.1. La propia función ya deja escrita
la salida para este caso (`rbac_guard_permission_admin_exists`, en su
`hint`): hacerlo en una migración con
`rbac_guard_permission_admin_role_permissions` deshabilitado alrededor del
`INSERT`, y documentar por qué — exactamente lo que hace esta migración. Es
seguro: el `INSERT` sólo agrega la clave, nunca quita ninguna de las 3
`rbac.*`, así que no había ningún bloqueo real que el trigger estuviera
evitando en ese momento puntual.

**Extensión de §9.1** (`docs/rbac/00-diseno-rbac.md`): antes de este cambio,
nada impedía que un owner le quitara `logistics.state_config.write` a `admin`
(recién otorgada acá) y después también a `owner` vía `/configuracion/roles`
— ni `rbac_set_role_permissions` ni el `CONSTRAINT TRIGGER`
(`rbac_guard_permission_admin_exists`) lo bloqueaban, porque ambos sólo
chequean listas fijas de las 3 claves `rbac.*`. No es una molestia
recuperable: la regla de dominancia de §4.5 (`rbac_assert_dominates_keys` /
`rbac_permissions_i_lack`, contra `my_permissions()` del que llama) exige que
quien otorga un permiso **ya lo tenga**. Si la clave quedara sin ningún rol,
nadie —ni un owner con `rbac.role.write`— podría volver a otorgarla, porque
el propio otorgante también la habría perdido: mismo mecanismo de
irrecuperabilidad que protege a `rbac.*`, de alcance menor (una pantalla, no
la administración de permisos entera) pero igual de irrecuperable sin
migración o `service_role`. Se extendieron `rbac_guard_permission_admin_exists()`
y `rbac_set_role_permissions()` con un refuerzo **absoluto** (sin transición
vía GUC, a diferencia del chequeo de "¿existe algún administrador de
`rbac.*`?", que sí tolera arrancar de un sistema ya roto): al menos un rol
tiene que conservar la clave, análogo al refuerzo de `owner` que ya existía
para las 3 claves `rbac.*`, pero sin atarlo a un rol fijo. No se tocó el
`CONSTRAINT TRIGGER` en sí (sigue apuntando a las mismas funciones), ni se
agregó trigger ni GUC nuevo.

En TypeScript sólo cambiaron comentarios: `canConfigStates` ya leía la clave,
y `denyUnlessCanConfigStates` no cambió. Se actualizaron los comentarios de
`state-config-permissions.ts` (ya no dice "que hoy sólo tiene owner" ni "el
admin ve la pantalla en solo lectura") y de `vehicle-state-actions.ts` (el de
archivo y el de `updateStateClientVisibility`, que también afirmaban "gate:
rol base owner" — no estaban en el pedido original, pero dejarlos así habría
sido un comentario mintiendo).

**Verificación**: `supabase db reset` en verde de punta a punta (antes fallaba
por lo del párrafo anterior). Tres sesiones reales: por Playwright contra
`pnpm dev`, `owner@importadora.bo` y `admin@importadora.bo` pudieron los dos
crear una fase de prueba, renombrarla (misma RPC que reordenar,
`update_vehicle_state`) y togglear su visibilidad de portal —confirmado en
pantalla y en la base—; `asesor1@importadora.bo` siguió con 404 en
`/configuracion/flujos` (gate de página, sin cambios). `add_vehicle_state_transition`/
`remove_vehicle_state_transition` se probaron con tokens reales contra
`POST .../rest/v1/rpc/...`: admin pudo las dos, asesor1 recibió el 42501
nuevo ("No tenés permiso para configurar los estados de vehículo."). El
`UPDATE is_active` (jubilar, sin botón en la UI) se probó con un `PATCH`
directo a `vehicle_states`: admin escribe, asesor1 recibe `[]` (RLS lo
descarta en silencio, como corresponde). El refuerzo de §9.1 se probó
borrando la clave de los dos roles a la vez (rechazado con el mensaje nuevo)
y de uno solo (aceptado). Todo lo de prueba quedó borrado por el último
`supabase db reset` de la tanda, sin dejar ninguna casilla real prendida ni
ninguna etiqueta real cargada. `pnpm gen:sql-snapshot` (cambian policies y
funciones) y `pnpm typecheck && pnpm run lint && pnpm test && pnpm build` en
verde (958 pruebas).

## 2026-09-12 — El refuerzo de `logistics.state_config.write` en §9.1 quedaba mudo durante la reparación de §9.4

Revisión de la entrada anterior: el bloque (3) que protege
`logistics.state_config.write` dentro de `rbac_guard_permission_admin_exists()`
quedó **físicamente después** del `return null;` anticipado del bloque (2) —
el que se salta cuando `rbac.admin_before = '0'`, el camino de reparación de
§9.4 (`docs/rbac/00-diseno-rbac.md`). El comentario del bloque (3) decía
"absoluto... a diferencia del bloque 2", pero el código no cumplía esa
promesa: con el GUC en `'0'`, la función retornaba antes de llegar al bloque
(3), así que una operación podía vaciar la clave de todos los roles sin que
nada la frenara — exactamente el estado irrecuperable que el bloque existe
para impedir (la dominancia de §4.5 hace que nadie pueda volver a otorgar una
clave que ya no tiene nadie). El bloque (1) (refuerzo sobre `owner`) sí
estaba antes del `return` desde el squash original — era el patrón correcto,
el que el de `state_config.write` debía imitar desde el principio.

**Por qué mover el bloque no interfiere con una reparación legítima de
§9.4**: se investigó explícitamente esto antes de tocar nada. §9.4 es
exclusivamente sobre el lockout de las claves `rbac.*`; su único remedio
concreto (rescate ①) reasigna el **rol** `owner` a una persona vía `insert
into user_roles (...)` y nunca escribe en `role_permissions`. El bloque de
`state_config.write` sólo lee `role_permissions` para esa clave puntual, así
que no puede chocar con un rescate que nunca toca esa tabla — el bloque (1)
ya lo demuestra, siendo absoluto desde siempre sin haber estorbado nunca a
§9.4. Rescate ② desactiva el trigger entero (el orden no importa); ③ y ④
tampoco dependen de él. Gap preexistente y sin agravar: si `role_permissions`
quedara vaciada de `state_config.write` **y** de las claves `rbac.*` a la
vez, §9.4 tampoco tendría remedio para la primera parte (el rescate no
restituye filas de `role_permissions`) — ya era así antes de este fix.

**Qué se cambió**: migración nueva
(`20260912120000_fix_state_config_guard_order.sql`, no se edita la anterior)
con `CREATE OR REPLACE` de `rbac_guard_permission_admin_exists()` completa,
reordenando físicamente los tres bloques (y renumerando sus comentarios para
que coincidan con la posición real): (1) owner sin cambios, (2) ahora
`state_config.write` —movido antes del `return` de la transición—, (3) ahora
el invariante de "algún administrador de `rbac.*` existe" —misma lógica de
siempre, sólo renumerado—. `rbac_set_role_permissions()` no se tocó: su
propio refuerzo sobre `state_config.write` ya estaba antes de cualquier
`return` de esa función, no tenía este bug.

**Sin test automatizado nuevo**: no existe ningún `*.test.ts`, test de
`sql-parity` ni ninguna otra prueba que cubra
`rbac_guard_permission_admin_exists()` o el mecanismo de §9.1 en general —
sólo `scripts/rbac-smoke.sql` (script manual de humo) verifica el estado
sano actual, nunca fuerza `rbac.admin_before = '0'` ni ejercita la
reparación. No se montó andamiaje de test nuevo para este fix puntual.

**Verificación**: `supabase db reset` en verde. Prueba manual por SQL
(reemplaza al test automatizado inexistente): en una transacción,
`select set_config('rbac.admin_before', '0', true)` a mano —simula lo que
`rbac_capture_permission_admin_state()` haría de verdad si `profiles`
estuviera vacía— y después `DELETE FROM role_permissions WHERE
permission_key = 'logistics.state_config.write'` (las dos filas, owner y
admin). Con el fix, el `COMMIT` sigue fallando con el mensaje de "dejaría a
todos los roles sin logistics.state_config.write" — antes del fix este mismo
repro commiteaba sin error. Control: el refuerzo de `owner` (bloque 1) se
probó aparte quitándole `rbac.role.write` y se rechazó igual que siempre, sin
regresión. `pnpm gen:sql-snapshot` y `pnpm typecheck && pnpm run lint &&
pnpm test && pnpm build` en verde (958 pruebas).

## 2026-09-12 — Carga de la configuración de portal para las 24 fases de `vehicle_states`

Las casillas `is_client_visible`/`client_label`/`client_description` de
`vehicle_states` existen desde la entrada "Alta del portal del cliente..." de
más arriba, y `portal_snapshot` ya las filtra correctamente desde
`20260912100000_portal_snapshot_requires_client_label.sql` — pero nadie había
cargado todavía la decisión de negocio en las 24 filas: las 24 seguían en
`is_client_visible = false` con `client_label`/`client_description` en
`NULL`, así que el portal no tenía nada para mostrar.

**Qué se cambió**: migración nueva
(`20260912130000_vehicle_states_portal_config.sql`) con un `UPDATE ... FROM
(VALUES (...))` que resuelve cada fila por `vehicle_states.name` (nunca por
`uuid`, para no depender de que el `id` fijo del seed sobreviva) y deja **11
fases visibles** con su `client_label`/`client_description` (Subasta ganada,
En patio/warehouse USA, Embarcado (naviera), Arribado a puerto Chile,
Chapería finalizada / control de calidad, En tránsito terrestre a Bolivia, En
nacionalización (aduana Bolivia), RUAT en trámite, En patio, En proceso de
entrega, Entregado) y **13 explícitamente ocultas** (`false`/`NULL`/`NULL`,
no por omisión: En subasta, Pendiente de resultado, Grúa a patio USA,
Alistamiento / preparación final, Subasta perdida, En tránsito, En aduana,
Liberado de aduana, En chapería (Chile), Reservado, Pago parcial, Pago
completo, Cancelado). Un bloque `DO $$ ... $$` posterior recorre la misma
lista de 24 nombres y hace `RAISE NOTICE` por cualquiera que no matchee
ninguna fila, sin fallar la migración — no existe otra migración en el repo
con ese patrón exacto para copiar, se escribió nuevo.

**Corrección de nombre encontrada antes de escribir la migración**: de los 24
nombres de la lista de negocio, 23 coincidían carácter a carácter con
`vehicle_states.name` en la base local; el nombre `"En reparación /
preparación"` no existe más — `supabase/seed/02_catalogos.sql` renombró esa
fila (mismo `id`, `b0000000-…-008`) a `"Alistamiento / preparación final"`
para no confundirla con las fases nuevas de chapería de Chile. Se paró antes
de escribir nada y se confirmó con el dueño usar el nombre vigente en el
lugar del original, en vez de adivinar el equivalente.

**Verificación**: se confirmó contra la base local, antes de aplicar, que las
24 filas tenían `is_client_visible = false` y ningún `client_label`/
`client_description` cargado. Tras `supabase migration up` (sin ningún
`RAISE NOTICE` disparado, los 24 nombres matchearon), una consulta de las 24
filas confirma exactamente 11 en `true` con sus etiquetas y 13 en
`false`/`NULL`/`NULL`. Contra el vehículo Ford F-150 de la prueba de portal
`IPV-PRUEB` (lot `56008220`, `d0000000-…-060`, mismo vehículo de la entrada
"`web.portal_snapshot` nunca cae al nombre interno de fase", 14 hitos de
historial): su fase actual es `Alistamiento / preparación final`, que quedó
**oculta** con esta carga — hoy el portal no mostraría una fase presente para
este vehículo, solo la línea de tiempo. De sus 14 hitos de
`vehicle_state_history`, **5 caen en fases ocultas** (En subasta, Pendiente
de resultado, Grúa a patio USA, En chapería (Chile), y el hito 14 —
Alistamiento / preparación final, la fase actual) y **9 quedan visibles** —
esos 5 son los huecos que va a tener la línea de tiempo de este vehículo en
el portal. `pnpm gen:sql-snapshot` (el hash de `snapshot-freshness.test.ts`
se mueve con cualquier migración nueva, la referencie o no `test/sql-parity/
manifest.ts`) y `pnpm typecheck && pnpm run lint && pnpm test && pnpm build`
en verde (958 pruebas).

## 2026-09-12 — Corrección de dos fases mal clasificadas en la carga de portal (`20260912130000`)

Dos correcciones sobre la carga anterior, ambas detectadas por el dueño
después de ver los datos cargados, no por un fallo técnico de la migración.

**«Alistamiento / preparación final» pasó de oculta a visible.** La entrada
anterior ya había dejado constancia de que ese nombre reemplazó a «En
reparación / preparación» en el seed, pero clasificó la fase igual como
oculta — arrastrando la lectura del nombre viejo (`01_base.sql`) en vez de
lo que dice `02_catalogos.sql`: la fase no se jubiló, se renombró
justamente para no confundirla con la chapería de Chile nueva, y sigue en
uso (`sort_order` 85) como el alistamiento en Bolivia previo a la entrega —
información que el cliente sí necesita ver. Fue un error de clasificación en
la carga de datos, no un problema de `portal_snapshot` ni de la migración
anterior en sí.

**«En patio» cambia de «Listo en patio» a «Llegó a nuestro patio»,
descripción «Tu vehículo ya está en nuestro patio en Bolivia».** Con la
etiqueta original, ocultando «Alistamiento final» la contradicción no se
notaba; al hacerla visible (corrección anterior) la línea de tiempo hubiera
mostrado «Listo en patio» (orden 80) seguido de «Alistamiento final» (orden 85) — dos afirmaciones que no pueden ser ciertas a la vez. Las dos
correcciones se pidieron juntas por eso: la segunda es consecuencia directa
de la primera.

**Qué se cambió**: migración nueva
(`20260912140000_vehicle_states_portal_config_fix.sql`, no se edita
`20260912130000`) con el mismo patrón que la anterior — `UPDATE ... FROM
(VALUES (...))` resuelto por `vehicle_states.name`, nunca por `uuid`, e
idempotente — sobre las dos filas puntuales, más su `DO $$ ... $$` con
`RAISE NOTICE` propio para los dos nombres. Quedan **12 fases visibles**
(antes 11) y **12 ocultas** (antes 13).

**Verificación**: aplicada con `supabase migration up` sin ningún `RAISE
NOTICE` (los dos nombres matchearon). Contra el vehículo Ford F-150 de
`IPV-PRUEB` (`d0000000-…-060`, mismo de las dos entradas anteriores): su fase
actual, `Alistamiento / preparación final`, ahora sale del portal como
«Alistamiento final» — antes de esta corrección no aparecía ninguna fase
presente. De sus 14 hitos de `vehicle_state_history`, **4 siguen en fases
ocultas** (En subasta, Pendiente de resultado, Grúa a patio USA, En chapería
(Chile) — bajó de 5 porque el hito 14, la fase actual, pasó a visible) y
**10 quedan visibles**. `pnpm gen:sql-snapshot` y `pnpm typecheck && pnpm run
lint && pnpm test && pnpm build` en verde.

## 2026-09-12 — `document_types.is_client_visible_allowed`: qué tipo de documento puede mostrarse al cliente

**Problema**: `vehicle_documents.is_client_visible` era una casilla libre por
fila — nada limitaba de qué TIPO podía ser el documento que se prendía. Entre
los 15 `document_types` hay varios que son evidencia del costo de adquisición
del vehículo (`Factura de compra (subasta)`, `Comprobante de retiro de
subasta`): prender esa casilla por error se lo mostraría al cliente en el
portal, y nada en el esquema lo impedía.

**Qué se cambió**: migración
`20260912150000_document_types_client_visible_allowlist.sql`. Agrega
`document_types.is_client_visible_allowed boolean NOT NULL DEFAULT false` y
un trigger `BEFORE INSERT OR UPDATE ON vehicle_documents`
(`trg_vehicle_documents_client_visible_guard` /
`enforce_vehicle_document_client_visible()`) que rechaza
`is_client_visible = true` si el `document_type` no lo permite. El mecanismo
es un trigger, no un CHECK: un CHECK no puede mirar otra tabla, y la regla
cruza `vehicle_documents` con `document_types`. Solo 4 de los 15 tipos
quedan en `true` (resueltos por `name` en tiempo de ejecución, con el mismo
criterio de `RAISE NOTICE` que `20260912130000`): Título de propiedad,
Evidencia fotográfica post-reparación, RUAT y Checklist de alistamiento. Los
otros 11 quedan en `false` explícito. Backfill incluido: apaga
`is_client_visible` en cualquier fila ya cargada de un tipo no permitido
(0 filas en el entorno local; no se asumió ese resultado, se contó). En
`document-history-panel.tsx` la columna «Cliente» no ofrece el switch para un
tipo no permitido — muestra "No disponible para este tipo" en su lugar, para
no dejar un control que al tocarlo dé error de base.

**Por qué esta opción y no otra**: el rechazo tenía que vivir en la base, no
solo en la UI, para valer también contra un `PATCH` directo de PostgREST — un
chequeo de React no protege un `curl` con la service key o un rol con
`logistics.document.write`.

La verificación por nombre (en vez de por `uuid`) casi rompe `supabase db
reset`: las migraciones corren TODAS antes que los seeds
(`supabase/config.toml`), y `seed/01_base.sql` arranca con
`TRUNCATE ... CASCADE`, que se lleva puesto `document_types` completo — recién
`seed/02_catalogos.sql` lo reinserta. En un reset limpio, al momento en que
esta migración corre, 3 de los 4 nombres todavía no existen (mismo problema
de orden que ya documentó `20260907160000_uncovered_phase_document_requirements.sql`).
Con un `RAISE EXCEPTION` real si más de un nombre no matchea (tal como se
pidió, para no adivinar equivalencias ante un rename futuro desde
`/configuracion`), eso habría abortado la migración — y con ella,
`supabase db reset` — en cualquier máquina de desarrollo. Se resolvió
insertando las 4 filas por nombre dentro de la propia migración
(`ON CONFLICT (name) DO NOTHING`, no-op en cualquier entorno donde el nombre
ya exista con su propio `uuid` real) ANTES del guard, y espejando el valor
final de la columna directo en el `INSERT` de `supabase/seed/02_catalogos.sql`
(igual criterio "ESPEJO OBLIGATORIO" que ya usa esa migración) para que un
reset limpio también quede con el estado correcto. El `RAISE EXCEPTION`
sigue siendo real y queda como red contra un rename accidental futuro; hoy no
dispara porque las 4 filas ya están garantizadas antes del chequeo.

**Verificación**: `supabase db reset` completo sin abortar y sin `RAISE
NOTICE` de nombres — solo el `NOTICE` esperado del backfill (0 filas). Contra
la base local: `UPDATE`/`INSERT` directo por SQL confirma que un documento de
tipo permitido (Título de propiedad) acepta `is_client_visible = true` y uno
no permitido (Factura de compra) lo rechaza con el mensaje del
`RAISE EXCEPTION`. Repetido vía PostgREST real
(`PATCH /rest/v1/vehicle_documents` con la service key): `HTTP 200` para el
tipo permitido, `HTTP 400` / `code: P0001` para el no permitido — confirma que
la red vive en la base, no en la UI. En el navegador, sobre un vehículo con
los 15 tipos de documento cargados: la columna «Cliente» muestra switch
únicamente en las 4 filas permitidas (Título de propiedad, Evidencia
fotográfica post-reparación, RUAT, Checklist de alistamiento) y "No
disponible para este tipo" en las otras 11; tocar el switch de un tipo
permitido guarda y refresca sin error. `pnpm gen:types`, `pnpm
gen:sql-snapshot` y `pnpm typecheck && pnpm run lint && pnpm test && pnpm
build` en verde.

## 2026-09-12 — `web.portal_document_path`, para resolver el archivo de un documento del portal

**Problema**: el sitio necesita servir el archivo de un documento del portal
del cliente (`vehicle-files`, bucket privado) firmando su URL desde el
servidor de Next, sin abrir un join más amplio con la service key. No existía
en `web` una función equivalente a `web.portal_snapshot` para resolver, dado
un `lead_id` autenticado y un `id` de documento, cuál es su `storage_path`.

**Qué se cambió**: migración
`20260912170000_web_portal_document_path.sql`, agrega
`web.portal_document_path(p_lead_id uuid, p_document_id uuid)` — hermana de
`web.portal_snapshot`: `SECURITY DEFINER`, `search_path` a `public`,
otorgada solo a `service_role` (`REVOKE ALL FROM PUBLIC` + `GRANT ALL TO
service_role`, mismo patrón exacto). Devuelve `storage_path` y el NOMBRE DEL
TIPO (`document_types.name`), nunca `filename`: es texto libre que eligió
quien subió el archivo y puede nombrar proveedores — mismo criterio que ya
aplicó `20260912160000` al sacarle `referencia`/`origen`/`destino` a
`embarque` y `canal`/`almacen` a `aduana`. El sitio arma el nombre de la
descarga con el tipo, no con `filename`.

Es `RETURNS TABLE`, no `jsonb` escalar: el requisito es que falte cualquiera
de las cuatro condiciones (no borrado, `is_client_visible`,
`document_types.is_client_visible_allowed`, pertenencia del vehículo al
lead) y el resultado sea **cero filas**, indistinguibles entre sí — mismo
criterio de oráculo que ya usa `portal_login` con código/clave incorrectos.
Una función escalar siempre devuelve una fila (con `null` adentro si no hay
match), así que no alcanzaba para expresar "cero filas".

**Por qué esta opción y no otra** (duplicación de la regla de pertenencia):
la pertenencia del vehículo al lead (`current_lead_id` o una fila activa de
`vehicle_leads`) es copia textual de la CTE `mis_vehiculos` de
`web.portal_snapshot`. Se evaluó extraerla a una función compartida (ej.
`public.lead_owns_vehicle`) y se decidió NO hacerlo: son 3 líneas, y
unificarlas hubiera obligado a tocar de nuevo `portal_snapshot` — una función
ya shippeada y verificada a mano dos veces (`20260912100000`,
`20260912160000`) — solo para no repetir una condición chica, agrandando el
blast radius de esta migración sin necesidad. Queda documentado en el cuerpo
de la nueva función y en el header de la migración: **si esta regla cambia,
hay que cambiar las dos funciones juntas**.

**Verificado a mano contra la base local** (`supabase db reset`), sobre el
mismo lead de prueba `IPV-PRUEB`/Ford F-150 (`d0000000-…-060`,
`c0000000-…-001`) que las entradas anteriores de portal: los 3 documentos
`is_client_visible = true` (Título de propiedad, Evidencia fotográfica
post-reparación, RUAT) devuelven `storage_path`/`tipo` correctos; «Checklist
de alistamiento» (tipo permitido, pero a propósito en
`is_client_visible = false`) devuelve cero filas; un documento de otro
vehículo/lead devuelve cero filas; un `uuid` inventado (`gen_random_uuid()`)
también. `information_schema.routine_privileges` confirma que solo
`postgres` (dueño) y `service_role` tienen `EXECUTE` — ni `anon` ni
`authenticated` aparecen. `pnpm gen:sql-snapshot` (solo mueve el hash de
migraciones, no cambia contenido de catálogo — `web` no está cubierto por
`sql-parity`) y `pnpm typecheck && pnpm run lint && pnpm test && pnpm build`
en verde (959 pruebas).

## 2026-09-12 — `20260912180000`: reafirmar el `GRANT UPDATE` angosto de `tasks` (nada commiteado estaba mal)

El `GRANT UPDATE` ancho de tabla sobre `public.tasks` para `authenticated`
reapareció dos veces en la base local, **fuera de toda migración**. No sale
del repo: `tasks` se crea en la línea 10453 del squash
(`20260907123007_remote_schema.sql`), su `GRANT` explícito ahí (línea 17515)
es `SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN` —sin
`UPDATE`— y el `UPDATE` sólo llega por cuatro `GRANT` de columna (`title`,
`description`, `due_at`, `status`, líneas 17520-17532). El
`ALTER DEFAULT PRIVILEGES ... ON TABLES TO authenticated` de la línea 17730
tampoco explica el ancho: sólo rige tablas creadas DESPUÉS de ese `ALTER`, y
`tasks` ya existe para entonces. Ningún seed toca privilegios. La fuente del
ancho quedó sin identificar (alguien lo corrió a mano contra la base local,
vía Studio o `psql` directo) — no es una migración vieja resucitando.

Es exactamente la fuga que cerró `20260904090000_tasks_assignee_no_writable`
(2026-09-04, "Corrección: `tasks.assignee_id` no estaba Resuelto", arriba):
`assignee_id` es rama de `"tasks: leer"`, así que un `GRANT UPDATE` de tabla
vuelve a dejar auto-asignarse una tarea por `PATCH /rest/v1/tasks` directo,
saltando `reassign_task` —la única RPC que hace cumplir "reasignar no puede
conceder acceso"—, y de paso hace escribibles `created_by`, `id`,
`created_at`, `deleted_at`, que tampoco tienen motivo para serlo.

**La migración no corrige nada commiteado** (lo que hay en el repo ya era el
estado correcto): `20260912180000_tasks_column_update_grant_hardening.sql`
lo AFIRMA — `REVOKE UPDATE ON TABLE public.tasks FROM authenticated` (sólo
ese privilegio; no toca `SELECT`/`INSERT`/`DELETE`/etc. de `tasks` ni ninguna
otra tabla) seguido de los mismos cuatro `GRANT UPDATE` por columna— para que
un `supabase db reset` reponga el estado angosto sin depender de que nadie
recuerde no volver a correr el `GRANT` ancho a mano.

Mismo patrón de agujero en otras tres tablas del chat
(`chat_conversations.name`/`is_everyone`, `chat_messages.body`,
`chat_conversation_members.last_read_at`, todas ya angostas en el squash):
se suman a `MANIFEST_COLUMN_UPDATE_GRANTS` en `test/sql-parity/manifest.ts`
para que la misma red de `sql-parity` —que lee el catálogo real de Postgres,
no el texto de la migración— también las vigile. No se les escribió un test
de paridad dedicado (no hay ninguna regla de negocio nueva que probar,
`agenda/lib/standalone-task-scope.sql-parity.test.ts` ya cubre `tasks`); con
sumarlas al manifiesto y regenerar el snapshot alcanza para que un ancho
futuro en cualquiera de las cuatro se detecte.

**Verificado con `supabase db reset` + `pnpm gen:sql-snapshot`** (sólo mueve
`columnUpdateGrants` a los 4 grants: `tasks` sin cambios, las tres tablas de
chat nuevas con exactamente sus columnas angostas) **+ suite completa en
verde** (`pnpm typecheck && pnpm run lint && pnpm test && pnpm build`, 959
pruebas, incluido `snapshot-freshness.test.ts` sin regenerar a mano el JSON).

## 2026-09-12 — `web.portal_snapshot` no muestra documentos `rejected`

Un documento marcado `is_client_visible = true` con `status = 'rejected'`
igual salía en el portal con `estado: "rejected"` y sin ningún motivo — la
columna `notes` (donde vive el motivo real, ej. «Rechazado: el escaneo está
cortado, falta el pie del documento») nunca se selecciona en
`portal_snapshot`. Un rechazo es control de calidad interno: el cliente no
puede hacer nada al respecto, y lo único que un estado así le comunica es
que algo está mal, sin decirle qué — el resultado observado en la práctica
es un llamado preguntando si hay un problema con su documento.

**Qué se cambió**: migración nueva
(`20260912190000_portal_snapshot_hides_rejected_documents.sql`) con
`CREATE OR REPLACE FUNCTION` sobre `web.portal_snapshot`, partiendo del
cuerpo vigente (`20260912160000`, que ya trae el filtro `client_label is not
null` de `20260912100000` y el recorte de `embarque`/`aduana` de esa misma
migración) — no del dump. La subquery de `documentos` agrega
`and d.status <> 'rejected'` a su `where`, junto a `d.deleted_at is null and
d.is_client_visible` que ya estaban. El resto del cuerpo se copió sin
cambios. Cuando el asesor sube el reemplazo y lo aprueba, el documento
vuelve a aparecer solo — no hace falta que nadie togglee
`is_client_visible` de nuevo.

**El seed necesitó un ajuste aparte para que la prueba tuviera sentido.** El
bloque 2 de `05_logistica_ops.sql` reparte el `status` de cada documento con
`1 + ((right(v.id,4)::int + sort_order) % 5)`, y los tres documentos
visibles de la Ford F-150 (Título de propiedad, Evidencia fotográfica
post-reparación, RUAT — `sort_order` 34/44/54) resultaron ser los tres
congruentes módulo 5: la fórmula les daba siempre el mismo `status` a los
tres, y con la semilla actual, `rejected` — con este cambio, `IPV-PRUEB`
hubiera pasado a mostrar la sección de documentos completamente vacía en
vez de ejercitar el caso nuevo. Se agregó un `UPDATE` dirigido, después del
carve-out de `is_client_visible` que ya existía en el mismo archivo, que
fija Título de propiedad y Evidencia fotográfica post-reparación en
`approved` y RUAT en `pending` — sin tocar la fórmula general, que sigue
gobernando el resto del dato de prueba. El `UPDATE` también limpia
`notes`/`reviewed_by`/`reviewed_at`/`received_at` para que cada fila quede
consistente con su nuevo `status` (mismas reglas que ya aplicaba el
`INSERT` original: `pending` no tiene fecha de recepción ni revisor,
`approved`/`rejected` sí, y sólo `rejected` tiene `notes`).

**Verificado con `supabase db reset`**: el expediente de `IPV-PRUEB` trae
los 3 documentos de la F-150 (`approved`, `approved`, `pending`, ninguno
`rejected`); una consulta directa a `vehicle_documents` confirma que no
queda ningún documento `is_client_visible = true` con `status = 'rejected'`
en toda la base sembrada. `embarque`/`aduana` recortados y el filtro de
`client_label` de las dos migraciones anteriores se re-verificaron intactos
sobre el mismo expediente.

**Verificación**: `pnpm gen:sql-snapshot` (mueve el hash de
`snapshot-freshness.test.ts`) + `pnpm typecheck && pnpm run lint && pnpm
test && pnpm build` en verde (959 pruebas).

## 2026-09-12 — Quinto acceso de prueba del portal (`IPV-HDN29`): una fase actual sin marcar visible

Los cuatro accesos fijos de `08_web_publica.sql` (bloque 4) cubren los
cuatro tests de `../elimportador-web/.claude/rules/portal.md`, pero ninguno
ejercita un caso real y frecuente: un vehículo con historial visible cuya
fase **de hoy** todavía no fue marcada `is_client_visible` (las fases nuevas
nacen así hasta que alguien las carga en `/configuracion/flujos`, ver
"Carga de la configuración de portal para las 24 fases de
`vehicle_states`" más arriba). Sin ese caso sembrado, `fase: null` en el
snapshot es indistinguible entre "este lead no tiene ningún vehículo" y
"tiene vehículo con historial, pero la fase actual no se decidió mostrar" —
justo lo que una sesión anterior había estado probando a mano con un acceso
`IPV-HDN29` creado directo en la base local, que no sobrevive a un
`supabase db reset` (`lead_portal_access.lead_id` referencia `leads` con
`ON DELETE CASCADE`, y `01_base.sql` trunca `leads` en cada reset).

**Qué se cambió**: se agregó una quinta fila al bloque 4 de
`08_web_publica.sql`, mismo patrón que las otras cuatro (hash por pgcrypto,
idempotente vía `ON CONFLICT (lead_id) DO UPDATE`, `RAISE NOTICE` si el
lead no existe). Usa el lead 29 (Ximena Terceros), que ya en el dato de
prueba existente tiene un Jeep Grand Cherokee en «Reservado» — una fase con
`is_client_visible = false` — con diez hitos previos visibles en su
historial. Código `IPV-HDN29`, clave `faseoculta1`, habilitado y sin forzar
cambio de clave: no agrega un caso de login nuevo (ya cubierto por
`IPV-PRUEB`/`IPV-2V3MQ`), lo que prueba es el contenido del expediente una
vez adentro.

**Verificado con `supabase db reset`**: `web.portal_login('IPV-HDN29',
'faseoculta1')` entra y `web.portal_snapshot()` para ese lead devuelve
`fase: null` para el Jeep Grand Cherokee, con `linea_tiempo` trayendo los
diez hitos visibles previos (Vehículo confirmado → Alistamiento final) sin
interrupción.

**Verificación**: mismo `pnpm typecheck && pnpm run lint && pnpm test &&
pnpm build` en verde que la entrada anterior (un seed no mueve el snapshot
de `sql-parity`, que sólo sigue objetos de catálogo — funciones, policies,
triggers, checks, grants —, no filas).

## 2026-09-14 — Sexto acceso de prueba del portal (`IPV-BLQD2`): ya bloqueado desde el seed

El test obligatorio 2 de `../elimportador-web/.claude/rules/portal.md`
(«mismo mensaje y mismo tiempo para código inexistente, revocado, clave
incorrecta **y** acceso bloqueado») necesita un acceso ya en estado
bloqueado. Ninguno de los cinco accesos fijos lo está, y `web.portal_login()`
solo llega a la rama `42501` cuando `is_enabled = true AND locked_until >
now()` — no vuelve a mirar `failed_attempts` ahí —, así que la única forma
de producir ese estado hoy es gastar 5 intentos reales con clave incorrecta.
Hacerlo sobre uno de los cinco accesos existentes los habría dejado
bloqueados 15 minutos, rompiendo los otros tests de Playwright de
`../elimportador-web/e2e/` que corren en paralelo. `grant_lead_portal_access()`
tampoco sirve: siempre deja la fila con `failed_attempts = 0, locked_until =
NULL`, sea alta o reseteo.

**Qué se cambió**: se agregó una sexta fila al bloque 4 de
`08_web_publica.sql`, mismo patrón que las otras cinco (hash por pgcrypto,
idempotente vía `ON CONFLICT (lead_id) DO UPDATE`, `RAISE NOTICE` si el
lead no existe), extendiendo la tupla del `VALUES` con `failed_attempts` y
`locked_until` (antes el `ON CONFLICT DO UPDATE` los forzaba a `0`/`NULL`
para las cinco filas — ahora toma `EXCLUDED.failed_attempts`/
`EXCLUDED.locked_until`, así cada fila conserva su propio estado sembrado en
cada reset, sin caso especial). Usa el lead 15 (sin ningún otro rol en el
seed). Código `IPV-BLQD2`, clave `bloqueada1`, `is_enabled = true`,
`failed_attempts = 5` (por consistencia narrativa; no lo evalúa la función),
`locked_until = now() + interval '100 years'` — cien años, no los 15 minutos
de producción, porque el fixture tiene que seguir bloqueado aunque pasen
días entre un `supabase db reset` y el siguiente, no solo el rato que dura
una corrida de tests.

**Verificado con `supabase db reset`**: `select web.portal_login('IPV-BLQD2',
'cualquier-cosa')` lanza `ERROR: Acceso bloqueado temporalmente...` con
`errcode 42501`, antes de comparar la clave. Los otros cinco accesos quedan
sin cambios (`failed_attempts = 0`, `locked_until` nulo, salvo `IPV-REVK2`
que sigue revocado por `is_enabled = false`, no por bloqueo).

**Verificación**: mismo `pnpm typecheck && pnpm run lint && pnpm test &&
pnpm build` en verde que las dos entradas anteriores de este mismo bloque de
seed.

## 2026-09-14 — La entrada del 2026-09-09 sobre China describía un selector que no estaba: se termina de cablear + `unified` deja de mentir

**La entrada "China SÍ muestra selector de tipo de cambio..." (2026-09-09,
más arriba) afirmaba que `quote-config-header.tsx` ya leía
`EXCHANGE_MODES_BY_SOURCE.china` para el segmentado del cotizador real. Eso
era cierto del lado de `exchangeModeOptions(source)`, pero el componente
seguía envolviendo ese segmentado en `{!live && source !== 'china' && (...)}`
— un gate de un commit anterior (2026-07-23, previo a todo el trabajo de
modo-por-origen) que nadie sacó al cablear lo demás. Resultado real: el
asesor nunca veía el selector para China, pasara lo que pasara con la
constante. La vista previa de `/configuracion/cotizacion`
(`quote-client-preview.ts`) sí lo mostraba (`resolvePreviewControls` marca
`selectable: true` para China), así que preview y cotizador real divergían
exactamente en el punto que la entrada anterior decía haber unificado.

**Se saca el gate**, no se reconstruye nada: `exchangeModeOptions('china')`
ya devuelve solo `blue`/`unified` vía `EXCHANGE_MODES_BY_SOURCE`, así que
quitar la condición alcanza para que China muestre el mismo segmentado de
dos opciones que preview y `⚙` ya ofrecían.

**Segundo bug, en la misma superficie**: el XCell "Dólar oficial" del wizard
China (`china/components/quote/index.tsx`) se deshabilita en `unified` con
el mensaje "No aplica en modo unificado: un solo dólar (el paralelo)", pero
`use-china-quote.ts` no coaccionaba nada — `state.official_dollar` seguía
llegando tal cual a `computeChinaQuote`, y la póliza se seguía convirtiendo
al oficial que hubiera quedado tipeado (o al default), así que el mensaje
era falso: el campo "no aplicaba" en la UI pero sí aplicaba en el total.

A diferencia de USA/Oficina — donde los cuatro modos son estrictamente de
presentación y `computed_total_bob` es el mismo sea cual sea el elegido,
invariante que sí sigue intacto y que cubre
`build-quote-china.test.ts` (mismos `ChinaInputs` → mismo `computed_total_*`
entre `blue` y `unified`) — el propio comentario de
`EXCHANGE_MODES_BY_SOURCE.china` (`configuracion/lib/quote-settings.ts`) ya
declaraba que en China `unified` decide algo real: "si la cotización
reconoce dos dólares o uno". La implementación no llegaba a cumplirlo.

**El arreglo vive en el límite cliente↔motor, no en el motor**: `use-china-
quote.ts` calcula `engineOfficialDollar` (= `blue_dollar` cuando el modo es
`unified`, `official_dollar` tal cual en cualquier otro caso) y ese es el
valor que entra tanto a `computed` (lo que ve el asesor) como a
`engineInputs` en `handleSave` (lo que se persiste y lo que el servidor
vuelve a calcular en `saveChinaQuote`/`updateChinaQuote`). `computeChinaQuote`
y `chinaQuoteRow` no cambiaron una línea — siguen recibiendo `ChinaInputs`
normal, así que el test de paridad de `build-quote-china.test.ts` (que
pasa el MISMO `ChinaInputs` a `blue` y `unified` y espera el mismo
`computed_*`) sigue en verde: la coacción ocurre antes de que esa función
vea nada, en el hook del wizard, no dentro del motor.

**No afecta a las 10 cotizaciones China históricas en `'official'`**: la
coacción sólo dispara cuando `exchangeMode === 'unified'`; `'official'` no
entra en esa rama y `state.official_dollar` viaja intacto, igual que antes.
Verificado a mano contra el seed (`f1000000-…-000000000001`, `'official'`,
`kind: 'final'`): el segmentado no resalta ninguna opción (como ya preveía
la entrada del 2026-09-09) y guardar sin tocar el modo no mueve
`computed_total_bob`.

**Verificado a mano** con `pnpm dev` + Supabase local: cotización China
nueva con oficial=9/paralelo=13/compra=5000 — en Paralelo guarda
`official_dollar: 9`, `computed_total_bob: 137038.99`; la misma cotización
en Unificado guarda `official_dollar: 13` (coaccionado a paralelo) y
`computed_total_bob: 143287.43` — el total SÍ cambia entre modos en China,
a propósito, porque el modo ahí no es sólo presentación. Confirmado también
que volver a Paralelo en el mismo wizard revierte el total exacto sin
perder el oficial tipeado (no se muta `state`, sólo el valor que llega al
motor).

**Verificación**: `pnpm typecheck && pnpm run lint && pnpm build` en 0/0,
`pnpm test` (978 tests) y `pnpm verify:formulas` en verde.

## 2026-09-14 — China gana los modos "oficial" y "ambos": el total nominal se deriva, no se guarda

**Deroga la entrada del 2026-09-09** ("China SÍ muestra selector de tipo de
cambio, pero de sólo dos modos"), que fijó `blue`/`unified` porque en ese
momento no existía una línea "oficial" distinta que mostrar: `total_usd_blue
=== total_usd` siempre (`computeChinaQuote` arma primero el total en
bolivianos y recién después lo divide por el paralelo,
`china/lib/build-quote-china.ts`) — **eso sigue siendo cierto, no se tocó**.

**Lo que cambió es que ese "no hay nada que mostrar" era falso.**
`china_snapshot` guarda, para toda cotización escrita por el motor, los ocho
componentes en dólares del cálculo: `purchase_china`, `export_docs`,
`transfer`, `crane`, `transport`, `logistics_commission`, `entry_docs`,
`policy_usd`. Sumarlos da un total "oficial" real y distinto del paralelo —
`chinaNominalTotalUsd()` (`china/lib/build-quote-china.ts`). La identidad
contra el paralelo (`total_usd` del snapshot) es exacta: la brecha es
`policy_usd * (1 - tc_oficial / tc_paralelo)`, porque la póliza es el único
tramo que el motor paga al TC oficial en vez de al paralelo — todos los
demás componentes se pagan al mismo TC en las dos lecturas, así que no
aportan brecha. Fijado con un test (`build-quote-china.test.ts`).

**Es un número DERIVADO EN PRESENTACIÓN, no una columna.** No se agregó
ninguna columna a `quotes` ni se backfilleó nada; `computed_total_bob`,
`computed_total_usd` y `computed_total_usd_blue` no se tocaron —
`log_quote_revision` sigue diffeando las mismas columnas de siempre y
`get_vehicle_margin` sigue usando `computed_total_usd` (el paralelo) como
línea base de `cost_variance_usd`, sin cambios.

**La decisión de diseño** (`buildChinaAmounts` en
`cotizaciones/lib/quote-appraisal-amounts.ts`, que fijaba `usdBasis:
'parallel-equivalent'` siempre): pasa a depender del modo, pero sólo para el
valor estricto `'official'` — no para `'both'`. Ese es el mismo criterio que
ya usaba el resto de la app para un total "primario" antes de este cambio
(`resolvePrimaryPrice`/`official` en `quote-card-vm.ts`, `showOfficial = mode
=== 'official'` en `buildChinaExportData`/`client-quote-result-image.tsx`):
`'both'` siempre mostró el paralelo como número primario y expone el oficial
aparte (`totalUsdOfficial`) para quien quiera pintar los dos. Se eligió esta
opción y no "usdBasis nominal siempre que el mode active un show oficial"
porque es la que menos prosa falsa deja: mantiene un solo criterio
(`=== 'official'`) en todos los lugares que ya lo usaban, en vez de
inventar una regla nueva sólo para la barra apilada del informe de avalúo.
Con esto, la barra sigue sumando exactamente el total que muestra en los dos
casos (nominal cuando el modo resuelto de la cotización es `'official'`,
paralelo en los otros tres).

**Consumidores poblados** (todos con el mismo criterio: `computed_total_usd`
sigue siendo el paralelo en la fila de `quotes`, nunca se lee como "el
oficial" para China sin pasar por `chinaNominalTotalUsd`):
`chinaComputedForPreview` (vista previa de `/configuracion/cotizacion`),
`buildChinaAppraisalData`/`totalUsdOfficial` (ya no `null` — la señal
`hasOfficialTotal` que ya leían `resumen-tab.tsx`/`quote-quick-drawer-body.tsx`
empieza a activarse sola para China en modo oficial/ambos, sin tocar esa
lógica), `resolveOfficialTotalUsd`/`resolvePrimaryPrice` en `quote-card-vm.ts`,
`buildEditorQuote` (imagen para compartir) y `buildChinaExportData` (tarjeta
exportable — `d.totalUsdOfficial ?? d.totalUsd` dejó de caer siempre al
fallback).

**Migración de una sola sentencia** sobre `app_settings_exchange_mode_china_chk`
(`20260914130000`, `DROP CONSTRAINT` + `ADD CONSTRAINT` con los cuatro
valores) — además se actualizó `update_quote_constants` en la misma
migración para que su validación previa de `quote_exchange_mode_china` deje
de rechazar `official`/`both`: sin eso el CHECK los admitiría pero la RPC
seguiría devolviendo "Modo de cambio inválido para china" antes de llegar a
la base, y el ⚙ no podría guardar el default nuevo. `EXCHANGE_MODES_BY_SOURCE.china`
pasa a `['blue', 'unified', 'official', 'both']` — los dos que ya tenía
primero (no reordena el default ni el segmentado existente), los dos nuevos
al final.

**Efecto colateral que se arregla solo**: las 10 filas China del seed local
(`supabase/seed/06_comercial.sql`) están en `exchange_mode: 'official'` y
hasta ahora pintaban el número del paralelo bajo la etiqueta "Oficial" (el
bug que motivó este cambio). Con esto dejan de hacerlo — sin reescribir
ninguna fila — pero **no muestran el número correcto**: ese seed no lleva
`purchase_china` ni `policy_usd` en su `china_snapshot` (sólo
`export_docs`/`crane`/`logistics_commission`/`entry_docs`, ver el INSERT en
`06_comercial.sql`), así que `chinaNominalTotalUsd` da ~$4200 para las 10,
muy por debajo del total real. Es un dato de seed incompleto desde antes de
este cambio (nunca fue un snapshot real de motor), no una regresión de esta
derivación — **se decidió no arreglar el seed** en este cambio y verificar la
identidad con cotizaciones reales del motor (tests unitarios +
`computeChinaQuote`) en vez de contra ese dato; arreglarlo queda pendiente
como tarea de mantenimiento aparte si alguna vez se necesita ver el número
correcto en local con datos sembrados.

**Prosa corregida** (afirmaciones que dependían de "China sólo tiene dos
modos" o "China no tiene total oficial"): el docblock de
`EXCHANGE_MODES_BY_SOURCE`, el de
`quote-exchange-mode-by-source.sql-parity.test.ts`, el de `UsdBasis`
(`share/lib/quote-appraisal-amounts.ts`) y el de `totalUsdOfficial`
(`share/lib/quote-appraisal.ts`), el de `resolvePrimaryPrice`
(`quote-card-vm.ts`), el párrafo China de `formula-exchange-legend.tsx` y los
comentarios de `quote-config-header.tsx` y de
`cotizaciones/nuevo/page.tsx`/`cotizaciones/[id]/editar/page.tsx`.

**El recuadro ámbar "Lo que NO cambia" de `formula-exchange-legend.tsx`**
también se corrigió, mezclado con un hallazgo aparte: afirmaba que el total
en bolivianos es idéntico en los cuatro modos, cosa que la entrada anterior
(2026-09-09, "China: unified coacciona el dólar oficial...") ya había
probado falsa para China en modo `unified` — ese modo coacciona
`official_dollar` al paralelo ANTES de llegar al motor
(`use-china-quote.ts`), así que sí mueve `computed_total_bob` frente a
`official`/`blue`/`both` (que usan el oficial real). El recuadro ahora es
condicional por origen: para USA sigue afirmando la invariancia (cierta:
`UsaQuote` nunca coacciona `official_dollar` según el modo,
`usa/components/quote/index.tsx` lee `state.official_dollar` tal cual); para
China aclara que sólo `unified` es la excepción, y que el sandbox de esta
vista previa no recalcula al cambiar de botón (es una demostración de qué
línea se muestra, no una simulación de la coacción real del wizard).

**Verificación**: `pnpm typecheck && pnpm run lint && pnpm build` en 0/0,
`pnpm test` (982 tests) y `pnpm verify:formulas` en verde. `pnpm gen:types`
no movió nada (el CHECK y el COMMENT no entran a los tipos generados);
`pnpm gen:sql-snapshot` sí, por el CHECK nuevo.

## 2026-09-15 — El admin deja de ver las fórmulas de cotización armadas: restricción de presentación, no de permiso

**Problema**: `/configuracion` (la tarjeta «Cotización») y
`/configuracion/cotizacion` mostraban la fórmula armada de cada origen —la
grilla de celdas de `FormulasAdmin` y el historial de versiones publicadas
(«USA v3, China v1»)— a cualquiera con `requireRole('admin', 'owner')`. Se
pidió que dejaran de verla el admin y también un dueño simulando admin (o
cualquier perspectiva que no sea dueño).

**Qué NO es esto**: no es una restricción de capacidad. El admin conserva el
⚙ del cotizador (`QuoteModeDefaultModal`, abierto desde el wizard): tocar una
celda de impuestos, costos o póliza sigue creando y publicando al instante la
versión siguiente de la fórmula de ese origen, exactamente igual que antes.
Lo único que cambia es que `/configuracion` no la muestra armada. **Por
eso no se creó ni se tocó ninguna clave de RBAC** — hacerlo habría exigido
revocarle al admin algo que el wizard necesita para seguir escribiendo, y
habría sido un candado que no protege nada (la RPC de publicar sigue abierta
por el mismo permiso de siempre). Si en el futuro alguien "arregla" esto
agregando o revocando un permiso, va a romper el wizard sin darse cuenta.

**Qué se cambió**: `canSeeQuoteFormulas()`
(`features/configuracion/queries/quote-formula-visibility.ts`) — dos
condiciones, ninguna de más, mismo criterio que ya usa `/finanzas`
(`profile.role !== 'owner' || role !== 'owner'` → afuera): rol real
`owner` **y** perspectiva activa (`getPerspective()`) también `owner`. Un
admin real la da en falso sin mirar la perspectiva; un dueño simulando
cualquier cosa que no sea dueño también.

Dos superficies la consultan:

- `ConfigHub` (`components/hub/config-hub.tsx`): la tarjeta «Cotización»
  sigue ahí para todos —el admin todavía necesita llegar a
  `/configuracion/cotizacion` para el modo de cambio—, pero su `meta` (las
  versiones publicadas por origen) sólo se calcula cuando
  `canSeeQuoteFormulas()` da verdadero; `getConfigHubMetadata()` ni siquiera
  corre la consulta a `quote_formula_versions` si no hace falta, mismo
  patrón que ya usaba para `vehicle_states`/`roles`.
- `/configuracion/cotizacion` (`page.tsx`): `requireRole('admin', 'owner')`
  **no cambia** — el admin conserva la ruta. Lo que cambia es qué renderiza:
  `FormulasAdmin` desaparece completo (y `getCotizacionConfigData()` ni
  siquiera trae el historial de versiones cuando no hace falta);
  `QuoteDisplayDefaultsCard` queda igual, porque el ⚙ del wizard
  (`quote-mode-default-modal.tsx:115`) enlaza esta URL explícitamente para
  editar el modo de cambio de los otros dos orígenes — tocar esa mitad
  habría sido daño colateral. El `PageHeader` y el texto informativo de
  abajo cambian de copy cuando no hay fórmula que mostrar: el título deja de
  prometer «Fórmula de cotización» con «celdas amarillas» que el admin no va
  a encontrar.

**Verificación manual** de los cinco casos (dueño real, dueño simulando
admin, admin real, dueño simulando asesor, admin escribiendo la URL a mano):
los tres primeros ven exactamente lo esperado y el quinto confirma que no
hace falta pasar por el hub para llegar a la versión reducida — `requireRole`
deja entrar a la ruta igual, `canSeeQuoteFormulas()` decide qué se pinta
adentro.

**Verificación**: `pnpm typecheck && pnpm run lint && pnpm build` en 0/0 y
`pnpm test` (987 tests) en verde. Sin cambios de schema — no hace falta
`gen:types` ni `gen:sql-snapshot`.

## 2026-09-15 — Cuerpo de las guías: HTML sanitizado en origen, imágenes intercaladas en el mismo bucket, y las categorías dejan de estar clavadas en tres lados

**Problema**: el dueño tiene que poder escribir una guía con H2/H3, imágenes
intercaladas, tablas, citas y listas desde un editor WYSIWYG, sin tipear
sintaxis. Hoy el cuerpo es Markdown (`web_articles.body_md`) renderizado
**dos veces, en dos repos**: `renderArticleMarkdown()`
(`features/configuracion/lib/web-articles-markdown.ts`) para la vista previa
del CRM y `renderizarMarkdown()`
(`../elimportador-web/src/shared/markdown.ts`) para la página pública. Los
dos son `micromark(markdown)` sin opciones, la misma versión pineada a mano
(`"micromark": "4.0.2"`, sin `^`, en los dos `package.json`) — CommonMark
puro: **no hay tablas**, y el HTML escrito a mano sale escapado como texto
(`allowDangerousHtml: false`). O sea: el formato pedido no entra, y la
garantía de que los dos lados pintan igual es una convención humana sobre dos
`package.json` que nadie verifica.

`web_articles` está **vacía** (`select count(*)` → 0) y el sitio todavía no
está desplegado. No hay backfill ni compatibilidad hacia atrás que respetar:
esta es la última ventana para cambiar el formato sin migrar contenido.

---

### 1. El cuerpo se guarda como HTML ya sanitizado, y el sitio no lo renderiza: lo imprime

`body_md` se reemplaza por **`body_html`**: el HTML que produce Tiptap, ya
pasado por el sanitizador del servidor, guardado tal cual. El sitio no
convierte nada — `ContenidoGuia` deja de llamar a un renderizador y hace
`dangerouslySetInnerHTML` con la columna.

**Por qué esto y no seguir con Markdown**: el requisito no es "que los dos
renderizadores coincidan", es que **no puedan divergir**. Mientras el
renderizado ocurra en la lectura hay dos ejecuciones y la coincidencia es una
promesa. Moviéndolo a la escritura hay **una sola ejecución, una sola vez, en
un solo repo**, y lo que la vista previa muestra es literalmente la cadena que
se guarda y que el sitio imprime. La divergencia de contenido deja de ser un
riesgo a vigilar y pasa a ser imposible por construcción.

Como efecto lateral, **la pestaña «Vista previa» deja de ser necesaria para
saber cómo va a quedar**: en un WYSIWYG la superficie de edición ya es la
vista previa. Se conserva igual (renderiza la misma cadena que se guarda,
sin el chrome del editor), pero su promesa cambia y hay que decirlo en el
`hint`: **promete estructura, no tipografía** (ver "lo que sigue siendo
paper", abajo).

**Opciones descartadas**

- **Markdown + GFM en los dos repos, y Tiptap serializando a Markdown.**
  Costo: una dependencia más en ip para serializar (`tiptap-markdown` o un
  serializador propio), la extensión GFM pineada en los dos repos (tres
  paquetes más por lado), y el ida y vuelta HTML↔Markdown de un WYSIWYG es
  lossy por naturaleza — una tabla con una celda vacía o una imagen dentro de
  un ítem de lista no sobrevive el round-trip. Y sobre todo: **sigue habiendo
  dos renderizadores**. Resuelve el formato y no resuelve el problema del
  enunciado.
- **Guardar el JSON de ProseMirror (formato nativo de Tiptap).** Es lossless y
  estructuralmente inerte (no hay HTML que sanitizar, se valida el tipo de
  nodo). Costo: el sitio necesitaría `generateHTML()` de `@tiptap/html` **con
  la lista de extensiones idéntica** a la del CRM para reconstruir el HTML —
  es decir, Tiptap + ProseMirror completos en un repo de marketing con
  presupuesto de JS, y el problema de sincronización **amplificado**: ya no
  hay que mantener dos versiones de una librería iguales, sino dos listas de
  extensiones iguales. Es la peor opción para el requisito que se pidió.
- **Guardar los dos (JSON canónico + `body_html` derivado).** Elimina la
  divergencia igual que la elegida, y agrega una columna que puede quedar
  desincronizada de la otra. Ganaría si hiciera falta reprocesar todo el
  contenido a otro formato de salida algún día; para un puñado de guías de
  marketing es costo sin beneficio.

**Las dos allowlists, y por qué el sitio igual sanitiza**

El sitio **no vuelve a renderizar, pero sí vuelve a sanitizar**. Son dos
allowlists con dos trabajos distintos, y esa distinción es la que evita
reintroducir el problema:

|                  | Dónde          | Qué decide                                                       | Cada cuánto cambia        |
| ---------------- | -------------- | ---------------------------------------------------------------- | ------------------------- |
| **De edición**   | ip, al guardar | Exactamente las etiquetas que la barra del editor puede producir | Cuando se agrega un botón |
| **De seguridad** | sitio, al leer | "nada que ejecute" — el conjunto de etiquetas inertes            | Casi nunca                |

La invariante es **allowlist de edición ⊆ allowlist de seguridad**. Como la
del sitio se define por una regla ("todo lo que no ejecuta") y no por una
lista de features, se escribe una vez —`sanitizeHtml.defaults.allowedTags`
más `h1`, `h2` e `img`— y no se toca cuando el CRM agrega una viñeta nueva.
Si algún día el CRM se saliera del superconjunto, el modo de falla es "una
etiqueta desaparece en el sitio y no en la vista previa": ruidoso y visible,
no un XSS silencioso.

Por qué no confiar solo en el sanitizado de escritura: es exactamente el
argumento de la entrada del 2026-09-11 ("`web.guias` exige autor público en
el join"), donde la restricción vivía solo del lado del CRM y se movió a la
base porque _algo que escriba por fuera de esa pantalla_ seguiría publicando.
Acá es peor: la RLS `"web_articles: admin/owner gestionar"` acota quién
escribe, pero `service_role`, un `psql` y cualquier bug futuro del CRM no
pasan por el sanitizador, y el sitio serviría esos bytes tal cual a un
visitante anónimo. Hoy esa garantía la da `allowDangerousHtml: false`; si se
cambia el formato sin reponerla, se pierde. **El sitio no tiene CSP**
(`next.config.ts` no declara `headers()`), así que no hay una segunda red
esperando abajo — y un `script-src` estricto no es la respuesta acá: con
`cacheComponents: true` el nonce obliga a render dinámico y saca la vitrina
del prerender.

`allowedSchemes: ['http','https','mailto','tel']`, `allowProtocolRelative:
false` y `disallowedTagsMode: 'discard'` se heredan de `rich-text.server.ts`.
Nada de `class` ni `style`: la tipografía la manda la dirección de arte del
sitio, no el portapapeles.

**Qué le pasa a una guía ya publicada si después se restringe el sanitizador**

Nada, y ese es justamente el riesgo. Como no se re-sanitiza en la lectura, una
fila guardada con `<table>` **sigue publicando su `<table>`** aunque mañana se
saquen las tablas del allowlist. Dos consecuencias que hay que dejar escritas
porque no se deducen del código:

1. **Restringir el allowlist de edición es un cambio con backfill en el mismo
   commit.** Se re-sanitizan todas las filas (son un puñado; la acción de
   servidor ya tiene la función, es un `select` + `update` sobre cada una). Si
   la restricción es por seguridad, el backfill no es opcional ni se puede
   dejar para después: el sitio está sirviendo esos bytes ahora.
2. **Abrir y guardar una guía vieja la normaliza en silencio.** Tiptap
   descarta al parsear cualquier nodo para el que no tenga extensión, así que
   editar la ortografía de una guía con tablas, después de haber sacado las
   tablas, borra las tablas. No es un bug: es la única forma de que el editor
   no muestre algo que no sabe editar. Pero conviene saberlo antes de que
   pase.

Al revés —**ampliar** el allowlist— es gratis y no toca ninguna fila
guardada, pero exige agregar la regla CSS de esa etiqueta en el sitio o se
publica sin estilo.

**Qué pasa cuando alguien pega desde Word o Google Docs**

Ya está resuelto por construcción, en tres capas, y ninguna es nueva:

- **El schema de ProseMirror filtra al pegar.** El `clipboardParser` mapea el
  HTML del portapapeles contra los nodos y marcas registrados y **tira todo lo
  demás**: los `<span style="mso-...">`, los `<o:p>`, las clases de Google
  Docs, los tamaños de fuente. Sobrevive lo que tenga extensión instalada
  (títulos, listas, tablas, negrita) y nada más.
- **El sanitizador del servidor es la autoridad igual.** Nunca se confía en lo
  que manda el browser — es la regla que ya encabeza `rich-text.server.ts`.
- **Las imágenes pegadas son el caso que sí necesita una decisión** y está en
  la sección 2.

El efecto práctico para el dueño: pegar desde Docs conserva la estructura y
pierde los colores y tamaños. Eso es lo que se quiere.

**Cómo se evita que los dos repos queden en versiones distintas del renderizador**

Se evita **eliminando el renderizador del sitio**. `micromark` sale de los dos
`package.json`; `src/shared/markdown.ts` y su test se borran; el único
artefacto compartido pasa a ser la cadena HTML guardada en la base. No hay dos
versiones que sincronizar porque no hay dos ejecuciones.

Lo que **sigue siendo paper**, dicho sin maquillaje:

- La relación ⊆ entre las dos allowlists. Ningún test de ip puede leer un
  archivo del otro repo. Mitigación: la allowlist de edición vive en una sola
  constante exportada con un test que la fija contra una lista literal (mismo
  criterio que `test/sql-parity`: que ampliarla sea un diff visible en
  revisión, no un cambio que se cuela), y la lista queda documentada en
  `../elimportador-web/docs/SUPERFICIE-PUBLICA.md`, que es el archivo que ese
  repo está obligado a leer antes de tocar el backend.
- **El CSS.** `.cuerpo-guia` vive en `../elimportador-web/design/tokens.css` y
  **el CRM nunca lo tuvo**: la vista previa de hoy ya usa `className="cuerpo-guia"`
  contra una clase que en este repo no existe. Es decir, la divergencia
  tipográfica ya estaba y no la introduce este cambio. Se resuelve
  reconociéndola en vez de fingiendo lo contrario: el CRM gana su propio
  bloque `.cuerpo-guia` en `globals.css`, con los tokens del panel y su modo
  oscuro, cubriendo exactamente las etiquetas del allowlist. **No es una copia
  del sitio y no debe serlo** — la dirección de arte de una vitrina de
  marketing dentro de un panel oscuro se ve mal, y prometer fidelidad de
  píxel sería prometer algo que no se puede sostener. La vista previa promete
  **estructura idéntica**; eso es lo que se verifica y lo que dice el `hint`.

Se descartó renderizar la vista previa dentro de un `<iframe>` a una ruta del
sitio (fidelidad total): exigiría que el sitio leyera guías **no publicadas**,
y `web.guias` filtra por `is_published` — habría que abrir una superficie
pública nueva para que el CRM se vea lindo. No vale ese precio.

---

### 2. Las imágenes del cuerpo van al mismo bucket `web-articles`, y las cuatro capas se aplican sobre el HTML

Mismo bucket que la portada (`20260911180000_web_articles_cover_storage.sql`):
misma tabla dueña, misma audiencia (material público del sitio), mismas
policies (`admin`/`owner` escriben, lectura pública), mismo límite de 5 MB y
mismos mime types. Un bucket nuevo sería una migración entera para separar dos
cosas que tienen exactamente el mismo dueño y el mismo ciclo de vida.

Y son **fotos**, no evidencia: se comprimen con `compressImage()`, igual que
la portada y siguiendo la regla de CLAUDE.md (comprimir fotos, nunca
documentos).

**El `src` tiene que apuntar al bucket, y nada más.** El sanitizador rechaza
cualquier `<img>` cuyo `src` no sea la URL pública de `web-articles`. Tres
razones: un `src` externo filtra la IP del visitante a un tercero, se cae
solo con el tiempo (las URL de `googleusercontent` que pega Google Docs
caducan), y sin esa restricción "leer las imágenes de una guía" deja de ser
una función total — habría `<img>` que no corresponden a ningún objeto y el
refcount no sabría qué hacer con ellos.

**Consecuencia directa de pegar desde Word/Docs**: la imagen pegada llega como
`data:` (Word, o un archivo en el portapapeles) o como URL remota (Docs). Se
tratan distinto a propósito:

- **Archivo/`data:` en el portapapeles** → entra por el camino de subida
  diferida, igual que si se hubiera usado el botón.
- **`<img src>` remoto de un documento pegado** → se descarta, con aviso
  visible en el editor ("insertá la imagen con el botón"). No se descarga ni
  desde el browser (CORS lo bloquea la mitad de las veces) ni desde el
  servidor (buscarse un SSRF para ahorrarle dos clics al dueño es un mal
  negocio).

**Las cuatro capas de CLAUDE.md, sobre imágenes que no son una columna**

La dificultad real: las referencias no viven en `cover_url`, viven en
atributos `src=` dentro de un blob. Capa por capa:

1. **Commit diferido** — sobrevive intacto, y es la capa que más se parecía a
   una baja. Al insertar, el `<img>` entra con una URL `blob:` de
   `URL.createObjectURL(file)` y el archivo queda en un `Map<blobUrl, File>`
   del estado del componente. Recién al confirmar se suben todos y se
   reescriben los `src` del HTML antes de mandarlo. Es el patrón `CoverItem`
   de `article-form-modal.tsx` (`kind: 'new'`, `preview`) generalizado a N
   imágenes. Cancelar el formulario no deja nada en el bucket → **sigue sin
   hacer falta TTL**. Con una guarda que no existe en el caso de la portada:
   si al enviar queda algún `blob:` sin resolver, **se falla fuerte antes de
   llamar a la action**. Si no, el sanitizador lo descartaría por esquema y
   la imagen desaparecería en silencio.
2. **Rollback** — igual que hoy, sobre una lista en vez de un valor: si la
   fila falla después de subir, se hace `remove()` de lo que acaba de
   aparecer. La función `fail()` de `createWebArticle`/`updateWebArticle` ya
   tiene la forma; cambia el argumento de `[coverUrl]` al conjunto completo
   (portada + imágenes del cuerpo).
3. **Refcount al reemplazar/quitar** — es la capa que **rompe lo que ya está
   commiteado**, y por eso se anota explícito:
   `cleanupOrphanWebArticleCoverObjects()` cuenta referencias con
   `.eq('cover_url', url)`. En cuanto una imagen del cuerpo comparta el bucket
   —y con nombrado por hash, la portada de una guía **puede ser exactamente el
   mismo objeto** que una imagen dentro de otra— esa cuenta da 0 para un
   objeto que sí está en uso y **borra una imagen viva**. La cuenta tiene que
   mirar las dos columnas:

   ```sql
   select count(*) from web_articles
   where cover_url like '%' || :path || '%'
      or body_html like '%' || :path || '%'
   ```

   Se compara contra el **path** (`{sha256}.{ext}`), no contra la URL
   completa: el hash es hexadecimal, así que no puede contener `%` ni `_` y no
   hay que escapar comodines de `LIKE`. Es un seq scan sin índice, y está bien
   **mientras `web_articles` sea un puñado de filas**: con un par de cientos
   sigue siendo irrelevante, y recién ahí conviene una tabla lateral
   `web_article_images` o una columna generada con GIN. Anotado el umbral acá
   para que quien lo cruce sepa que era una decisión y no un descuido.

   Se descartó la tabla lateral desde el día uno: sería un índice referencial
   de verdad, pero es un segundo camino de escritura que puede quedar
   desincronizado del HTML — y el HTML es la verdad.

4. **Cascada al borrar** — igual que hoy, leyendo **antes** del `DELETE`, pero
   leyendo `cover_url` **y** `body_html`, y pasando todo por el refcount
   después.

**Una sola pasada lee el HTML.** Extraer los `src` con una regex sería un
segundo lector que puede no coincidir con el sanitizador sobre qué es un
`<img src>` (es la misma lección que los tests de `sql-parity`: se lee el
catálogo, no el texto). Como el sanitizador ya parsea, la pasada de servidor
devuelve las tres cosas de un solo parseo:

```ts
sanitizeArticleHtml(html) // → { html, text, imagePaths }
```

`text` no es un extra decorativo — arregla dos cosas que el cambio de formato
rompe y que no se ven a simple vista:

- **`computeReadingMinutes()`** cuenta hoy palabras separadas por espacio
  sobre el cuerpo crudo. Con HTML contaría `<p>` y `class="…"` como palabras.
  Pasa a contar sobre `text`.
- **La validación "el cuerpo no puede quedar vacío"** compara contra `''`. El
  documento vacío de Tiptap es `<p></p>`, que como cadena no está vacío. Pasa
  a comparar `text.trim()`.

Del lado del cliente, la estimación en vivo sale de `editor.getText()` (misma
idea, otro camino) y **el servidor siempre recalcula**, que es la regla que ya
estaba escrita para `reading_minutes` en la entrada del 2026-09-11.

**Detalles que se deciden ahora para no tener que decidirlos apurado después**

- **`h1` no entra en el allowlist.** El `<h1>` de la página es el título de la
  guía (`CabeceraGuia`); un segundo `h1` en el cuerpo es un error de SEO. La
  extensión de títulos se configura con `levels: [2, 3]`, que es exactamente
  lo que se pidió.
- **La tabla no lleva `<div>` envoltorio.** Haría falta meter `div` con
  `class` en el allowlist para poder darle `overflow-x` en el móvil. El
  desborde se resuelve del lado del sitio con `.cuerpo-guia table` bajo una
  `@media`, sin agregar superficie al sanitizador.
- **Las imágenes van con `width`, `height`, `loading="lazy"` y
  `decoding="async"`**, inyectados por el `transformTags` del sanitizador. El
  cuerpo no pasa por `next/image` (son `<img>` dentro de un blob de HTML, como
  ya pasaba con el Markdown — no es una regresión), así que sin dimensiones el
  CLS se come el presupuesto de LCP del sitio. El CRM las conoce: acaba de
  comprimir la imagen en el browser.
- **Sin `<figure>`/`<figcaption>` por ahora.** El `alt` sí, y el formulario lo
  pide. Los epígrafes se agregan cuando alguien los pida, con su regla CSS del
  otro lado.

---

### 3. Catálogo de categorías: una tabla, y `web.guias` publica la etiqueta

Hoy las cinco categorías están clavadas en tres lugares que nadie mantiene
juntos: `WEB_ARTICLE_CATEGORIES` en
`features/configuracion/lib/web-articles-validation.ts`, el CHECK
`web_articles_category_chk`, y el mapa `ETIQUETAS` de
`../elimportador-web/src/entities/guia/categoria.ts`. Agregar una categoría
son tres ediciones en dos repos y una migración; olvidarse del mapa del sitio
publica una etiqueta capitalizada a mano ("Novedades" → "Novedades" por
casualidad, "post-venta" → "Post-venta" por suerte).

**Catálogo en tabla**, calcado del precedente de ayer
(`20260915110000_document_type_catalog_rpcs.sql`, `document_types`):

```sql
public.web_article_categories (
  id uuid primary key,
  slug text not null unique,   -- 'guia', 'proceso', …  clave estable
  label text not null,         -- 'Guía', 'Proceso', …  lo que lee el visitante
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_by, updated_by, created_at, updated_at
)
```

`web_articles.category text` (con su CHECK y su `default 'guia'`) se reemplaza
por `category_id uuid not null references web_article_categories(id)`. FK al
`id`, no al `slug`, por lo mismo que dice el comentario de
`rename_document_type`: la identidad es el `id`, y así renombrar un slug no
arrastra nada.

`web.guias` gana dos columnas y deja de obligar al sitio a saber nada:

- **`categoria`** — `c.slug`. La clave estable. El sitio hoy no filtra por
  categoría, así que el mapper **no la baja al dominio**, igual que ya hace
  con `orden`. Viaja en la vista igual, porque la vista es el contrato y el
  día que la biblioteca filtre por categoría no debería hacer falta una
  migración para eso.
- **`categoria_etiqueta`** — `c.label`. Lo único que el sitio muestra hoy
  (`cabecera-guia.tsx`, `banda-guia.tsx`). `entities/guia/categoria.ts` y su
  test se borran; `Guia.categoria` sigue siendo la etiqueta y ningún
  componente cambia.

**El join es `JOIN`, no `LEFT JOIN`, y es una diferencia con el autor.**
`category_id` es `NOT NULL` con FK al PK del catálogo: la fila existe
demostrablemente, un inner join no puede perder una guía, y así la vista no
necesita un `coalesce` que invente una etiqueta. El autor es `LEFT JOIN`
porque `author_id` es nullable y `is_public_profile` puede apagarse después —
ahí sí hay una ausencia real que la vista tiene que tolerar sin despublicar la
guía (2026-09-11). Son dos casos distintos, no una inconsistencia.

**No hacen falta GRANT nuevos para `anon`.** Las vistas de `web` corren como
`postgres` (`security_invoker = false`, lo dice el propio
`COMMENT ON SCHEMA "web"`), así que el join a una tabla de `public` funciona
sin exponer la tabla. La RLS del catálogo es el calco de la de `web_articles`
(`"…: leer autenticado"` + `"…: admin/owner gestionar"` con `get_my_role()`),
**no** el patrón de RPC `SECURITY DEFINER` de `document_types`: ese existe
porque su compuerta es una clave de permiso (`logistics.catalog.write`), y
acá la compuerta es el rol, que la RLS ya resuelve sola.

**Jubilar, no borrar** — misma decisión y mismo motivo que `document_types`:
`on delete restrict` y `is_active = false`. Jubilar una categoría **no
despublica ni oculta** las guías que ya la usan (la vista no filtra por
`is_active`); solo deja de ofrecerse para guías nuevas. El selector del
formulario muestra las activas más, si la guía que se edita tiene una
jubilada, esa — que es exactamente el patrón `effectiveAuthorOptions` que ese
mismo formulario ya usa para un autor que dejó de ser público.

La migración siembra los cinco valores actuales con sus etiquetas y
`sort_order` 0..4: visualmente no cambia nada.

**Opciones descartadas**

- **Dejar el CHECK y poner un `CASE` en la vista** para que el sitio lea la
  etiqueta. Mueve el mapa del sitio a SQL y no lo elimina: agregar una
  categoría sigue siendo migración (CHECK + `CASE`) más la constante de ip.
  Tres ediciones, dos de ellas en el mismo archivo. No resuelve nada, solo lo
  cambia de lugar.
- **Un `ENUM` de Postgres.** Las etiquetas seguirían en TypeScript (un enum no
  tiene columna `label`), no hay `sort_order` ni forma de jubilar un valor, y
  `ALTER TYPE … ADD VALUE` no se puede usar en la misma transacción que lo
  agrega. Menos capaz que el CHECK que ya existe.
- **Texto libre sin catálogo.** El mapa de etiquetas del sitio existe
  precisamente porque el texto libre no es presentable.

---

### Qué cambia concretamente en cada repo

**`ip` (este repo) — migración**

- `public.web_article_categories`: tabla, RLS, dos policies, siembra de los
  cinco valores.
- `public.web_articles`: `body_md` → `body_html`; `category` + su CHECK →
  `category_id uuid not null references web_article_categories(id)`;
  `COMMENT ON TABLE` actualizado (hoy dice "body_md es Markdown, se renderiza
  en el servidor de Next" — pasa a decir que es HTML ya sanitizado y que el
  sitio no renderiza).
- `web.guias`: `a.body_html as cuerpo_html` (el **rename del nombre de columna
  es deliberado**: el repo del sitio genera tipos solo del schema `web`, así
  que el `pnpm gen:types` de allá rompe `FilaGuia` y el mapper **no compila**
  hasta que se saque `renderizarMarkdown` — es la forma de que el cambio de
  contrato no pase inadvertido), más `categoria` (slug) y `categoria_etiqueta`
  (label) desde el nuevo join.
- Después: `pnpm gen:types` **y** `pnpm gen:sql-snapshot` (cambia el sha256 de
  las migraciones; sin eso `snapshot-freshness.test.ts` queda en rojo). Ningún
  `*.sql-parity.test.ts` toca `web_articles`, así que no hay que agregar
  objetos al manifiesto.
- El trigger `notify_web_content_revalidate` es `FOR EACH STATEMENT` sobre la
  tabla: sigue funcionando sin tocarlo.

**`ip` — código**

- `lib/rich-text.server.ts`: **no se toca su allowlist**. Es la de
  `follow_ups.detail`, alineada 1:1 con los botones de su editor, y meterle
  `img`/`h2`/`table` le abriría a las notas de seguimiento un formato que
  nadie pidió. Las guías llevan la suya, en
  `lib/web-articles-html.server.ts`, y ahí vive `sanitizeArticleHtml()`.
- `components/ui/rich-text-editor.tsx`: necesita títulos (`levels: [2,3]`),
  imagen y tabla, que hoy están apagados o ausentes. **Se decide en la
  implementación si se extiende con props opcionales o si las guías tienen su
  propio editor**; lo que no puede pasar es que el editor de seguimientos
  gane botones por efecto colateral.
- `lib/web-articles-markdown.ts` y su test: se borran. `micromark` sale del
  `package.json`.
- `lib/web-articles-validation.ts`: `WEB_ARTICLE_CATEGORIES` se borra (las
  categorías salen de una query); `bodyMd` → `bodyHtml`;
  `computeReadingMinutes` y el chequeo de vacío pasan a operar sobre el texto.
- `actions/web-articles-actions.ts`: sanitizar al guardar; `fail()` sobre la
  lista completa de imágenes; `cleanupOrphanWebArticleCoverObjects` pasa a
  contar contra `cover_url` **y** `body_html` (y se renombra: ya no es "cover").
- `lib/web-article-cover-images.ts`: su comentario ("la limpieza de huérfanos
  cuenta referencias contra UNA tabla") queda desactualizado y es justo el que
  hay que corregir — sigue siendo una tabla, pero dos columnas.
- `queries/web-article-cover.client.ts`: gana la subida de imágenes de cuerpo
  (mismo `compressImage` + `uploadImageByHash`).
- `components/guias/article-form-modal.tsx`: editor WYSIWYG en vez del
  `<textarea>`; el `hint` "CommonMark puro: una tabla en sintaxis GFM no se
  muestra como tabla" se cae; selector de categoría desde la query.
- `globals.css`: bloque `.cuerpo-guia` propio del panel.
- `docs/web-publica.md`: sección del contrato de `web.guias`.

**`../elimportador-web` — no toca `public`, y casi no toca nada**

- `src/shared/markdown.ts` y `markdown.test.ts`: se borran. `micromark` sale
  del `package.json`.
- `src/shared/html-guia.ts` (nuevo): la pasada de seguridad, una función.
- `src/secciones/guias/contenido-guia.tsx`: imprime la columna pasada por esa
  función, sin convertir nada.
- `src/entities/guia/categoria.ts` y `categoria.test.ts`: se borran.
- `src/entities/guia/mapper.ts` + `tipos.ts`: `cuerpo` ← `cuerpo_html`,
  `categoria` ← `categoria_etiqueta`, y el comentario "Markdown crudo" se
  corrige.
- `design/tokens.css`: `.cuerpo-guia` gana `img`, `table/thead/tbody/tr/th/td`
  y el `@media` del desborde.
- `pnpm gen:types` (solo `--schema web`), `docs/SUPERFICIE-PUBLICA.md`
  (incluyendo la allowlist de seguridad) y `docs/DECISIONES.md` del lado de
  allá.
- Ningún cambio en `src/infra/` ni en el presupuesto de JS: el sanitizador es
  server-only y corre en el prerender, detrás del `'use cache'` que ya tiene
  el repositorio de guías.

### Dependencias nuevas (no se instalaron)

| Repo                  | Alta                                                                                                        | Baja        |
| --------------------- | ----------------------------------------------------------------------------------------------------------- | ----------- |
| `ip`                  | `@tiptap/extension-image`, `@tiptap/extension-table` (`^3.30.2`, a la par de los `@tiptap/*` ya instalados) | `micromark` |
| `../elimportador-web` | `sanitize-html`, `@types/sanitize-html` (dev)                                                               | `micromark` |

`sanitize-html` ya está en `ip` (`^2.17.7`). `@tiptap/pm` ya trae
`prosemirror-tables`, así que la extensión de tabla no suma ProseMirror
aparte. En Tiptap v3 las cuatro piezas de tabla (Table/Row/Header/Cell) vienen
en el mismo paquete — **confirmar el nombre exacto al instalar**, no está
verificado contra el registry.

### Lo que esta entrada NO decide

La migración no está escrita, la pantalla de guías no está tocada y no se
instaló nada. Tampoco se decide acá la pantalla de administración del catálogo
de categorías (alta/jubilar/reordenar): igual que pasó con `document_types`,
la tabla puede nacer sembrada y administrarse por ahora desde la base, y la
pantalla es una pieza de trabajo aparte.

## 2026-09-15 — Pantalla de administración de `web_article_categories`: slug bloqueado en uso, jubilar avisa pero no frena

**Problema**: la entrada anterior dejó la tabla `web_article_categories`
sembrada con 5 filas y administrable solo por SQL — `docs/PLAN.md` lo
listaba como pendiente ("CRUD del catálogo `web_article_categories` en la
UI"). Esta entrada cierra esa pantalla, en
`/configuracion/sitio-web/guias/categorias`
(`components/guias/categories-screen.tsx`).

**Sin RPC ni migración nueva.** La entrada del 2026-09-15 anterior ya lo
decidió: la compuerta de esta tabla es el rol (`get_my_role()` en las
policies "web_article_categories: admin/owner gestionar" / "…: leer
autenticado"), no una clave de permiso, así que las acciones
(`actions/web-article-categories-actions.ts`) escriben directo contra la
tabla vía RLS — mismo patrón que `web-faqs-actions.ts` y
`web-articles-actions.ts`, no el de `document_type_catalog_rpcs.sql` (esa
tabla sí necesita `SECURITY DEFINER` porque su compuerta es
`has_permission('logistics.catalog.write')`, una clave, no un rol).

### 1. El slug de una categoría ya usada no se puede cambiar

**Decisión**: `updateWebArticleCategory()` bloquea el cambio de `slug` en
cuanto exista al menos una fila de `web_articles` con ese `category_id` —
publicada o no. La `label` (lo que el visitante lee) sigue editable siempre;
solo el `slug` (el identificador estable) se congela.

**Por qué "usada" y no "publicada"**: `slug` es la clave que un futuro
consumidor externo (una URL `/guias/categoria/<slug>`, un caché de CDN, un
enlace externo) va a citar. `docs/web-publica.md` ya advierte que
`categoria` viaja en `web.guias` "para cuando la biblioteca filtre por
categoría" — el día que eso pase, cambiar un slug ya citado rompe esa URL
exactamente igual que cambiar el slug de una guía rompe `/guias/<slug>`
(`article-form.tsx`, `slugLocked = article.published_at != null`). La
diferencia con el slug de una guía es el disparador: una guía se bloquea
recién al **publicarse** (antes de eso nadie pudo haberla enlazado); una
categoría se bloquea apenas la **referencia una guía**, publicada o no,
porque el slug de la categoría no es del propio dueño de esa guía — es
compartido por todas las que la usan, y una de ellas puede publicarse en
cualquier momento sin que quien edita la categoría se entere. Esperar a que
haya una guía publicada sería más permisivo, pero dejaría una ventana real:
editar el slug de "Costos" con una guía en borrador ya guardada, y que esa
guía se publique un minuto después con un slug que ya no es el que alguien
pudo haber visto en la pantalla de categorías.

Verificado contra la base local: `SLUG_FORMAT` se reusa de
`web-articles-slug.ts` pero **no** su `RESERVED_SLUGS` — esa lista existe
por la ruta `/guias/sin-guias-publicadas` que arma el build del sitio
cuando `web_articles` está vacía, y no tiene equivalente para categorías (el
sitio hoy no tiene ninguna ruta por categoría).

### 2. Jubilar avisa cuántas guías la usan, pero no las cuenta como bloqueo

**Decisión**: `setWebArticleCategoryActive()` nunca chequea referencias —
mismo criterio, con el mismo razonamiento, que
`set_document_type_active()` (`20260915110000_document_type_catalog_rpcs.sql`):
jubilar no destruye nada, `web.guias` no filtra por `is_active`
(confirmado leyendo la vista en `20260915120000`), así que una guía
publicada con una categoría jubilada se sigue mostrando exactamente igual —
la categoría jubilada solo deja de ofrecerse para guías **nuevas**
(`getWebArticleFormOptions`/`getWebArticlesData` ya filtran
`categoryOptions` por `is_active`, desde la entrada anterior).

Lo que sí es nuevo acá es el aviso: `CategoriesScreen` trae de
`getWebArticleCategoriesData()` cuántas guías usa cada categoría (total y
publicadas) y arma el texto de confirmación con esos números antes de
jubilar — "«Costos» la usan 3 guías (2 publicadas). Jubilarla no las
despublica ni les cambia la categoría — solo deja de ofrecerse para guías
nuevas." Es exactamente el patrón que ya pedía el comentario de
`document_type_catalog_rpcs.sql`: "la pantalla es la que tiene que avisar
ANTES de jubilar cuántas [referencias] lo piden […] eso es UI, no un
chequeo que la BD pueda hacer sin acceso a esos números." Jubilar una
categoría sin ninguna guía no muestra ese número — solo confirma la baja.

### 3. Nombre duplicado se rechaza por UX, no por `CHECK`

La tabla no tiene `UNIQUE(label)` (solo `UNIQUE(slug)`): dos categorías con
la misma etiqueta visible no rompen ninguna integridad referencial, pero
confunden al armar una guía (dos filas iguales en el mismo `<select>`) y en
el sitio (dos secciones con el mismo título). `findDuplicateCategoryLabel()`
(`lib/web-article-categories-validation.ts`) compara sin distinguir
mayúsculas ni espacios al borde, y las dos actions (`create`/`update`) lo
corren antes de escribir. Se resolvió en TypeScript, no con un índice
`UNIQUE` funcional en la base, porque es una regla de presentación
("¿se leen igual?"), no de identidad de datos — el mismo motivo por el que
`slug` (la identidad) sí tiene su `UNIQUE` en la base y `label` no.

### 4. Reordenar sí entra en este cierre

`docs/PLAN.md` listaba "alta, jubilar, reordenar" como el alcance
pendiente. Reordenar se implementó igual que en `web_faqs`/`web_articles`
(`useReorderableList` + botón "Guardar orden", reescribiendo `sort_order`
por índice) y no como el swap atómico de dos filas de
`swap_document_type_sort_order()`: no hay ninguna vista que necesite negar
un empate de `sort_order` en este catálogo (a diferencia de
`vehicle_states`), así que no hace falta la garantía extra que ese swap
compra, y el patrón de índice ya es el que usan las otras dos pantallas de
contenido de `/configuracion/sitio-web`.

### Verificado

El trigger `trg_web_article_categories_revalidate` (`AFTER INSERT OR
UPDATE OR DELETE … FOR EACH STATEMENT EXECUTE FUNCTION
notify_web_content_revalidate()`) ya existe sobre `web_article_categories`
desde la migración anterior — confirmado contra el catálogo de la base
local (`pg_trigger`, no el texto de la migración, mismo criterio que
`sql-parity`). `updateWebArticleCategory()` hace un `UPDATE` real por cada
rename (no un no-op si no cambió nada), que es justo lo que dispara ese
trigger por sentencia — el camino se recorre. Lo que el trigger hace
después (`net.http_post` a `vault.web_revalidate_url`) no se pudo probar
de punta a punta sin los dos secretos de `vault` cargados, igual que
cualquier otro cambio de contenido de este repo (ver
[Aviso de revalidación al sitio público](web-publica.md#aviso-de-revalidación-al-sitio-público)).

## 2026-09-15 — Firmar una guía y aparecer como asesor: un solo permiso, no dos

**Problema**: el selector de "Autor" del formulario de guías lee perfiles
con `is_public_profile = true`, y esa misma columna es la que decide quién
sale en `web.asesores` (junto con `role = 'advisor'`, `handle`, `is_active`
y `not is_blocked`). Antes de exponer un toggle para prenderla desde
`PersonDrawer`, había que decidir si reusar la misma columna para "puede
firmar una guía" es aceptable, o si hace falta una segunda columna para
separar ambos permisos.

**Decisión: un solo flag, reusado.** No se agrega ninguna columna nueva.
`is_public_profile` pasa a tener dos efectos — firma de guía y (si además
es asesor) ficha pública — y el toggle de `PersonDrawer` explica los dos
en el momento de prenderlo, en vez de separarlos en dos permisos.

**Por qué es seguro para admin/owner**: `web.asesores`
(`20260907123007_remote_schema.sql:11224`) exige `role = 'advisor'` además
de `is_public_profile` — "Un dueño o admin NO aparece acá aunque prenda
`is_public_profile`: la web publica a quien vende" (comentario ya existente
en la vista). O sea que para un admin/owner, prender el flag **solo**
habilita la firma de guía: no hay ningún efecto colateral sobre la ficha de
asesor, porque el rol ya se lo impide. Este es el caso más común esperado
del toggle: alguien de administración escribe contenido y quiere firmarlo
sin pasar a ser un punto de contacto público.

**Por qué es aceptable para un asesor, aunque ahí sí hay acoplamiento
real**: para un asesor, prender `is_public_profile` sí puede sumarlo a
`web.asesores` — pero solo si además tiene `handle` y `public_whatsapp`
cargados, que hoy siguen siendo por SQL (`docs/web-publica.md`, paso 3).
Tres razones para no separarlo en dos flags igual:

1. **Es una ampliación de exposición, no una nueva.** Un asesor que ya es
   público (tiene `handle`/`whatsapp` cargados) firma una guía con
   nombre+foto — un dato _menos_ sensible que el WhatsApp directo que ya
   expone. No hay ningún asesor para el que "puede firmar" sea _más_
   invasivo que "aparece en la web con su número".
2. **La cola de turnos (`web_advisor_queue`) ya está desacoplada de este
   flag.** Verificado contra el catálogo (`candidatos` en
   `web.solicitar_asesor`, `20260907123007_remote_schema.sql:7379-7392`):
   los candidatos a recibir un contacto por WhatsApp se filtran por
   `is_enabled`, `is_available`, `is_active`, `not is_blocked`, `role =
'advisor'` y `public_whatsapp is not null` — **nunca** por
   `is_public_profile`. O sea que un asesor puede estar recibiendo
   contactos de la cola sin ser públicamente listado, y viceversa. El
   único efecto real de `is_public_profile` es la ficha de `/a/<handle>` y,
   desde esta entrada, la firma de guías — dos superficies de exposición
   comparables, no una superficie "leve" (firma) acoplada a una "pesada"
   (recibir clientes).
3. **El costo de separarlo no se justifica sin un caso real.** Una segunda
   columna exige su propia migración, su propio filtro en
   `getWebArticleFormOptions`/`getWebArticlesData`
   (`is_public_profile OR can_author_guides`), su propio `LEFT JOIN` en
   `web.guias` (que hoy exige `is_public_profile` a secas) y su propio
   control en `PersonDrawer`. Nadie pidió todavía "que alguien firme sin
   ser listado como asesor" como caso de negocio — el toggle nuevo ya dejó
   escrito el efecto exacto (ver el texto de confirmación en
   `person-drawer.tsx`), así que quien lo prende decide con la información
   completa delante, caso por caso.

**Lo que esta entrada NO decide**: si en algún momento aparece un caso real
de un asesor a quien se quiera dejar firmar contenido sin exponerlo como
punto de contacto (o viceversa), la salida es una columna nueva
(`can_author_guides boolean default false`) con su propio `OR` en las dos
queries de autor — no reinterpretar `is_public_profile`. Se anota acá para
que quien lo necesite no tenga que redescubrir esta decisión.

**Toggle**: `PersonDrawer` (`equipo-actions.ts#setPublicProfile()`, sin
RPC — mismo argumento de RLS que la sección de categorías más arriba:
"profiles: admin editar" / "profiles: owner editar" ya permiten que
admin/owner editen esta columna de otra fila). El copy de la confirmación
al prender el flag es explícito sobre el efecto según el rol (firma de
guía siempre; ficha de asesor solo si además es `advisor`), y el
`hint` de la pantalla aclara que `handle`/cargo/WhatsApp siguen siendo
SQL manual (ver `docs/web-publica.md`) — este toggle no los reemplaza,
solo agrega el que faltaba para `is_public_profile`.

## 2026-09-15 — Reordenar fases por arrastre: una RPC que permuta huecos, un candado de lista y una sola fila de auditoría

**Problema**: `sort_order` de `vehicle_states` se escribía sólo por
`update_vehicle_state`, que edita UNA fila, la audita y valida
`p_expected_updated_at` contra el `updated_at` de ESA fila. Arrastrar una fase
entre 24 mueve muchas a la vez: con esa RPC serían N llamadas, N transacciones,
N filas de auditoría por UN gesto, y N ventanas para que otro escriba en el
medio.

Se agrega `reorder_vehicle_states(p_ids uuid[], p_expected_updated_at
timestamptz)` (`20260915140000`) más el valor de enum `state_order_updated`
(`20260915130000`, en archivo aparte por el 55P04 de `ALTER TYPE … ADD VALUE`).
Esto es sólo el camino de escritura y su verificación: la UI de arrastre de
`/configuracion/flujos` no se tocó.

### Una RPC nueva, no N llamadas a la que ya existe

Lo que había no alcanza, y no por volumen sino por semántica: el bloqueo
optimista por fila responde «¿cambió esta fase?», y la pregunta de un arrastre
es «¿cambió la LISTA?». Las dos son distintas — un reordenamiento ajeno puede
dejar intacta la fila que yo estoy mirando y aun así invalidar por completo el
orden que arrastré.

### El arrastre NO renumera a 0,1,2… ni reparte huecos nuevos: permuta los que ya ocupa

La pregunta estaba planteada como «renumerar o conservar los huecos de 10 en 10
que genera `nextSortOrder`», y la respuesta es una tercera: los ids reciben, en
el orden pedido, **los mismos `sort_order` que ese conjunto ya ocupaba**.
Conserva los huecos, pero no por estética — por los datos reales:

- `buildFlowModel()` parte los 24 estados en **tres grupos** (cadena =
  `is_active ∧ ¬is_final`, salidas = `is_active ∧ is_final`, jubilados =
  `¬is_active`) y la pantalla arrastra **uno** de ellos. Pero los tres comparten
  **una sola secuencia** de `sort_order` y están **entrelazados**: «Subasta
  perdida» (salida) vive en 35, entre las fases 34 y 36 de la cadena; los
  jubilados están en 40, 50 y 60, en medio de la cadena; «Cancelado» está en
  999, que es un centinela de «siempre al final». Renumerar a 0..N-1 el grupo
  arrastrado empujaría fuera de lugar, en silencio, a todo lo que nadie tocó, y
  borraría el significado del 999.
- `is_logistics_phase` es además una banda **contigua** (30..85) dentro de esa
  misma secuencia: es lo que `/logistica` usa como "la cadena". Renumerar un
  subconjunto la parte.
- Una permutación no puede crear un empate que no existiera ya. Es el mismo
  argumento que hace seguro al swap de `swap_document_type_sort_order`,
  extendido de 2 filas a N.

**El índice único se verificó, no se supuso**: `sort_order` NO lo tiene (el
catálogo sólo trae `vehicle_states_pkey` y `vehicle_states_name_key`), así que
no hace falta el baile de dos pasadas con offset negativo que necesitaría una
tabla con UNIQUE sobre la columna de orden. Permutando un multiconjunto tampoco
haría falta: ningún valor nuevo entra en juego.

**Empates preexistentes**: si dos fases arrastradas ya comparten número, la
permutación les devuelve el mismo par y su orden relativo sigue sin definirse.
Es deliberado — inventar un valor intermedio para desempatarlas podría pisar el
de una fase que nadie arrastró, creando un empate nuevo. El empate lo denuncia
la franja «Revisar» (`flow-model.ts`, check `orden-duplicado`) y se arregla con
el campo numérico «Orden» del inspector, que por esto no es un resto del pasado
sino la salida de emergencia del arrastre.

### Lista incompleta: es el caso normal, no un error

Exigir los 24 ids rompería la propia pantalla, que arrastra dentro de un grupo.
El contrato es «permutá exactamente estos ids entre sus propios huecos», bien
definido para cualquier subconjunto y que no toca ninguna fila de afuera. Lo que
sí se rechaza: ids repetidos (23514 — no definen una permutación: una fase se
quedaría sin lugar y otra ocuparía dos) y un id que no es una fase (23503,
nombrándolo). Menos de dos ids es un no-op silencioso.

**«Un id de otro flujo» no se chequea, y es a propósito**: no existe ninguna
columna que particione las fases en flujos, así que ese chequeo sería inventar
una regla que el esquema no tiene. Mezclar ids de dos grupos no corrompe nada
—sigue siendo una permutación del multiconjunto— y la UI nunca lo hace.

**Fases jubiladas o finales**: entran si el llamante las manda. No se filtra por
`is_active`, porque los jubilados son un grupo visible y ordenable de la
pantalla (§E.1) y filtrarlos acá descartaría en silencio ids que el llamante
mandó, que es la peor de las dos opciones.

### Auditoría: UNA fila, con un verbo propio

Un arrastre es un acto del usuario, no 24 — pero la decisión se tomó mirando
para qué se usa la auditoría de fases, que son dos consumidores concretos:

1. `/actividad`, que hace un diff campo-por-campo con `changedKeys()`.
2. `getFlujosAudit()`, el «Historial de cambios» de `/configuracion/flujos`,
   **con `limit 40`**.

Ese `limit 40` es lo que decide: un solo arrastre de la cadena (17 fases)
consumiría 17 de las 40 filas visibles, y dos arrastres seguidos dejarían fuera
de la pantalla el historial de todo lo demás. La auditoría de fases existe para
responder «quién cambió qué en el flujo» —el vacío de `flow-history.tsx` ya
promete «renombres, **reordenes**, transiciones y requisitos»— y 17 filas que
dicen cada una «un número cambió» responden eso peor que una que trae el orden
entero de antes y de después.

- **Verbo propio `state_order_updated`, no el `state_updated` existente.** El
  precedente de ese mismo día (`20260915100000`) argumenta lo contrario para
  `document_types` —jubilar y reordenar reusan `document_type_updated`— y no se
  extiende acá por una diferencia de forma: `swap_document_type_sort_order` mueve
  dos filas nombradas y audita una por cada una, con su `target_id` y su `name`;
  un arrastre entre 24 fases no tiene fila protagonista. Reusar `state_updated`
  obligaría a elegir un `target_id` arbitrario entre las 17 que se movieron —una
  mentira— o a dejarlo NULL dentro de un verbo que en todo el resto del sistema
  significa «esta fase concreta cambió», y `subjectOf()` de `flow-history.tsx`
  lee `new_data.name` justamente para titular la fila con esa fase. El
  precedente real es `quote_constants_updated`: un acto sobre una configuración
  entera, con `target_table` pero sin `target_id`.
- **Termina en `_updated` a propósito**: `changedKeys()` exige ese sufijo para
  calcular el diff, la misma razón por la que renombrar es `state_updated` y no
  un `state_renamed`. Con él, la fila se dibuja sola como «Orden de las fases:
  <antes> → <después>» en las dos vistas.
- **Guarda nombres, no uuids**, como el resto de las RPC de esta pantalla: la
  fila se lee sin joins y sigue leyéndose igual después de que una fase se
  renombre o se borre.
- **Sin cambio real, sin fila**: soltar el ítem donde estaba no es un evento.

### Concurrencia: el «esperado» es la lista, y el `FOR UPDATE` es lo que lo hace sano

`p_expected_updated_at` es el **máximo `updated_at` de las filas que se
reordenan**, tal como el cliente las vio. Cualquier escritura sobre cualquiera
de ellas mueve ese máximo vía `trg_vehicle_states_upd`, así que un solo escalar
cubre la lista entera y reusa el conflicto (entonces 40001, hoy PT409) y la redacción del bloqueo optimista de
una fila que ya existía. Es deliberadamente conservador: un renombre ajeno
también invalida el arrastre, porque la lista que el cliente tiene en pantalla
efectivamente quedó vieja.

**El `FOR UPDATE` no es un extra.** Sin él el chequeo no sirve: dos arrastres
simultáneos leen el mismo máximo, los dos pasan la comparación y sus UPDATE se
intercalan, dejando un orden que no es ninguno de los dos pedidos. Con él, el
segundo espera el commit del primero, relee un `updated_at` más nuevo y sale por
conflicto (entonces 40001, hoy PT409) en vez de pisar. `ORDER BY id` (y no el orden de `p_ids`) es para que dos
arrastres con conjuntos que se solapan tomen los candados en la misma secuencia
y se serialicen en vez de abrazarse en un deadlock (40P01).

**La redacción del conflicto** es lo que el usuario lee. Hasta 2026-10-02
`flujos-screen.tsx` además hacía `/cambió en otra pestaña/i.test(res.error)` para
levantar el botón «Recargar»; hoy lo decide el código del error (PT409, marcado como
`conflict: true` por la action — ver «Conflictos de edición concurrente»), y la frase
ya no es contrato de la pantalla.

### Gate

`has_permission('logistics.state_config.write')` — exactamente la misma clave
que `update_vehicle_state`, más el candado de afuera
`denyUnlessCanConfigStates()` en la server action. Reordenar es editar una fase,
así que no puede pedir ni más ni menos que editarla; en particular **no** es
`logistics.catalog.write`, que es la del catálogo de documentos y hoy da el
mismo resultado por caminos separados, no por diseño. Un `sql-parity` fija que
las dos funciones sigan pidiendo la misma clave.

`REVOKE ALL … FROM PUBLIC` **y** `FROM anon` explícitos antes de los GRANT: una
función nueva nace con EXECUTE para `anon` por `pg_default_acl` (ver la deuda
documentada en ESTADO.md y `20260914110000`).

### Verificación

`pnpm test` corre sin docker, así que el reordenamiento se testea como el resto
del repo: una función pura (`lib/state-reorder.ts`, que además es el cálculo
optimista que la futura UI de arrastre necesita para repintar al soltar) con sus
tests, y un `state-reorder.sql-parity.test.ts` que fija esa función contra el
cuerpo real de la RPC en el catálogo congelado — si divergen, la pantalla
mostraría un orden y la base guardaría otro, la peor falla posible acá porque
nadie la ve hasta que alguien recarga. Se comprobó que la red atrapa:
reemplazando la RPC por una que renumera 1..N, 12 de los 16 asserts se ponen
rojos.

Además se ejercitó la RPC **contra la base local**, que es la única forma de
probar la concurrencia de verdad: dos sesiones psql que dibujan la pantalla con
el mismo `expected`, arrastran ambas sobre las mismas 6 fases y una commitea
primero — la segunda se bloquea en el `FOR UPDATE`, sale por 40001 (hoy PT409) y hace
rollback; el estado final es exactamente el orden de la primera, con **una** fila
de auditoría y ninguna de la segunda. Se verificó también que las filas de otros
grupos (35, 40, 50, 60, 130, 999) no se movieron, y los rechazos 23514 / 23503 /
42501 / cuenta bloqueada / 40001 por `expected` viejo.

## 2026-09-15 — `VehicleQuickLinks` pierde "Gastos" y "La cadena" (rediseño detalle-vehiculo, commit `7e98eae5`)

Los 4 atajos que sembró la entrada del 2026-09-09 (`Rediseño de logística
(2/2)`) bajan a 2: **Ficha comercial** y **Archivos**. No es un cambio de
gusto, es presupuesto de alto: `docs/rediseno/detalle-vehiculo.md` exige que
`/logistica/vehiculo/[id]` entre sin scroll a 1440×900, y con los cuatro
cajones nuevos (Documentos · Plata · Viaja con · Bitácora) sumados a la fila
de 4 atajos, la pantalla se pasaba por exactamente el alto de esa fila.

**Por qué esos dos y no otros dos.** Los que se van quedaron redundantes con
algo que la pantalla nueva ya muestra en otro lado, no con algo que dejó de
existir:

- **Gastos** → ya es el cajón _Plata_ (`ExpensesPanel` + `MarginCard`), un
  clic arriba en vez de un scroll hacia abajo.
- **La cadena** → ya está siempre visible en `LogisticsSidebar`, y el riel de
  3 fases de la pantalla principal ya dice en qué fase está el vehículo — el
  atajo no aportaba nada que el resto de la pantalla no dijera ya.

Los que quedan (**Ficha comercial**, la vista de venta del mismo vehículo, y
**Archivos**, el explorador G9 con el historial completo) no tienen ningún
otro camino en `/logistica/vehiculo/[id]`: `BelongsToCard` (cajón _Viaja con_)
enlaza a la sub-vista de cliente/cotización, que es otra cosa, no a la ficha
entera; y el checklist del cajón _Documentos_ solo muestra lo esperado hasta
la fase actual, no el historial de subida de otras fases.

En escritorio los dos que quedan siguen siendo texto, no tarjetas: una fila de
2 tarjetas pesa lo mismo (mismo alto, columnas más anchas) que una de 4 — lo
que había que ahorrar era la fila entera, no el número de columnas. En
teléfono pasan a ser dos botones de 48 px en 2×2 (`2a`), porque un enlace de
12,5 px al pie mide ~18 px de alto, por debajo del mínimo de 44 px de esa
pantalla y, en la práctica, la única salida hacia la ficha o hacia los
archivos. Ver `src/features/logistica/README.md` (sección del riel de 3
fases) y el propio comentario de `vehicle-page/vehicle-quick-links.tsx`.

## 2026-09-16 — Los 4 interruptores de vitrina pasan de «sólo SQL» a UI en `/configuracion/sitio-web`

Revierte una parte de la entrada del 2026-09-11 ("Editor de `web_settings`
en el CRM"): `show_usa`, `show_china`, `show_office` y `show_prices_bob`
ahora se editan desde la pantalla (`SitioWebScreen`, Card «Vitrina»), que
pasa de 9 a 13 campos.

**Por qué cambió.** El motivo original —apagar uno sin querer esconde un
origen entero de la vitrina pública— sigue siendo cierto, pero dejarlos sin
ninguna forma de prenderlos convirtió ese riesgo en el problema de todos los
días: nadie podía encenderlos a propósito, y cuando el catálogo público
aparecía vacío no había forma de diagnosticarlo desde el CRM. Un interruptor
que sólo se puede tocar con `psql` no es una salvaguarda, es un estado
oculto. El riesgo original se atiende donde corresponde: cada switch lleva su
advertencia inline ("ningún vehículo de EE. UU. aparece en el sitio, aunque
esté publicado"), que es lo que evita el error, no la ausencia de UI.

**Qué NO cambia.** `site_tagline` y los 4 campos de política de cola
(`queue_enabled`, `contact_ttl_minutes`, `sticky_days`,
`max_open_requests_default`) siguen fuera, por su propia razón ya
documentada en la entrada del 2026-09-11: el tagline es una afirmación
comercial que nadie validó, y la política de cola desarma el reparto de
contactos entre asesores si se toca un valor de más. Ese motivo es distinto
del que se cae acá y no lo arrastra.

**Cambio 100% de aplicación, sin migración.** Las 4 columnas ya existen como
`boolean NOT NULL DEFAULT true`, sin `CHECK` propio, y la policy
`"web_settings: admin/owner gestionar"` ya cubre la fila entera — no hacía
falta tocar SQL, sólo dejar de ignorar las columnas. Por eso
`validateWebSettingsInput` los pasa tal cual: no hay ninguna regla de la base
que replicar en TypeScript.

**Por qué un `input type="hidden"` al lado de cada `Switch`.** `Switch`
(`src/components/ui/switch.tsx`) es controlado y a propósito no emite ningún
`input` — el dueño del estado decide cómo enviarlo. El formulario ya guarda
con `new FormData(e.currentTarget)`, así que el hidden es lo que mantiene
intacto el mecanismo de guardado. Consecuencia para quien lea la action: los
valores llegan como `"true"`/`"false"` (siempre presentes), no como el
`"on"`/ausente de un checkbox nativo — de ahí el `formData.get(k) === 'true'`
de `updateWebSettings` en vez de un chequeo de presencia.

## 2026-09-17 — Precio público: rango calculado en `src/`, materializado con sello, y qué no puede coexistir en una vista de `web`

Diseño de la fase 2 que `docs/web-publica.md` dejó anotada como «Pendiente
conocido: precio automático». **Es sólo diseño**: no hay migración, ni cambio
de vistas, ni código. El documento completo es `docs/precio-publico.md`; acá
queda lo que restringe al código de mañana.

**El precio público es un rango** —decisión del dueño— derivado del mismo
motor que el cotizador, con holgura configurable, mostrado sólo con el símbolo
de la moneda.

**El hecho que decide dónde se calcula: la definición de una vista de `web` es
pública.** `pg_get_viewdef()` no hace control de permisos y `anon` tiene
`USAGE` sobre el schema; verificado contra la base local, `set role anon` lee
el cuerpo entero de `web.vehiculos_china`. Por eso **la aritmética no puede
vivir en la vista ni en una función**: inlinear la fórmula la publica
coeficiente por coeficiente, e inlinear la holgura convierte el rango en una
sola incógnita (`desde` vuelve a ser el precio exacto). Lo mismo vale para
`pg_get_functiondef()`.

**Dónde se calcula, entonces**: el rango lo computa una server action con
`computeQuote`/`computeChinaQuote` —los motores reales, los que ya vigila
`pnpm verify:formulas`— y lo **escribe ya redondeado** en columnas de
`catalog_vehicles`/`vehicles`/`office_vehicles`, junto a un sello (versión de
fórmula + los dos tipos de cambio). La vista **no calcula: compara** el sello
con lo que rige ahora y devuelve `NULL` si no coincide. Descartadas: calcularlo
en la vista o en una función (publican la fórmula), un trigger en plpgsql (sería
una **segunda implementación de la fórmula** mantenida a mano, el peor lugar
posible para una segunda copia), y un job periódico (entre corridas el sitio
muestra un precio que ya no rige y nadie se entera).

Consecuencia querida del sello: si el recálculo no corrió, el sitio muestra
**«sin precio»**, nunca un precio viejo. Un precio equivocado es peor que
ninguno, y la falla cae siempre del lado seguro.

**Entrada por origen, salida única.** Los tres orígenes devuelven el mismo par
de columnas con el mismo redondeo —para que el visitante no distinga cuál se
calculó y cuál se escribió a mano— pero la base es de cada uno: China corre la
fórmula sobre `purchase_price_china`; USA sólo sobre `buy_now_price` y sólo
cuando existe (un lote en subasta abierta **no tiene precio**, y estimar el
martillo sería un segundo modelo de precios sin dueño); Oficina usa `price_usd`
tal cual, porque `OFFICE_FORMULA_KEYS` está vacío a propósito desde el
2026-08-27 y en producción no hay versión publicada para `office`.
`public_price_usd` sobrevive como override **de la base**, no del resultado.
`min_price_usd` no participa de nada: un piso de negociación publicado es peor
que un margen publicado.

**La restricción dura, en su forma operativa.** La fórmula es afín en el costo
base (medido: USA `precio = 1,419 × subasta + 2.089`; China
`precio = 1,125 × compra + 4.924`), así que publicar a la vez una base y su
precio derivado deja despejar el margen con dos filas. No pueden coexistir en
una vista de `web`: un precio derivado con `compra_inmediata_usd`
(`vehicles.buy_now_price`) — que por eso pasa a `NULL` fijo el día que USA
publique rango —; un precio derivado con `purchase_price_china`/`fob_usd`;
cualquier precio con `min_price_usd` o `sold_price_usd`; y `precio_usd` con
`precio_hasta_usd` si la razón entre ambos fuera fija (lo rompe el redondeo
independiente de cada extremo, y **por eso el redondeo es defensa y no
presentación**).

**Las dos redes que lo verifican** (una regla nueva viene con su red):
`web-price-leak.sql-parity.test.ts` sobre `information_schema.view_column_usage`
—el catálogo, no el texto de las migraciones: misma lección del squash del
2026-09-07— congelado en `schema-snapshot.json` para que corra sin docker y sin
skipearse; y una sección `WEB` en `pnpm verify:leaks` que, como `anon`, lee
`pg_get_viewdef()` de las cuatro vistas y falla si aparece una clave `quote_%` o
el nombre de la holgura.

**Dónde el diseño choca con la decisión del dueño, sin acomodarlo.** En USA el
costo base **ya es observable desde afuera**: publicamos `lote`, `ubicacion` y
`vin_parcial`, y con eso cualquiera abre la subasta y ve el precio. El rango y
el redondeo protegen contra el cliente que mira un auto con una calculadora —el
ataque frecuente— pero no contra quien scrapea el catálogo y corre una
regresión: la cuantización se promedia a cero. La palanca para cerrarlo es
dejar de publicar el lote, y eso es una decisión comercial, no técnica. La
recomendación del documento es no cerrarlo.

**Prerrequisito que es más urgente que esto**: `catalog_vehicles.is_public`,
`vehicles.is_public` y `vehicle_states.is_public_listing` no tienen un solo
lector ni escritor en `src/`. Sin pantalla para publicar un vehículo, el precio
público es una función sobre un conjunto vacío — las 89 filas de
`catalog_vehicles` en producción están en `is_public = false`.

## 2026-09-17 — Publicar en el sitio es una acción propia, no un campo del editor; y la revalidación se extiende a los vehículos

Prerrequisito que `docs/precio-publico.md` §11 declaraba fuera de alcance:
hasta hoy `catalog_vehicles.is_public`, `vehicles.is_public`,
`public_highlight`, `public_price_usd` y `vehicle_states.is_public_listing`
**no tenían un solo lector ni escritor en `src/`**. Con `is_public = false` en
las 89 filas de `catalog_vehicles` de producción, la pestaña China del sitio
devolvía cero, y no había forma de arreglarlo sin `psql`.

**Publicar es un tab/panel propio («Vitrina»), no un campo más del editor.**
El editor completo (`CatalogVehicleModal`, `OfficeVehicleModal`) guarda ~30
campos de una vez y difiere la subida de imágenes al Guardar. Con `is_public`
adentro, corregir un kilometraje mandaría el vehículo a internet de rebote —
o lo despublicaría, si el formulario se abrió antes de que otro lo publicara.
Tres consecuencias más que decidieron lo mismo: despublicar tiene que ser un
clic desde el detalle y no abrir treinta campos; el panel tiene que **mostrar
la consecuencia** (sin fotos, sin precio, categoría inactiva, `show_*`
apagado), que son datos que el draft del editor no tiene; y la escritura es
una action angosta con `.select()` + comprobación de fila, el mismo reparto
que ya usa `updateOfficeVehiclePrice`. `DetailTabs` monta sólo el tab activo,
así que los controles públicos nunca quedan al lado de la compra China ni del
FOB, que son costo interno.

**`published` y `visible` son dos cosas distintas, y la UI lo dice.** Cada
vista de `web` pide más que `is_public`: China cruza contra `is_active` y la
categoría activa; Oficina contra `is_active` y `status = 'available'`; USA
contra `deleted_at`, la fase (`JOIN`, no `LEFT JOIN`) con
`is_public_listing ∧ is_active`, y las tres contra su `show_*` de
`web_settings`. Eso está espejado en dos `lib/web-visibility.ts` puros
(`catalogo` y `vehiculos`, con tests) que producen un `WebVisibility` con
bloqueos y advertencias ya redactados. El badge del listado tiene **tres**
estados, no dos: «En la web» (pine), «No se ve» (rust, con el motivo en el
`title`) y «Fuera de la web» (neutro, porque el estado de reposo no lleva
color).

**La asimetría de los `DEFAULT` no se esconde, se muestra.**
`catalog_vehicles.is_public` nace en `false` y `vehicles`/`office_vehicles` en
`true`. No se tocó ningún default: el panel lo dice en el hint del switch
(«en este origen los vehículos nacen dentro/fuera de la vitrina»). En USA eso
explica el estado real de producción: 289 de 289 marcados públicos y casi
ninguno visible, porque su fase no es vitrina.

**En USA el gate de rol vive en la action, no sólo en la RLS.** La policy
`"vehicles: editar"` deja escribir también al asesor que creó el vehículo
(`created_by = auth.uid()`), lo cual está bien para el resto de la ficha y no
lo está para mandar algo a internet. `setVehiclePublishing` exige admin/owner;
la RLS es más ancha a propósito y no se toca.

**`vehicle_states.is_public_listing` va en `/configuracion/flujos`**, en el
inspector de fase, con el mismo reparto que `updateStateClientVisibility`:
directo a la tabla (no hay requisito de auditoría que obligue a pasar por
`update_vehicle_state`), mismo gate `logistics.state_config.write`, y
`.select()` + comprobar la fila porque la lectura es `USING (true)` — un
`UPDATE` rechazado por RLS vuelve **sin error y sin filas** (verificado: un
asesor recibe `UPDATE 0`). Es una columna distinta de `is_client_visible` y
la sección lo aclara: aquélla es el portal de quien ya compró, ésta es el
catálogo que ve cualquier anónimo.

**Oficina no recibe override de precio porque no tiene columna.**
`office_vehicles` no tiene `public_price_usd`/`public_price_note`: su precio
público **es** `price_usd`, el mismo que edita el editor de precio de la
ficha. Inventar la columna habría sido agregar precio, que es el prompt
siguiente. En China el panel sí lo edita, y el copy dice lo que
`docs/precio-publico.md` §3 decidió: es un **override de la BASE** del cálculo
futuro, no un precio paralelo.

**`notify_web_content_revalidate()` se extiende a `catalog_vehicles`,
`office_vehicles`, `vehicles` y `vehicle_states`** (20260917110000), con
etiqueta `["catalogo"]` y trigger **por sentencia**. Revierte lo que
20260911163000 había decidido para `vehicles` («su caché vence sola cada
hora» + «un trigger por fila saturaría el webhook»): la primera razón era
inocua mientras no hubiera nada que publicar, y la segunda hablaba de un
trigger por fila, que no es el que se agrega. Costo asumido: cualquier
escritura sobre `vehicles` dispara una llamada aunque no toque una columna
que el sitio muestre — acotar el trigger a una lista de columnas sería una
segunda copia, mantenida a mano, de qué lee `web.vehiculos_usa`. `pg_net` es
asíncrono y el endpoint es idempotente. `vehicle_states` entra porque
`is_public_listing` gatea `web.vehiculos_usa`: sin el trigger, marcar una fase
como vitrina no se vería hasta que expirara el caché.

**Trampa del `CREATE OR REPLACE` de esa función**: 20260915120000 le había
sumado la rama `web_article_categories`. Reescribirla sin esa rama habría
dejado de revalidar al renombrar una categoría de guías, sin que nada fallara
en rojo. La migración la reescribe explícitamente.

**Renombres de copy que corrigen un nombre equivocado**: la ficha de China y
la de Oficina rotulaban `is_active` como «Publicado» / «Sin publicar». Eso era
el catálogo **interno** (si el vehículo se ofrece al cotizar). Ahora dicen
«Activo en el catálogo» / «Inactivo», y «publicado» queda reservado para
`is_public`.

## 2026-09-17 — Una ruta que llama una máquina no puede vivir detrás del gate de sesión: el webhook de push nunca corrió

**Problema**: las push notifications nunca llegaron a nadie, desde que se
implementaron (`95835f61`, 2026-06-17). El diagnóstico completo, con las
mediciones, está en [`docs/diagnostico-push.md`](diagnostico-push.md); acá
queda lo que restringe el código de acá en adelante.

`notify_push_webhook()` hace `net.http_post` a `/api/push/webhook`. Esa ruta
—como toda ruta que no esté en `PUBLIC_PATHS` de
`src/lib/supabase/session.ts`— pasa por el gate de sesión de `src/proxy.ts`,
y `pg_net` llega **sin cookies**: para el gate es un anónimo, así que lo
redirige a `/auth/login`. El handler del webhook **no se ejecutó nunca, ni una
vez**. Verificado con `curl` contra producción: `307` con
`location: /auth/login?next=%2Fapi%2Fpush%2Fwebhook`.

**La regla**: **toda ruta cuyo llamante es una máquina** (webhook de la base,
cron externo, health check, callback de un tercero) **va en `PUBLIC_PATHS` y
se autentica con su propio secreto, y ese secreto es obligatorio**. El gate de
sesión protege personas con cookies; no sabe distinguir "no autenticado" de
"autenticado de otra forma". Hoy `PUBLIC_PATHS` no tiene ninguna ruta de
`/api/`: la primera que entre tiene que entrar con su guardia propia en la
misma línea, no después.

Lo segundo no es opcional. `webhook/route.ts` valida con
`if (secret && req.headers.get('x-push-secret') !== secret)`: si
`PUSH_WEBHOOK_SECRET` no está en el entorno, `secret` es `undefined` y **la
ruta acepta a cualquiera**. Mientras el gate la tapaba, eso era invisible; al
sacarla del gate pasa a ser un endpoint público que dispara pushes. Sin
secreto cargado, la ruta tiene que negarse a procesar.

**Por qué no se excluye `/api/` entero del `matcher`**: `/api/logistica/*`,
`/api/share/*` y `/api/build-id` sí dependen del gate. La exclusión es por
ruta, explícita, no por prefijo.

**Dos trampas de diagnóstico que costaron tres meses, y que van a repetirse**:

1. **Un `200` en `net._http_response` no prueba que el webhook haya corrido.**
   El gate responde `307` (no `401`), `pg_net` sigue redirects, `/auth/login`
   es una página que contesta `200` a un `POST`, y lo que queda guardado es
   `status_code = 200` con el HTML del login. Al auditar `net._http_response`
   hay que mirar el **cuerpo y el `content_type`**: un `text/html` desde un
   endpoint que solo devuelve JSON es un fallo, aunque el código sea 200.
2. **Buscar `src/middleware.ts` para descartar que haya middleware da un falso
   negativo.** Next.js 16 renombró `middleware.ts` a **`proxy.ts`**, y este
   repo ya está en el nombre nuevo (`src/proxy.ts`). El archivo no existe; el
   middleware sí.

**Lo que no se decidió acá**: por qué `push_subscriptions` tiene 0 filas. Es
una falla **independiente** y anterior —sin suscripciones no hay a quién
enviarle, aunque el webhook corriera— y quedó acotada, no cerrada, en el
diagnóstico. Lo que sí quedó medido es que **no** es `NEXT_PUBLIC_ENABLE_SW`
(está en `'true'` en el build de producción, verificado en el JavaScript
servido) ni la RLS de la tabla.

## 2026-09-17 — Backfill de `quote_formula_versions` a filas `archived`: no solo `published`/`draft`

Al agregar `quote_china_deconsolidation`/`quote_china_land_transport` a
`CHINA_FORMULA_KEYS` (constantes nuevas de la fórmula China, migración
`20260917150000`), el plan original era backfillear el `params` jsonb sólo de
la fila **publicada** y de un eventual **borrador** abierto de China — las dos
que un admin puede tener activas. La migración terminó backfillenado **las
tres condiciones** (`published`, `draft` y `archived`).

**Por qué**: `readFormulaParams` (`quote-formula.ts`) exige que `params` traiga
el set EXACTO de `CHINA_FORMULA_KEYS` — ni una clave de menos — y devuelve
`null` si falta una sola. Toda fila `archived` de China, escrita antes de esta
migración, no tiene las dos claves nuevas. Sin backfillearlas también,
`getFormulaVersionById` (usado al abrir `/cotizaciones/[id]/editar` de una
china vieja) devuelve `null` para esa versión archivada, y
`new-quote-switcher.tsx` cae al fallback `editFormula ?? formulas[source]`: la
cotización se re-liga a la fórmula **publicada de hoy**, perdiendo el vínculo
histórico a la versión con la que en realidad se calculó, solo por abrir el
formulario de edición (aunque sea para corregir un título).

**Consecuencia asumida**: el historial de una versión archivada de China
ahora muestra `900`/`600` para estas dos claves, un valor que ninguna
cotización de esa época realmente usó ni cobró — son un relleno estructural,
no un dato histórico real. Se acepta porque:

- No mueve ningún total: una cotización ya emitida lee su propio
  `china_snapshot.constants_used`, nunca `quote_formula_versions.params`.
- El camino de "editar/recotizar" que sí podría filtrar ese 900/600 hacia una
  cotización vieja está cortado aparte: `resolveNewChinaComponents`
  (`build-quote-china.ts`) fuerza estas dos claves a `0` — no al default
  global— cuando la cotización de origen no las trae en su
  `constants_used`. El backfill de `params` y el fallback de
  `resolveNewChinaComponents` resuelven problemas distintos (uno de
  parseo/vínculo histórico, el otro de totales) y hace falta tener los dos.

## 2026-09-17 — Las tarjetas de cotización pasan a plantillas versionadas por origen

Los tres `client-quote-result-image.tsx` son copias divergentes con títulos,
descripciones, plazos, colores y estructura escritos a mano, y los tres
builders arman los `groups` con literales. El diseño del reemplazo —un jsonb
`definition` por origen en `quote_card_template_versions`, un solo renderer, y
la plantilla congelada por cotización— está en
[`docs/plantillas-cotizacion.md`](plantillas-cotizacion.md). Todavía no hay
implementación: acá quedan sólo las tres decisiones que ya restringen lo que se
pueda escribir.

- **Plantilla ⟂ fórmula: dos versionados independientes.** La plantilla nunca
  nombra una clave de `quote_formula_versions.params`; nombra variables del
  resultado ya calculado. Publicar una fórmula no invalida ninguna plantilla y
  publicar una plantilla no mueve un total. De ahí sale el techo de daño que
  hace aceptable el resto: **el peor bug de una plantilla es una tarjeta fea,
  nunca un precio equivocado.**
- **La plantilla manda la estructura; el código manda qué número es el
  correcto.** Filas, columnas, textos, colores y qué variable lee cada celda
  son datos. `officeDisplayRate`, el `totalUsdOfficial ?? totalUsd` del modo
  oficial, la suma que se muestra como «Nacionalización» y
  `formatAdvisorName` son reglas de negocio y siguen en TypeScript. **No hay
  motor de expresiones**, por el mismo motivo que la fórmula tampoco lo tiene.
- **Cotizaciones sin versión de plantilla: fallback en lectura a la v1, no
  backfill.** Un backfill de `quotes` no puede correr desde una migración —
  `trg_quotes_enforce_final` aborta el UPDATE de cualquier cotización `final`
  porque `get_my_role()` es `NULL` ahí— y, si se forzara desactivando
  triggers, `trg_quote_revisions` escribiría una edición fantasma en el
  historial de todas. Además haría falta el fallback igual, por la ventana
  entre la migración y el deploy del código que escribe la columna. El
  fallback cae a la **v1**, nunca a «la publicada de hoy»: caer a la vigente
  haría que una cotización de junio cambiara de aspecto el día que alguien
  publique una v2.

Vale como precedente para cualquier otra cosa que se quiera hacer editable
desde `/configuracion`: el versionado es el de `quote_formula_versions`
(borrador único por origen, publicar promueve in-place, `expected_published_id`
optimista, nota obligatoria, append-only), y no se inventa uno nuevo.

## 2026-09-18 — Papelera de vehículos: un solo mecanismo para los tres orígenes, lectores antes que escritores

La política (qué va a la papelera, que los leads sólo se desvinculan, 30 días
y purga) vino decidida. El diseño de cómo se cumple está en
[`docs/papelera-vehiculos.md`](papelera-vehiculos.md). Todavía no hay
implementación: acá quedan sólo las decisiones que ya restringen lo que se
pueda escribir.

- **El mecanismo es el de USA, extendido.** Una RPC `SECURITY DEFINER` como
  única puerta, una política de `SELECT` que esconde la fila y un filtro
  explícito donde la RLS no llega. En `catalog_vehicles`/`office_vehicles` la
  política tiene que ser `RESTRICTIVE`: sus `"…: admin/owner gestionar"` son
  `FOR ALL` y, combinadas con `OR`, anularían una permisiva.
- **La web filtra en la vista, y la red mide comportamiento.** Las vistas de
  `web` son de `postgres` sin `security_invoker`: si la vista no filtra
  `deleted_at`, un vehículo en la papelera sigue publicado, y la revalidación
  que dispara el propio borrado lo **re-publica** con caché fresco.
  `web.solicitar_asesor` pasa a resolver el vehículo contra `web.vehiculos`,
  no contra las tablas base (hoy no filtra `deleted_at` ni en USA). La red es
  una sonda dentro de `pnpm gen:sql-snapshot` que publica un vehículo por
  origen, lo manda a la papelera y registra si alguna vista de `web` lo sigue
  mostrando; no busca texto en `pg_get_viewdef()`.
- **Raíces marcadas, hijos derivados del padre.** Sólo `vehicles`,
  `catalog_vehicles`, `office_vehicles` y `quotes` llevan `deleted_at` +
  `trash_batch_id`. Los hijos no se escriben: los esconde una `RESTRICTIVE`
  con `EXISTS` al padre. Esto arregla una fuga que ya existe hoy, porque los
  pagos, gastos y documentos de un USA borrado siguen contando en `/finanzas` y
  en logística. **Excepción deliberada:** `catalog_vehicle_images` y
  `office_vehicle_images` quedan en `USING (true)`, porque el refcount de
  storage tiene que contar las filas de la papelera o borra una foto
  compartida por dedupe.
- **Una cotización viaja si pierde su última ancla propia.** Las anclas propias
  son las columnas que satisfacen `quotes_final_requires_vehicle` para su
  origen. La regla vive una vez, en SQL.
- **La purga conoce lotes, nunca edades.** Nada se borra por
  `deleted_at < now() - 30 days`: eso barrería el legado de USA en la primera
  corrida y, si alguien la extendiera a los hijos, también los borrados suaves
  a mano. La purga borra las cotizaciones antes que los vehículos, y los
  objetos de storage van por una cola procesada por una edge function, porque
  borrar de `storage.objects` por SQL deja el archivo en el bucket.
- **Las columnas de la papelera son de mantenimiento, no de contenido.**
  `enforce_final_quote_edit`, `log_quote_revision`, el `updated_at` de
  `quotes` y `log_vehicle_changes` las ignoran según **qué** cambió, no según
  **quién** lo cambia. Un flag de transacción o una exención por
  `current_user` dejarían editar cotizaciones finales sin ser admin.
- **El gate por cotización final pasa a ser una advertencia**, y sólo
  admin/owner la puede confirmar. Los gates de hoy existían por el `23514` del
  `SET NULL`, que con la papelera ya no ocurre; USA nunca tuvo ese gate. Sigue
  bloqueando una cotización con comprobantes. El borrado por lotes excluye
  toda advertencia.
- **Sólo el dueño purga antes de tiempo.** El admin puede mandar a la papelera
  y restaurar, pero no vaciarla: los 30 días existen para cubrir el error de
  quien más borra.
- **`chat_messages.{vehicle_id, quote_id}` pasan a `SET NULL`**, con el CHECK
  de payload relajado para esos dos `kind`. Esto reemplaza, sólo para vehículo
  y cotización, el `RESTRICT` de la entrada del 2026-09-04: sin el cambio, un
  vehículo que pasó una vez por el chat no se podría purgar nunca.

Orden de despliegue: los lectores (vistas, RLS, funciones, triggers) entran
antes que cualquier escritor, y el job de purga se crea inactivo. El
detalle, en el §11 del documento.

## 2026-09-18 — Papelera, etapas 3a y 4: todo lector filtra antes de que exista un escritor

`20260918120000_papelera_lectores.sql` más el TypeScript de §1.4 de
[`docs/papelera-vehiculos.md`](papelera-vehiculos.md). Producción se ve igual:
las columnas de papelera siguen en `NULL` en China, Oficina y cotizaciones, y
la migración aborta si encuentra una marcada. Lo que se decidió al escribirlo,
además de lo que ya fijaba la entrada anterior:

- **Las RESTRICTIVE de las raíces son `FOR SELECT TO public`.** El filtro es de
  la fila, no del rol, y `FOR SELECT` alcanza para las escrituras: un UPDATE o
  DELETE con `WHERE` exige que la fila vieja pase el `SELECT` (cero filas sobre
  una de la papelera) y la fila nueva que marque `deleted_at` queda fuera de su
  propio `SELECT` (42501). Marcar sólo se puede por RPC.
- **§5 exime sólo si cambió una columna de papelera y nada más.** El texto del
  diseño eximía cualquier diff vacío, lo que también habría callado el UPDATE
  que no cambia nada (guardar sin tocar), que hoy pisa `updated_at` y deja
  `vehicle_updated`. Así sigue. `delete_vehicle` sí pierde la fila
  `vehicle_updated` duplicada, que es lo que §6.5 pedía.
- **`solicitar_asesor` decide QUIÉN se etiqueta contra `web.vehiculos`, pero la
  etiqueta sale de la tabla base con la expresión de siempre**: el texto del
  WhatsApp y de la notificación no cambia para ningún vehículo visible.
- **La sonda mide comportamiento también fuera de la web.** Además de las
  vistas y `solicitar_asesor`, lee las cuatro raíces como un admin (la prueba
  de que la `FOR ALL` no anula la RESTRICTIVE) y marca una final sin
  `auth.uid()` (la prueba de §5 que la etapa 6 necesita). Se comprobó al
  revés: con las definiciones viejas metidas en la base, las tres redes fallan
  con el mensaje que corresponde; una vista nueva entra sola a la sonda, y una
  cuyo `WHERE` el fixture no puede cumplir falla pidiendo ajustar el fixture.
- **Red 2 tiene una categoría `pendiente`, con etapa.** Cinco `DEFINER` que
  escriben o cuentan hijos sin mirar al padre (`notify_customs_tax_due`,
  `notify_shipment_eta_due`, `delete_vehicle_document`,
  `delete_vehicle_expense`, `set_payment_refund`) quedan escritas como deuda de
  la 3b: su cambio es visible hoy, con los hijos de los USA ya borrados, y va
  con las RESTRICTIVE de padre. `solicitar_asesor` es `filtra-via`: delega en
  una vista que la Red 1 prueba.
- **Hallazgo, corregido: las imágenes se podían reescribir con el padre en la
  papelera.** Sin RESTRICTIVE a propósito (§4), el borrar-y-reinsertar de
  `syncOfficeImages`/`syncCatalogImages` funcionaba sobre un vehículo escondido
  —el diseño suponía «0 filas»—, y `updateOfficeVehicle` devolvía `ok` sin
  comprobar la fila, así que el editor seguía de largo a sincronizar. Las dos
  sincronizaciones preguntan por el padre primero.
- **Pendiente para la etapa 5:** un enlace viejo `?catalog_vehicle_id=` u
  `?office_vehicle_id=` a un vehículo en la papelera todavía permite crear una
  cotización nueva anclada a él (el FK no mira la RLS). El cotizador ya lo
  rotula («Vehículo en la papelera»); bloquearlo es del lado del escritor.

## 2026-09-18 — Papelera, etapa 0: medición de producción

Medición etapa 0, producción, 2026-09-18. Seis vehículos USA con `deleted_at`
(borrados entre el 9 y el 15 de junio de 2026). Entre los seis: 0 pagos,
0 gastos, 0 reservas, 0 documentos, 0 embarques, 0 DUIs, 0 ventas,
0 comprobantes, 0 fichas de chat. Una sola cotización: `preliminary:active`,
del lote 78132985 (2025 Chevrolet Silverado K1500 Custom).

Consecuencia: la etapa 3b no esconde ninguna fila — `/finanzas`, el dashboard
y logística no cambian. El único efecto visible del legado llega en la
etapa 6, cuando esa cotización preliminar sale de los listados.

## 2026-09-18 — Papelera, etapa 3b: los hijos se esconden por su padre

`20260918130000_papelera_lectores_hijos.sql`. Producción no cambia: la
medición de la etapa 0 (entrada anterior) dio cero hijos bajo los seis USA
borrados, y la migración aborta si en la base donde corre da otra cosa — la
etapa se aprobó sobre ese cero, y si no se cumple se vuelve a medir antes de
aplicarla. Lo que se decidió al escribirla:

- **Diez RESTRICTIVE de padre, `TO public`**: la tabla de §2.2 tal cual (los
  nueve hijos de USA con lector propio y `quote_reports`), con el
  `deleted_at IS NULL` del padre explícito dentro del `EXISTS`.
- **La premisa que el diseño no escribía: el `EXISTS` corre con la RLS del
  padre.** Hoy la lectura de `vehicles` para `authenticated` es
  `deleted_at IS NULL` y la de `quotes` es `true`, así que el `EXISTS` no le
  esconde a nadie un hijo de un padre vivo. Si mañana se restringe la lectura
  de `vehicles` por usuario, los pagos y gastos de un vehículo vivo
  desaparecen para quien pierde el vehículo: un cambio de acceso disfrazado de
  papelera. La Red 3 fija esas dos lecturas. Si hay que restringirlas, primero
  se mueve el `EXISTS` a un helper `SECURITY DEFINER` que mire sólo
  `deleted_at` (hoy se descartó: una función DEFINER no se inlinea, y
  `/finanzas` agrega todos los pagos del mes).
- **Una sonda de hijos, aparte de la de la Red 1**, que no se tocó
  (`test/sql-parity/trash-children-probe.ts`). Mide cuatro cosas: el fixture
  de cada hijo leído por un admin antes y después; un diferencial que lee cada
  hijo como CADA usuario del seed con y sin las RESTRICTIVE, y exige que toda
  fila escondida tenga el padre en la papelera; los notificadores de cron
  corridos sin `auth.uid()`; y las tres RPC que escriben un hijo, sobre un
  padre vivo (anda) y uno en la papelera (rechaza con mensaje).
- **Toda FK hacia una raíz, enumerada del catálogo** (30), cada una
  clasificada en `TRASH_FOREIGN_KEYS`: una tabla nueva con FK a `vehicles` es
  rojo hasta decidir si se esconde con su padre. Al enumerarlas apareció
  `vehicle_leads`, que §2.2 no nombraba: es un vínculo (§2.4), sin lector
  propio en TS, y en SQL sólo se lo lee partiendo del vehículo. Queda sin
  política, clasificada como `vinculo`.
- **Red 2: la categoría `pendiente` quedó vacía.** Las cinco de la 3b pasan a
  `filtra`, y el test reclama cualquier `pendiente` de una etapa ya cerrada.
- **`docs/rbac/baseline.csv` regenerado**, con la deriva acumulada desde el
  2026-08-06 que `docs/PLAN.md` documentaba. Lo que suma la 3b son las 10
  políticas (`policies_public` 238 → 248) y ninguna fila de comportamiento.
  El resto está explicado en el historial de `docs/rbac/README.md`. Entre eso
  hay un `FAIL` que no es de permisos: el smoke transcribe a mano un
  `ROLE_GATE` que ya no existe en TypeScript y sigue diciendo «`canConfigStates`
  sólo owner», pero `20260912110000` le dio la clave al admin a propósito.
  Corregir la transcripción del smoke es tarea aparte.

## 2026-09-18 — Papelera, etapa 3b: el deploy abortó en producción — la etapa 0 midió 6 de 10 hijos

El primer intento de aplicar `20260918130000_papelera_lectores_hijos.sql` en
producción abortó, con la guarda propia del bloque 4: «estas políticas
esconderían filas que hoy se ven (vehicle_interests 1, vehicle_state_history
1)». La guarda funcionó — es exactamente para esto que existe —, pero el
hueco estaba en la medición que la había aprobado.

**Causa.** La entrada de la etapa 0 (arriba) midió seis hijos: pagos, gastos,
reservas, documentos, embarques, DUIs — los mismos seis que
`scripts/papelera-etapa0-medicion.sql` sabía contar. Las RESTRICTIVE de la 3b
cubren diez: a esos seis se suman `vehicle_state_history`, `vehicle_interests`,
`vehicle_follow_ups` y `quote_reports` (§2.2 los nombra a los diez desde el
principio; nadie cruzó esa lista contra lo que el script de medición
efectivamente contaba). La transacción revirtió entera: ninguna de las diez
políticas quedó creada, y las cuatro RESTRICTIVE que sí están en producción
son las raíces de la etapa 3a.

**Qué eran las dos filas.** `vehicle_state_history`: una transición de estado
del Ram 1500 Rebel (lote a confirmar), vehículo borrado el 2026-06-09.
`vehicle_interests`: pendiente de identificar — queda para completar esta
entrada con la próxima consulta a producción.

**Reclasificación de los cuatro que faltaban**, leyendo dónde se lee cada uno
en el código (no alcanza con que la RESTRICTIVE los cubra; importa si alguien
mira una pantalla que cambiaría):

- **`vehicle_state_history` — sí cambia algo, chico.** Alimenta
  `getThroughputByMonth` (`logistica/queries/logistics-metrics.ts`), el
  gráfico de "avances en la cadena" del panel de logística: cuenta
  transiciones por mes sin filtrar por vehículo vivo. Hoy una transición de un
  vehículo ya en la papelera sigue sumando al mes en que ocurrió; con la
  RESTRICTIVE, deja de contarse — es la fila del Ram 1500 Rebel de arriba.
- **`vehicle_interests` — sí cambia algo, chico.** Se lee directo por
  `lead_id` en `leads/queries/lead-detail.ts`, sin filtrar el vehículo
  embebido. El panel (`vehicle-interests-panel.tsx`) ya maneja con gracia un
  vehículo escondido por la RESTRICTIVE raíz de `vehicles` (etapa 3a): muestra
  "Vehículo eliminado" en vez de un enlace, y la fila sigue contando en el
  badge. Con la RESTRICTIVE de la 3b, la fila entera desaparece de la lista y
  del badge en vez de mostrarse como "Vehículo eliminado".
- **`vehicle_follow_ups` — sin cambio.** Fuera de la ficha del vehículo, sólo
  se lee desde `vehiculos/queries/vehicles-list.ts`, que ya filtra
  `deleted_at is null` sobre `vehicles` antes de pedir los ids de seguimiento
  — un vehículo en la papelera nunca llega a esa segunda consulta. Su otro
  lector es la propia pestaña "Seguimientos" de la ficha, que no cuenta.
- **`quote_reports` — sin cambio.** Sólo se lee acotado a `quote_id`s que ya
  pasaron por la RESTRICTIVE raíz de `quotes` (etapa 3a) — la moderación no
  tiene una vista que enumere reportes sin partir de una cotización viva. El
  badge/filtro de moderación (`reported`, en `quotes-list.ts`) lee
  `quotes.reports_count`, una columna mantenida por trigger, no una consulta
  en vivo de `quote_reports`.

**Decisión: los cuatro quedan en un grupo permisivo, separado del duro.** El
bloque 4 de la migración se partió en 4a (los seis de siempre: aborta si hay
alguno, porque son cifras de `/finanzas`, el dashboard o logística que no
pueden cambiar en silencio) y 4b (los cuatro de acá: `RAISE NOTICE` y sigue).
Los dos con cambio real (`state_history`, `interests`) igual quedan del lado
permisivo: lo que esconden es un conteo de a uno en una pantalla secundaria —
un placeholder que desaparece de la ficha de un lead, un mes que baja en 1 en
un gráfico de tendencia — no una cifra de cierre. Bloquear el deploy por eso
sería tratar un cambio cosmético como si fuera dinero.

**La medición se amplió a los diez, de una fuente única.**
`scripts/papelera-etapa0-medicion.sql` suma `intereses_total`/`activos`,
`historial_total`, `seguimientos_total`/`activos` y `reportes_total` a las
columnas que ya tenía. Para que esto no se desincronice otra vez,
`test/sql-parity/trash-measurement-script.sql-parity.test.ts` (nuevo) exige
que el script mencione cada tabla que `restrictiveTrashChildren()`
(`test/sql-parity/manifest.ts`, ya la fuente única de la Red 3) clasifica como
`restrictiva` — la misma lista de la que salen las diez `CREATE POLICY` de la
migración. Un hijo nuevo que se sume a `TRASH_FOREIGN_KEYS` sin sumarse a la
medición ahora es rojo, no un supuesto sin verificar.

## 2026-09-18 — Papelera, etapa 6: adopción del legado

`20260918150000_papelera_legado.sql`. Por cada `vehicles` con `deleted_at`
y sin `trash_batch_id` (el legado de `delete_vehicle` de antes de la
papelera), crea un lote `legacy` PROPIO — uno por vehículo, no uno
compartido, porque la pertenencia real es la columna, no el timestamp
(§3) —, adopta sus cotizaciones por la regla de la ancla (§2.1) y valida
`vehicles_trash_pair_chk` (`NOT VALID` desde la etapa 2). En la base local
no adoptó nada: los 4 USA borrados del seed ya traen su lote `legacy`
propio desde `seed/03_inventario.sql` (fixture para el CHECK, no la
adopción real), así que el caso de producción —una fila con `deleted_at` y
sin lote— no se puede reproducir con un `db reset` limpio.

- **No adopta a ciegas.** Antes de crear el lote repite, por vehículo, los
  mismos bloqueos/advertencias duros de §7 (comprobante emitido, final
  activa, venta, pagos, reserva confirmada, embarque activo, DUI activa,
  vínculos vivos con lead/oportunidad) y si encuentra algo, ABORTA con un
  mensaje que dice qué encontró. En una migración no hay quien confirme una
  advertencia, así que acá cualquiera de esas categorías frena todo, no
  sólo el comprobante. Se probó explícitamente (transacción de prueba, con
  rollback): un comprobante fabricado sobre la cotización anclada aborta
  con `No se adopta en silencio (§7)` y no deja nada escrito.
- **Probado el caso real** fabricando a mano, en una transacción separada
  con `COMMIT`, el estado de producción: se sacó el CHECK (no alcanza con
  dejarlo `NOT VALID` — eso sigue validando toda fila nueva, sólo exime la
  que ya existía cuando se agregó), se insertó un USA con `deleted_at` de
  hace 95 días y sin lote más una cotización `preliminary:active` anclada a
  él (el caso real: preliminar, lote 78132985), se re-agregó el CHECK
  `NOT VALID` (igual que quedó en producción con los 6 originales), y se
  corrió la migración tal cual queda en el repo. Resultado: 1 vehículo
  adoptado, 1 cotización sumada al mismo lote, `created_at = deleted_at`,
  `purge_after` arrancó de `now()` (no de los 95 días atrás) y quedó por
  encima de `now() + 29 días`. Los 4 del seed no se tocaron (mismos
  `trash_batch_id` de antes). Se corrió una segunda vez para confirmar
  idempotencia: 0 adoptados, 0 lotes nuevos. Después se restauró la base
  con un `db reset` limpio para no dejar el fixture pegado.
- **Efecto esperado en producción, y es el único**: la cotización
  preliminar del Silverado (lote 78132985, la única de las seis) sale de
  los listados — ya tiene `deleted_at`/`trash_batch_id`, y todo lector de
  la etapa 3a la filtra. Los seis vehículos, que ya eran invisibles desde
  antes de la papelera, pasan a listarse en `/vehiculos/papelera`.
- **No entra la purga** (etapa 7): los lotes `legacy` quedan en
  `status='trashed'`, igual que cualquier lote de la etapa 5.

## 2026-09-18 — Papelera, etapa 6: el preflight de producción encontró una oportunidad viva — las nueve guardas, revisadas contra `delete_vehicle`

Preflight contra producción antes de aplicar `20260918150000_papelera_legado.sql`
de verdad: de los seis vehículos del legado, la única condición que trababa
era una `opportunities` viva sobre el **Kia Seltos (lote 53809166)** —
`status='open'`, `last_activity_at` del 2026-06-16 (tres meses sin tocarse),
sobre un vehículo borrado el 2026-06-10. Las otras ocho guardas (comprobante,
final activa, venta, pagos, reserva confirmada, embarque activo, DUI activa,
vínculo con un lead) dieron cero en los seis, igual que la medición original.

**La pregunta que la entrada de la 3b (arriba) ya había enseñado a hacer**:
¿la guarda protege algo que `delete_vehicle` —el borrado suave de antes de la
papelera— de verdad garantizaba, o sólo algo que la etapa 0 midió en cero y el
autor de la migración asumió que seguiría en cero? Se leyó el `delete_vehicle`
del squash (`20260907123007_remote_schema.sql:2153`): sólo comprobaba permiso,
existencia, y un `vehicle_leads` activo. Nada de cotizaciones, ventas, pagos,
reservas, embarques, DUIs u oportunidades — esas ocho categorías eran, las
nueve menos una, una suposición.

**Reclasificación, con la resolución de la etapa 5 (`_trash_preview`, §7) como
referencia** en vez de "abortar todo lo que no se pueda confirmar":

- **Comprobante emitido (`quote_invoices`)** — sigue abortando. No es una
  suposición: es el único bloqueo DURO incluso en el flujo interactivo — ni
  admin/owner lo puede confirmar (§7). Un vehículo con esto no entra a la
  papelera por ningún camino.
- **Vínculo con un lead (`vehicle_leads`)** — sigue abortando. Es la única de
  las nueve que `delete_vehicle` sí garantizaba. Encontrar uno vivo en el
  legado sería una sorpresa real (dato corrupto o un bug), no un caso
  esperado — se revisa a mano, no se adopta a ciegas.
- **Final activa (venta), venta en `sales`, pagos, reserva confirmada,
  embarque activo, DUI activa** (seis categorías) — dejan de abortar. En §7
  son ADVERTENCIAS: un admin/owner las confirma en el flujo interactivo y el
  vehículo entra a la papelera igual, con la actividad adentro. Como
  `delete_vehicle` nunca las evitaba, encontrar una en el legado no es una
  sorpresa. Una migración no tiene quien confirme, y "excluir el vehículo"
  (lo que hace el borrado por lotes con una advertencia, §9) tampoco es una
  opción acá: el `VALIDATE CONSTRAINT` final exige que **todos** terminen con
  lote. Se resuelve como el confirmado implícito — se adopta igual, con un
  `RAISE NOTICE` que dice qué encontró, el mismo resultado que un admin
  aceptando la advertencia a mano.
- **Vínculo con una oportunidad (`opportunities.vehicle_id`)** — deja de
  abortar. `delete_vehicle` nunca tocaba `opportunities`; encontrar una viva
  no es sorpresa, es un VÍNCULO (§2.4), igual que `vehicle_leads` en
  `trash_vehicles`. Se resuelve con el MISMO mecanismo — se corta
  (`vehicle_id = null`, la oportunidad **no** se borra) y se anota en
  `trash_batches.links` como `{kind: 'opportunities', origin, root_id,
opportunity_id}`, el mismo shape que arma `trash_vehicles` — para que un
  lote `legacy` restaurado se comporte idéntico a uno hecho por la RPC (la
  razón de ser de la etapa 6). El caso real es el Kia Seltos de arriba.

**Un bug real, encontrado probando el caso fabricado.** La primera versión de
la conversión a advertencias usaba `v_warnings := v_warnings || 'texto'` sobre
un `text[]`. Postgres no resuelve eso como "agregar un elemento": lo trata
como concatenar dos arrays y castea el literal de texto contra el tipo array,
así que revienta con `malformed array literal` apenas la primera advertencia
de verdad aparece — exactamente el caso que se estaba arreglando. Se cambió a
`array_append(v_warnings, 'texto')`, sin ambigüedad. Sin la prueba fabricada
esto habría llegado a producción silenciosamente roto (0 advertencias en la
medición previa = nunca se ejecuta ese branch en ningún test ni en `db
reset`).

**Probado de punta a punta contra la base local**, con el archivo tal cual
queda en el repo (no una reconstrucción a mano): se sacó el CHECK
`vehicles_trash_pair_chk` (igual que la prueba original de esta etapa), se
insertó un USA con `deleted_at` sin lote y una `opportunities` `open`
apuntándolo, se re-agregó el CHECK `NOT VALID`, y se corrió la migración
completa (`\i` del archivo) dentro de una transacción con `ROLLBACK` al
final:

- El vehículo quedó adoptado (`trash_batch_id` set).
- La oportunidad quedó con `vehicle_id = null` y **`deleted_at` intacto**
  (no se borró).
- `trash_batches.links` tenía exactamente
  `[{"kind":"opportunities","origin":"usa","root_id":"<vehículo>","opportunity_id":"<oportunidad>"}]`.
- Se llamó a `trash_restore(batch_id, null)` como `authenticated` (con
  `request.jwt.claims` simulado): la oportunidad volvió a apuntar al
  vehículo — el mismo comportamiento que el F-150 de la etapa 5.

Aparte, dos pruebas de no-regresión con fixtures separados: un `vehicle_leads`
activo sigue abortando con el mismo mensaje de antes; una venta en `sales`
(antes abortaba) ahora deja una `NOTICE` y llega hasta el final sin frenar.
Los seis originales de producción no cambian de resultado — comprobante,
final activa, venta, pagos, reserva y DUI seguían en cero — pero ahora la
migración deja de asumirlo silenciosamente y lo prueba.

**Documentación actualizada**: `docs/papelera-vehiculos.md` §2.4 explica por
qué la etapa 6 trata `vehicle_leads` (aborta) distinto de `opportunities`
(corta y anota), y la tabla de §11 menciona el vínculo cortado.
`scripts/papelera-etapa0-medicion.sql` ya traía comprobantes, finales, ventas,
pagos, reservas, embarques y DUIs (siete de las nueve guardas); le faltaban
justo las dos que este preflight necesitaba —`vinculo_lead_total`/`activos` y
`oportunidades_total`/`activas`—, ahora sumadas, para que la próxima vez que
se mida un legado salgan las nueve guardas reales de una sola pasada, sin
tener que cruzarlas a mano contra el código de la migración.

## 2026-09-18 — Papelera, etapa 7: la purga, construida y apagada

`20260918160000_papelera_purga.sql` + `supabase/functions/trash-storage-gc`.
Es la primera etapa que borra filas y objetos de verdad, y al terminar **en
producción no se purga nada**: los dos jobs de `pg_cron` se crean
`active = false`. Prenderlos es del dueño, igual que las subastas de
`20260802130003`; la cabecera de la migración trae la consulta para medir qué
se llevaría la primera corrida y el `cron.alter_job(…, active := true)`.

- **`chat_messages.{vehicle_id, quote_id}` pasan a `SET NULL`, y esta entrada
  REEMPLAZA para esos dos la decisión del 2026-09-04** («Esquema de chat
  interno», bullet «Las dos van `RESTRICT`»). Aquella eligió `RESTRICT` por
  dos razones, y ninguna sobrevive acá: `SET NULL` se descartó porque el
  `UPDATE` que emite reventaba contra `chat_messages_payload_chk` —ahora el
  CHECK lo admite, relajado **sólo** para `kind = 'vehicle'/'quote'`—, y
  `CASCADE` porque reescribía la conversación en silencio, que sigue siendo
  cierto y sigue descartado: acá el mensaje **queda**, únicamente se queda sin
  ficha. Lo que la entrada de 2026-09-04 no podía ver, porque la papelera no
  existía, es el costo de `RESTRICT` del otro lado: el FK mira **todas** las
  filas, incluidas las borradas suave, así que **un vehículo que alguna vez
  alguien mandó al chat no se podría purgar jamás**, y la política de
  retención no tiene una excepción para «lo que se compartió una vez en una
  conversación». La alternativa —bloquear la entrada a la papelera de todo lo
  que pasó por el chat— deja vehículos imborrables por el mismo motivo.
  `event_id`/`task_id`/`lead_id` **no** se tocan: sus dueños no se purgan, y
  relajar el CHECK ahí sólo habilitaría fichas vacías.
- **El CHECK ya no puede exigir la referencia al insertar, así que eso se
  muda a un trigger.** `trg_chat_messages_require_ficha_ref` (BEFORE INSERT)
  rechaza una ficha de vehículo/cotización sin su referencia. Sin él, la
  policy de INSERT (`vehicle_id IS NULL OR can_see_vehicle_directly(...)`)
  dejaría postear una ficha vacía a mano — el `IS NULL` de esa rama existe
  para los mensajes de texto, no como permiso.
- **El refcount pasa a ser una función de la base, no un `count` de cada
  action.** `storage_object_refcount(bucket, path)` es el mapa único de §4.2
  para los cinco buckets, y ahora lo usan tanto la purga como
  `cleanupOrphanCatalogObjects`/`cleanupOrphanOfficeObjects`. El motivo no es
  DRY: contándolo con `.eq('url', …)` desde el cliente de sesión, el refcount
  quedaba atado a que la policy de lectura de las tablas de imágenes siguiera
  abierta. El día que alguien les pusiera el filtro de la papelera —que es
  exactamente lo que se le puso a todo lo demás en la etapa 3b—, contaría 0
  para una foto que un vehículo escondido todavía usa, la borraría, y el
  restaurar devolvería un cuadro roto. Ahora es `SECURITY DEFINER` y cuenta
  **todas** las filas, las de la papelera y las borradas suave incluidas.
  Un bucket fuera del mapa levanta excepción, nunca devuelve 0: devolver cero
  para algo que no se sabe contar es exactamente cómo se borra una foto
  compartida.
- **`STORAGE_REFERENCE_COLUMNS` (§4.2) contra el envejecimiento del mapa.** El
  snapshot enumera del catálogo las 25 columnas de `public` que guardan un
  path o una URL, y el manifiesto clasifica cada una: en el mapa (con su
  bucket), espejo de otra, o fuera con el motivo. Una columna nueva sin
  decidir es rojo hoy, en vez de un objeto huérfano —o una foto borrada de
  más— dentro de seis meses.
- **La edge function se partió en dos archivos a propósito.** `index.ts` es el
  envoltorio de Deno (entorno, cliente, HTTP) y no se puede ejercitar desde
  `pnpm test`; `gc.ts` tiene la decisión —recontar, borrar o dejar, y qué
  hacer si algo falla— detrás de una interfaz de puertos, y
  `test/storage-gc/trash-storage-gc.test.ts` la corre contra puertos falsos.
  Lo que hay que poder probar son los casos que no son felices, y ninguno de
  ellos necesita Deno.
- **`trash_purge_due` no conoce `deleted_at`, sólo lotes.** Una purga que
  barriera por `deleted_at < now() - 30 días` se llevaría en la primera
  corrida el legado de USA, y —si alguien la extendiera a hijos— los pagos,
  seguimientos, documentos y gastos borrados suave a mano, que tienen su
  propio `deleted_at` y otra semántica. Los hijos se van **sólo** por el
  `CASCADE` de su padre. El test de paridad lo fija sobre el cuerpo, sin los
  comentarios de línea.
- **Tres invariantes de cinturón antes de borrar**, todos cubiertos por la
  entrada a la papelera (§7) y verificados igual: una cotización del lote con
  comprobante; una cotización u oportunidad de **afuera** del lote apuntando
  a un vehículo del lote por un FK `NO ACTION`; y una final de afuera que se
  quedaría sin ninguna ancla viva después del `SET NULL`. Los tres levantan
  con un mensaje que dice qué encontró y dejan el lote entero — el job lo
  guarda en `purge_error` y sigue con el siguiente, en vez de caerse.
- **Los jobs nacen apagados, y la migración lo afirma.** El bloque que los
  crea usa `cron.alter_job(…, active := false)` (no `UPDATE cron.job`: la
  tabla es de `supabase_admin` y `postgres` sólo tiene `SELECT`), sólo apaga
  los que **esa corrida** creó —re-aplicar la migración no le apaga al dueño
  lo que prendió— y termina levantando excepción si alguno quedó activo.
  Segunda cerradura: la fase B sale por `net.http_post` a una URL de `vault`
  con un secreto de `vault`, y sin los dos cargados no hace nada. Aunque
  alguien prendiera el job de storage por error, no se borra ni un objeto.
- **Probado de punta a punta contra la base local, con un lote fabricado.**
  Dos lotes: una unidad de Oficina con una foto propia y una **compartida**
  con otra unidad viva (el dedupe por hash de `uploadImageByHash`), y un USA
  con su cotización, un documento en `vehicle-files` y las dos fichas
  posteadas en una conversación. Se los mandó a la papelera con la RPC real,
  se les forzó `purge_after` al pasado, y se corrió la purga **a mano** (los
  jobs siguieron en `active = false`): fase A por `select
public.trash_purge_due()`, fase B con la lógica real de `gc.ts` contra la
  API de Storage local, envejeciendo la cola dos horas en vez de saltear la
  gracia de una. Resultado, 21 comprobaciones en verde: filas borradas (con
  sus hijos por `CASCADE`), objeto propio y documento borrados del bucket,
  **objeto compartido intacto** y la unidad viva con su fila de imagen y su
  archivo, refcount del compartido en 1, cola vacía, dos filas
  `vehicle_purged` con `batch_id` y sin costos, lotes en `status='purged'`, y
  los dos mensajes de chat en su lugar con la referencia en `NULL` y la
  conversación completa. La segunda corrida: `purged: 0`, `failed: 0`,
  barrido en cero, y el objeto compartido seguía ahí.
- **Etapa 8** (`trash_bulk_candidates` + la UI de borrado por lotes) queda
  para después.

## 2026-09-18 — Papelera, etapa 8: candidatos automáticos de borrado por lotes (cierra la papelera)

`20260918170000_papelera_bulk_candidates.sql`: `trash_bulk_candidates(p_origin)`,
sólo lectura, con los criterios de `docs/papelera-vehiculos.md` §9 (USA
U1..U8, China C1..C6, Oficina O1..O6). Es la última etapa: produce
**candidatos**, nunca borra — el borrado real sigue yendo por
`trash_vehicles(roots, 'bulk', …)`, que ya sabía recibir `kind='bulk'` desde
la etapa 5 y no cambió una línea acá.

- **Un dato faltante nunca habilita, ni en la config.** Cada criterio exige
  evidencia positiva de abandono; un `NULL` (a un vehículo se le olvidó
  cargar `auction_end_at`) lo deja afuera. Esto también aplica a la
  configuración, no sólo a la fila: U3 ("nunca entró a una fase de
  logística, y la actual es anterior a la primera fase o es final") necesita
  saber cuál es la primera fase de logística por `sort_order`; si nadie
  configuró ninguna, el criterio no inventa un umbral — sólo queda la rama
  `is_final`, que es la lectura conservadora.
- **§7 manda, sin excepción, aplicado en una sola pasada.** En vez de confiar
  en que los ocho/seis criterios numéricos ya cubren todo lo que §7
  bloquearía o advertiría (casi lo hacen, pero "casi" no alcanza para una
  función que propone borrado masivo), se llama a `_trash_preview` —la misma
  fuente que usa `trash_vehicles`— sobre TODO lo que matcheó los criterios de
  §9, una sola vez, y se descarta cualquier candidato con un bloqueo o una
  advertencia. Es cinturón y tirantes barato: si algún día un criterio
  numérico se afloja sin darse cuenta de que dejaba pasar una excepción de
  §7, este filtro lo tapa igual.
- **Los márgenes son constantes declaradas al principio de la función, no
  desparramadas en el `WHERE`.** Viajan en la clave `margins` de la salida
  para que la UI los muestre tal cual — "¿por qué no me propone éste?" se
  contesta mirando la pantalla, no leyendo la migración.
- **Tope de 200, aplicado DESPUÉS del filtro de §7.** "Más de 200 candidatos"
  cuenta candidatos de verdad, no matches numéricos que después se iban a
  descartar por una advertencia.
- **Probado criterio por criterio.** `test/sql-parity/trash-bulk-candidates-probe.ts`
  fabrica, por cada uno de los 20 criterios (8 USA + 6 China + 6 Oficina), un
  vehículo que cumple TODOS los demás y sólo rompe ESE, dentro de un
  `BEGIN … ROLLBACK`: es el caso que importa, porque un `OR` mal puesto en
  cualquiera de esos `AND` propone inventario vivo para el borrado. Además:
  `auction_end_at NULL` (el miedo concreto del diseño), lo restaurado hace
  menos de 90 días, 206 candidatos reales cortados en 200, un candidato que
  otro usuario se lleva a la papelera entre que se arma la lista y se
  confirma el lote (no rompe nada: `trash_vehicles` con `kind='bulk'` ya lo
  excluye en silencio, comportamiento de la etapa 5 sin tocar), y el rechazo
  a un asesor (§10, sólo admin/owner).
- **UI**: `components/trash/bulk-candidates-section.tsx` en
  `/vehiculos/papelera` (sólo admin/owner): selector de origen, lista con el
  motivo de cada candidato y checkboxes tildados por defecto, confirmación en
  un solo lote (`sendToTrash(roots, { kind: 'bulk' })`). Probado a mano contra
  la base local: candidatos sembrados a propósito en Oficina, mandados como
  un lote de tres, y restaurados los tres con una sola acción.

Con esto cierra `docs/papelera-vehiculos.md` completa: las ocho etapas de
§11 están implementadas.

## 2026-09-19 — Cierra el editor de guías a pantalla completa: etiqueta del alta y estados no felices

Últimos dos commits de `docs/rediseno/guias-plan.md` (§8, commits 9 y 10),
más una corrección de la decisión 1 del mismo plan. Con esto el frente del
editor de guías queda cerrado — no queda ninguna fila pendiente en el plan.

- **El botón primario del alta mentía.** Desde el commit 6
  (`4ae371f6`/`0882a8d0`), una guía nueva mostraba «Publicar» aunque
  `createWebArticle` no publica nada (no hay id todavía): guardaba un
  borrador y un hint aparte explicaba la discrepancia. Ahora dice «Guardar
  borrador» — la etiqueta correcta no necesita el hint, así que se cae junto
  con ella. Los otros tres estados (`borrador`/`despublicada` → «Publicar»,
  `publicada` → «Guardar cambios») no cambian.
- **Los siete casos no felices de §6** que faltaban ya están cubiertos,
  probados a mano en el navegador (Playwright headless contra la base
  local, un caso por vez, con el estado de la base restaurado después de
  cada uno): sin portada, sin autores con perfil público, un autor que dejó
  de serlo, una categoría jubilada en uso, todas jubiladas en el alta,
  cuerpo vacío, y una imagen que no sube. Ninguno rompe el guardado ni deja
  una pantalla en blanco.
- **Encontrado probando "DevTools offline al guardar" (no estaba en la lista,
  pero es la misma familia que el resto de §6):** `createWebArticle`/
  `updateWebArticle` y `setWebArticlePublished` no tenían `try/catch`
  alrededor del `await`. Con la red cortada justo en ese instante, la
  promesa rechaza en vez de devolver `{error}`, y como nada la atajaba,
  `saving` se quedaba en `true` para siempre: el botón primario trabado en
  "Guardando…", sin ningún aviso y sin forma de reintentar salvo recargar
  (y perder lo escrito). Mismo arreglo que ya tenían las subidas de imagen:
  un `catch` que limpia `saving` y muestra el error en la banda persistente.
- **Reconocimiento, sin arreglar (fuera de este frente):** el `Modal`
  compartido (`src/components/ui/modal.tsx`), que es lo que `useConfirm`
  usa para cada confirmación de la app, no mueve el foco al abrirse ni lo
  devuelve al cerrarse — a diferencia de `Drawer`
  (`src/components/ui/drawer.tsx:134-148`), que sí lo hace. Con el confirm
  de "Publicar guía"/"Salir sin guardar" abierto, el foco se queda en el
  botón que lo disparó (tapado detrás del overlay pero igual de clickeable
  por teclado): un Enter ahí reactiva ESE botón, no un botón del modal.
  `Escape` y el clic afuera sí funcionan bien (los maneja el propio
  `Modal`). Es un problema del componente compartido, no de esta pantalla:
  lo usan 44 componentes vía `useConfirm` y 86 vía `Modal` directo. Queda
  para un frente propio.

## 2026-09-19 — Editor de plantillas de la tarjeta a pantalla completa

`docs/rediseno/plantillas-tarjeta-plan.md` completo: sus 14 commits (§14,
cada uno con su sha). Manipulación directa sobre la tarjeta —seleccionar,
escribir en el lugar, arrastrar, menú contextual— con un inspector
contextual por tipo de nodo, en vez de los ocho paneles de formulario que
editaban la definición entera en una columna larga. El renderer
(`components/quote-card-template/`) y el esquema (`share/quote-card-
definition.ts`) no se tocaron ni una línea en todo el frente —
`git diff --exit-code` vacío, verificado en cada commit.

- **Cuántas cotizaciones protege publicar (decisión 5).** Dos
  `count: 'exact', head: true` por origen (`queries/card-template-
usage.ts`), con el cliente que respeta RLS: total del origen y las que
  están clavadas a la publicada vigente (sumando las de
  `card_template_version_id` nulo cuando la publicada es la v1, que
  `resolveCardTemplate` resuelve ahí). El chip del encabezado, la línea del
  borrador y el modal de publicar dejan de hablar sólo de campos.
- **Dos pestañas sobre la misma plantilla ya no se pisan en silencio
  (decisión 4(a)).** Hoy la RPC actualiza "el" borrador que haya sin
  comparar nada. `draft-digest.ts` calcula un sha256 canónico de la
  definición; las tres actions que escriben el borrador reciben un
  `expectedDraft` opcional y lo comparan contra el vigente antes de
  escribir — no atómico (mismo criterio que el control de la publicada que
  ya existía), pero alcanza para no pisar sin avisar. Un
  `BroadcastChannel('ip:card-templates')` avisa TEMPRANO a las otras
  pestañas del mismo navegador apenas una guarda/publica/descarta, con una
  banda persistente y "Recargar" o "Guardar igual" (fuerza con
  `force: true`).
- **Teléfono a 390 px, corte en `lg` (1024, el de `FilterShell`).** Por
  debajo de `lg` la regla y el gutter no se montan (viven dentro del
  contenedor escalado y a ~37% quedarían ilegibles): `structure-outline.tsx`
  —la misma lista de direcciones que recorren la regla y el gutter de
  escritorio, a 44 px por fila, con las filas ocultas y los grupos vacíos
  incluidos— es la única navegación, y el inspector se monta dos veces
  (aside de escritorio + `Drawer` inferior), nunca las dos visibles.
- **Los siete casos no felices que quedaban (§10: 1, 1b, 2, 3, 5, 6, 8),
  verificados a mano en el navegador, uno por uno** (Playwright contra la
  base local, borradores fabricados por SQL directo para los casos que un
  admin no puede producir por la UI, estado restaurado después de cada
  uno):
  - **Plantilla sin filas (1)**: estado propio en la mesa, con "+ Grupo" y
    "+ Fila de encabezado"; bloquea Publicar con el motivo, nunca Guardar
    borrador.
  - **Span colgante (2a)**: nuevo diagnóstico con dirección propia,
    contorno rojo en la celda puntual y "Arreglar: ocupar toda la fila".
  - **Tipo de elemento desconocido (3)**: cierra la fila «Quitar» que había
    quedado pendiente del commit 11 (`{"kind":"image"}` en una celda,
    `{"kind":"always"}` en una regla de ocultar) — vacía la celda,
    deshacible.
  - **Texto que desborda su celda (5)**: la capa mide cada `<td>` después
    de dibujar y marca el desborde («↔ +N px»); el inspector ofrece
    ajustar línea en el rol (nuevo tri-estado editable en `RoleInspector`,
    que hasta este commit sólo lo mostraba) o ensanchar la columna.
  - **Versión archivada/publicada (6)**: sin regla ni gutter (mismo
    mecanismo del teléfono, `compact` ahora también por `!canEdit`); los
    atajos que mutan anuncian «Solo lectura»; la banda dice qué protege
    "Cargar en el borrador".
  - **Sin cotización de referencia (8)**: `buildSampleCardContext` arma un
    contexto de muestra del catálogo de variables del origen (dinero 1.234,
    TC 9,60, porcentaje 4 %, banderas en `true`), rotulado en ámbar.
  - **Bug real encontrado verificando el caso 6, no en la lista original:**
    el contenedor con scroll que envuelve lienzo + inspector
    (`overflow-hidden`, que igual cuenta como contenedor de scroll para el
    navegador) quedaba con `scrollTop` grande al cambiar de versión —
    `compact` cambia el alto/ancho real de la tarjeta, y el scroll viejo
    empujaba la tarjeta nueva fuera de la vista. Se repone en cada ancestro
    con scroll propio (acotado a unos pocos niveles) cada vez que cambia
    qué se está viendo.

### Decisión 11 — La v1 real no es la semilla TypeScript: no se corrige, se anota

Las semillas de `lib/card-templates/seed/{usa,china,office}.ts` fijan
`wrap: false` en diez roles que el literal de la migración
`20260917190000_quote_card_template_versions.sql` —lo que de verdad
sembró las v1 en toda base existente— no tiene. El comentario de
`supabase/seed/01_base.sql` afirmaba que "los dos coinciden en contenido
porque las tres semillas TS no cambiaron": es falso, y quedó sin detectar
porque el `WHERE NOT EXISTS` de ese mismo bloque hace que su literal
(generado desde las semillas TS) nunca entre en una base que ya corrió la
migración — o sea, nunca, en ningún ambiente real. El golden de 61
fixtures (`card-template-golden.test.ts`) fija el HTML de la semilla TS,
no el de la v1 real: en esos diez roles la v1 real no emite
`white-space: nowrap`, aunque el test dice que sí.

**No se corrige en este frente.** Una versión publicada no se edita — se
publica otra — y este hallazgo no lo cambia ni lo causó el rediseño de la
pantalla. La dirección, para cuando alguien lo retome:

- Si se quiere el `nowrap` real en esos diez roles: publicar una v2 por
  origen que los fije, con el editor nuevo (Inspector › Rol › "Ajuste de
  línea", ahora editable — ver más arriba).
- Si se prefiere que las semillas TS dejen de mentir sobre lo que sembró
  la migración: sacarles los `wrap: false` a los diez roles y regenerar
  `card-seed-freshness.test.ts` (`pnpm gen:card-seed`) — el golden cambia,
  y hay que revisarlo fixture por fixture antes de congelarlo de nuevo.

Ninguna de las dos es parte de este cierre. El comentario falso de
`01_base.sql` sí se corrigió (código, no solo esta entrada).

### Decisión 12 — Volver a guardar una cotización re-clava su plantilla: se mantiene, se dice en pantalla

Las seis actions de cotización (`usa/actions/quotes.ts`,
`china/actions.ts`, `office/actions.ts` — alta y edición de cada una)
escriben `quotes.card_template_version_id` con la publicada vigente
**también al editar**, a diferencia de `formula_version_id`, que conserva
la versión con la que se creó la cotización. Consecuencia real: publicar
una plantilla nueva no cambia el aspecto de ninguna cotización ya
emitida — pero **volver a guardarla sí**, aunque nadie haya tocado nada
del cálculo.

**Se mantiene tal cual está.** Es el diseño de la etapa 5 de
`docs/plantillas-cotizacion.md` §10 (todas las seis actions se
comportan igual, a propósito — no es un descuido de una sola), y
cambiarlo es un frente de otro tamaño: las seis actions, decidir si el
cambio es retroactivo para lo ya guardado, y si conservar la plantilla al
editar es lo que un asesor espera o si prefiere que su cotización se vea
siempre con el diseño vigente. No hay evidencia en este frente de que el
comportamiento actual esté causando un problema real — el editor ahora lo
DICE en pantalla (modal de publicar, con los números reales de la
consulta de la decisión 5): "Las N cotizaciones de {origen} que existen
hoy no cambian al publicar… Desde que publiques, las nuevas —y las
existentes cuando alguien las vuelva a guardar— salen con la vM." Si en el
futuro se decide que el comportamiento tiene que cambiar, el frente es
tocar esas seis actions para que conserven `card_template_version_id` en
vez de reescribirlo al editar — mismo patrón que ya usa
`formula_version_id` en los mismos archivos.

## 2026-09-20 — `update_quote_constants` se rompió tres veces por lo mismo: `CREATE OR REPLACE FUNCTION` no valida columnas al crear

**La causa raíz es siempre la misma.** El cuerpo de una función plpgsql es
texto opaco para `CREATE OR REPLACE FUNCTION`: Postgres no comprueba que
las columnas que el `UPDATE` de adentro nombra existan de verdad hasta que
el `UPDATE` se **ejecuta**. Eso deja pasar, sin ningún error de
migración, un `CREATE OR REPLACE` que pisa el cuerpo correcto con una
copia vieja — y la rotura recién aparece en producción, al invocar el RPC
de verdad. Pasó tres veces sobre la misma función:

1. **`20260914130000`** (único propósito: ampliar el CHECK de
   `quote_exchange_mode_china` a los cuatro modos) hizo un
   `CREATE OR REPLACE FUNCTION update_quote_constants` a partir de una
   copia anterior al cierre de `20260909020000_drop_quote_exchange_mode_global.sql`,
   y resucitó sin querer el `if`/`coalesce` de `quote_exchange_mode`/
   `quote_show_bob` — dos columnas ya dropeadas. **`20260916160000`** lo
   arregló: sacó las dos referencias muertas y dejó las seis columnas por
   origen (`quote_exchange_mode_usa/china/office`,
   `quote_show_bob_usa/china/office`) tal como las había dejado
   `20260909020000`.

2. **`20260917150000`** (único propósito: sumar
   `quote_china_deconsolidation`/`quote_china_land_transport` a
   `app_settings` y al allowlist de `validate_quote_formula_params`)
   volvió a hacer `CREATE OR REPLACE FUNCTION update_quote_constants` —
   pero copiando un cuerpo TODAVÍA más viejo que el que `20260914130000`
   había resucitado por error: uno anterior incluso a
   `20260909010000_quote_exchange_mode_by_source.sql`. Ese `CREATE OR
REPLACE` volvió a escribir las dos columnas globales dropeadas Y esta
   vez ni siquiera llegó a traer las seis por origen — nunca las tuvo, las
   copió de antes de que existieran. Quedó así **un mes**, sin que
   ningún test lo detectara (`update_quote_constants` nunca había
   entrado a `MANIFEST_FUNCTIONS`: no había ningún test de `sql-parity`
   que congelara su cuerpo — ver la entrada de cierre del 2026-09-09 más
   arriba, que ya lo señalaba como hueco). Rompía en silencio
   `updateDollarRates` (el dólar del topbar), `updateQuoteSetting` para
   toda clave no versionada y `QuoteDisplayDefaultsCard` entero
   (`/configuracion/cotizacion`) — cualquiera de los tres con sólo
   ejecutar el RPC, el error de Postgres (`column "quote_exchange_mode"
does not exist`) recién ahí.

**Lo que cierra esto de verdad, `20260920100000`:**

- El cuerpo vuelve a partir del vivo (`20260917150000`, que trae
  desconsolidación/transporte terrestre — no se revierte nada de eso), con
  las dos columnas globales afuera y las seis por origen adentro, igual
  que había dejado `20260916160000`.
- **Además, deja de escribir las 28 columnas VERSIONADAS**
  (`quote_commission`, los `quote_china_*`, las 12 compartidas…). No es
  sólo un descuido menos: `updateQuoteSetting`
  (`configuracion/actions/settings-actions.ts`) sólo llama a este RPC
  para claves NO versionadas — `isVersionedQuoteSetting` enruta las 28 a
  `quote_formula_save_draft`/`quote_formula_publish`, nunca a
  `update_quote_constants`. La app nunca le mandó una versionada a este
  RPC, así que mantenerlas en el `coalesce` nunca tuvo beneficio y sí un
  costo real: cada columna nueva de `app_settings` obligaba a tocar este
  cuerpo por copia/pega, que es exactamente lo que produjo las tres
  roturas de arriba. El RPC pasa a asignar **EXACTAMENTE** las columnas de
  `QUOTE_SETTING_TYPES` que `isVersionedQuoteSetting` marca `false` — hoy
  8: `quote_official_dollar`, `quote_blue_dollar` y las seis de
  presentación — y ninguna otra.
- `quote_unified_dollar` sale de `QUOTE_SETTING_TYPES`/`RATE_KEYS`
  (`configuracion/lib/quote-settings.ts`/`quote-formula.ts`) en el mismo
  commit y por lo tanto también del `coalesce`: nunca tuvo una lectura
  real (el modo `unified` reutiliza `quote_blue_dollar`), así que entra al
  mismo balde que las 28 versionadas — una columna de `app_settings` que
  el RPC ya no toca. **La columna y sus datos no se dropean**: sigue
  vestigial, tal como decidió `20260905010000` y confirma `docs/PLAN.md`
  — sólo dejó de ser editable desde el cotizador.

**Qué la cubre ahora.** `update_quote_constants` entra por primera vez a
`MANIFEST_FUNCTIONS` (`test/sql-parity/manifest.ts`), y
`configuracion/lib/update-quote-constants-columns.sql-parity.test.ts` lee
su `prosrc` del catálogo congelado (`schema-snapshot.json`, no el texto de
la migración — mismo motivo que el resto de `sql-parity`: el catálogo no
cambia porque cambie cómo se escribió el SQL) y fija por código que el
conjunto de columnas que el `UPDATE` asigna con `coalesce(...)` es
exactamente `QUOTE_SETTING_TYPES` menos las versionadas. Una columna de
más o de menos —incluida una copiada de un cuerpo viejo por el mismo error
de las tres veces anteriores— deja ese test en rojo antes de llegar a
producción, en vez de esperar a que alguien mueva el dólar y reciba un
error de Postgres crudo.

Verificado además en una transacción con rollback (`BEGIN; SET LOCAL
role authenticated; SET LOCAL request.jwt.claims …; select
update_quote_constants(...); ROLLBACK;`) contra la base local: invocar el
RPC con `quote_blue_dollar` y con `quote_exchange_mode_usa` actualiza esa
única columna y deja las demás intactas, sin error — y en vivo, mover el
dólar desde el topbar y cambiar el modo de USA en
`/configuracion/cotizacion` guardan sin error, cosa que con el cuerpo
viejo fallaba siempre.

## 2026-09-20 — FACTOR DP GASOLINA refina el límite de visibilidad de fórmulas para admin

La decisión del 2026-09-15 se mantiene: un admin —y un dueño bajo perspectiva
admin/asesor— no ve `FormulasAdmin`, la fórmula armada ni su historial de
versiones. El límite se precisa así: lo restringido es la **fórmula como
conjunto y su historial**, no cualquier parámetro aislado que el admin ya puede
editar desde el ⚙ del cotizador.

Por eso `/configuracion/cotizacion` muestra a admin y owner una tarjeta hermana
con sólo dos valores publicados de `quote_gasoline_dp_factor`: USA y China.
No hay valor de Oficina, badge de versión, precedentes, vecinos de fórmula ni
historial. El servidor consulta las publicadas pero reduce el resultado a
`{ usa, china }` antes de devolverlo a la página; el objeto `params` completo
nunca llega al Client Component reducido.

Guardar usa `updateQuoteSetting`, el mismo camino ya autorizado del XCell:
publica la versión siguiente del origen elegido con nota automática y conserva
la validación optimista/RPC existente. El copy deja claro que son defaults de
cotizaciones nuevas y que una cotización individual puede sobrescribir el
factor. No se agrega una clave RBAC ni se relaja `canSeeQuoteFormulas()`.

## 2026-09-21 — Se retira el dólar aduanero del cotizador

El modo `customs` y su tasa dejan de ser parte del producto. La migración
`20260921100000_remove_quote_customs_dollar.sql` elimina
`app_settings.quote_customs_dollar`, `app_settings.quote_label_customs` y
`quotes.customs_dollar`; vuelve a cerrar los cuatro CHECK de modo sobre
`official | blue | unified | both` y reescribe `update_quote_constants` sin
esas ramas. Las migraciones que introdujeron las columnas se conservan porque
ya pueden estar aplicadas en otros entornos: la eliminación viaja hacia
adelante, no reescribe el historial.

Una fila que alcanzó a guardar `exchange_mode = 'customs'` se migra a
`official`, la alternativa restante más cercana a la tasa retirada. No se
recalcula ningún total canónico. En TypeScript y UI se eliminan el quinto modo,
la tasa, la etiqueta y todas sus propagaciones por prefills, actions,
exportación, tarjetas, tasación, listados y configuración. Permanecen dos tasas
reales (oficial/paralelo), cuatro modos de presentación y tres nombres
editables; por eso `update_quote_constants` termina asignando 11 claves no
versionadas (2 tasas + 6 defaults por origen + 3 nombres).

## 2026-09-21 — Se retira la tarjeta aislada de FACTOR DP GASOLINA

La excepción documentada el 2026-09-20 deja de formar parte de
`/configuracion/cotizacion`: se elimina `QuoteGasolineDpDefaultsCard` y su
lectura dedicada de las versiones publicadas. El factor sigue siendo parte de
las fórmulas de USA y China y continúa editable desde su celda en el cotizador;
lo que desaparece es únicamente la segunda superficie de edición en
Configuración.

`canSeeQuoteFormulas()` no cambia. Un dueño efectivo sigue viendo y editando el
factor dentro de `FormulasAdmin`; un admin conserva los defaults de
presentación de la ruta, pero ya no recibe ni el factor aislado ni los params de
las versiones publicadas.

## 2026-09-21 — Las opciones del selector de cambio se configuran por origen

USA, China y Oficina ganan cuatro banderas independientes para mostrar u
ocultar Oficial, Paralelo, Unificado y Ambos en el selector del encabezado
(`quote_show_exchange_mode_{mode}_{source}`). Todas arrancan en `true`, de modo
que aplicar la migración preserva la interfaz existente. El modo elegido como
default debe quedar visible; un `CHECK` por origen protege esa invariancia y el
modal guarda el modo y sus banderas juntos en una sola llamada.

Esta preferencia no toca los campos editables: los `XCell` de dólar oficial y
paralelo permanecen siempre visibles, con el mismo cálculo y persistencia de
antes. Tampoco se agrega una columna a `quotes`, porque se configura el menú
global del origen y no una cotización particular. El modal del ⚙ y
`QuoteDisplayDefaultsCard` escriben las doce banderas mediante
`update_quote_constants`; su red de paridad continúa exigiendo que el RPC
asigne exactamente las 23 claves no versionadas: dos tasas globales, dieciocho
ajustes por origen y tres nombres globales.

## 2026-10-01 — `logistics.state_config.write` pasa al módulo «Flujos» (A1 de repuestos-y-flujos)

Primer paso de `docs/repuestos-y-flujos.md` (§12, A1). La fila de
`logistics.state_config.write` en `public.permissions` cambia `module` de
`logistics` a `flows` (junto con `name`/`description`) para que
`/configuracion/roles` la agrupe con «Configurar el flujo de repuestos»
(`flows.parts.write`, todavía sin nacer — llega en B2) en vez de con las
claves operativas de la cadena. **La clave no cambia**: renombrarla hubiera
obligado a tocar sus 2 policies, sus 4 RPC de configuración y el guardián de
§9.1, para cero beneficio. Esto deja a esta fila como la única del catálogo
cuyo `module` no coincide con el prefijo de su `key` (`logistics.*` agrupada
bajo `flows`) — es una excepción documentada, no una inconsistencia a
corregir. `MODULE_LABEL` (`configuracion/lib/roles-ui.ts`) suma `flows:
'Flujos'` y, adelantado, `parts: 'Repuestos'` (sin ninguna clave todavía).

De paso, el guardián anti-bloqueo de §9.1 que protegía esta clave puntual
(`rbac_guard_permission_admin_exists()` + el chequeo amable de
`rbac_set_role_permissions()`, ambos desde `20260912110000`/`20260912120000`)
se generaliza de "esta clave fija" a un arreglo de claves protegidas
(`array['logistics.state_config.write']` por ahora). Cuando nazca
`flows.parts.write` en B2 alcanza con sumar el literal al arreglo en los dos
lugares — no hay que volver a escribir la lógica del guardián. Verificado a
mano (con y sin la migración, dentro de transacciones con `ROLLBACK`): quitar
la clave del último rol que la tiene sigue fallando con el mismo mensaje
legible de siempre (ahora listando todas las claves que quedarían huérfanas,
no solo una), tanto desde el `CONSTRAINT TRIGGER` como desde
`rbac_set_role_permissions()`.

**`rbac-smoke --check` sigue en rojo, pero no por este cambio.** El diff que
reporta hoy contra `docs/rbac/baseline.csv` (`quotes` UPDATE → `blocked_other,
P0001` para owner/admin/advisor) está presente también en un `db reset` **sin**
esta migración aplicada: es deriva acumulada de las migraciones entre
`20260918140000` y `20260922120000` (el baseline sigue sin regenerarse desde
el 2026-09-18), ajena al catálogo de permisos y al guardián de roles. No se
regenera el baseline en este paso para no mezclar esa deriva, sin
investigar, con un cambio que no la causó — queda pendiente para quien la
investigue.

## 2026-10-01 — `quotes_reject_trashed_anchor()` rechazaba un `UPDATE` que no cambiaba el ancla

Causa del diff de `rbac-smoke --check` anotado arriba. `trg_quotes_reject_trashed_anchor`
(`BEFORE INSERT OR UPDATE OF vehicle_id, catalog_vehicle_id, office_vehicle_id`,
`20260918140000_papelera_escritores.sql`, etapa 5 de la papelera) dispara por
la sola **presencia** de esas columnas en el `SET` de un `UPDATE` — así
funciona un trigger `OF <cols>` en Postgres, sin mirar si el valor cambió. La
función no comparaba `NEW` contra `OLD`, así que cualquier `UPDATE` que
incluyera `vehicle_id` en el `SET` —aunque fuera el mismo valor— se trataba
igual que un re-anclaje real a un vehículo en la papelera.

`scripts/rbac-smoke.sql` arma su sonda genérica de `UPDATE` por tabla eligiendo
la primera columna no-PK por `attnum`; para `quotes` es `vehicle_id`, y corre
`update quotes set vehicle_id = vehicle_id` sin `WHERE`. Dos cotizaciones del
seed ya anclan (por construcción del seed, no por ninguna migración del rango
investigado) a vehículos con `deleted_at` seteado, así que ese no-op disparaba
el trigger para owner/admin (tocan toda la tabla por RLS) y para el asesor
dueño de una de esas dos filas — `P0001`, sin relación con permisos.

**No era solo un artefacto del smoke**: `updateQuote()`
(`src/features/cotizaciones/usa/actions/quotes.ts`) arma su `UPDATE` incluyendo
siempre `vehicle_id`, edite el usuario ese campo o no. Cualquier edición real
(precio, notas, estado) de una cotización USA viva cuyo vehículo-ancla quedó
en la papelera —por ejemplo tras una futura adopción del legado (etapa 6,
`docs/papelera-vehiculos.md` §11), que el propio comentario de la función ya
anticipaba como "historia real, no una acción nueva"— chocaba con el mismo
`P0001` crudo, aunque el usuario no tocara el vehículo.

El hallazgo que motivó el trigger (anotado el 2026-09-18, "Pendiente para la
etapa 5") era específicamente sobre **crear** una cotización nueva con un
enlace viejo (`?catalog_vehicle_id=`/`?office_vehicle_id=`) que seguía
anclando a un vehículo en la papelera — el `INSERT` no lo comprobaba. El
`COMMENT ON FUNCTION` original también dice "rechaza crear o **re-anclar**":
nunca "tocar sin cambiar". La implementación había quedado más estricta que
esa intención.

**Fix** (`20261001110000_quotes_reject_trashed_anchor_noop_update.sql`):
`CREATE OR REPLACE` de `quotes_reject_trashed_anchor()` agregando
`(TG_OP = 'INSERT' OR NEW.<col> IS DISTINCT FROM OLD.<col>)` a cada uno de los
tres chequeos, antes del `EXISTS` que mira `deleted_at`. En un `INSERT` no
existe `OLD`, así que el guard arranca por `TG_OP = 'INSERT'` (siempre
verdadero ahí) y preserva exactamente el bloqueo de alta que es el caso real
documentado. El trigger no cambia — sigue disparando por la sola presencia de
las columnas en el `SET`; lo que cambia es que, en un `UPDATE`, sólo rechaza
si el valor realmente cambió. Verificado a mano (transacciones con
`ROLLBACK`, como owner/admin/advisor): el no-op pasa; cambiar de verdad el
ancla a un vehículo/modelo/unidad en la papelera sigue rechazado con el mismo
mensaje; un `INSERT` anclado a un vehículo en la papelera sigue rechazado.
`./scripts/rbac-smoke.sh --check` vuelve a salir limpio para `quotes` **sin
regenerar `docs/rbac/baseline.csv`**: ese baseline es anterior a la migración
que introdujo el bug (se regeneró por última vez en la etapa 3b,
`20260918110000`), así que ya reflejaba el estado correcto que este fix
restaura.

## 2026-10-01 — A2 de repuestos-y-flujos: «Se usa como» en categorías de contactos

Paso A2 de `docs/repuestos-y-flujos.md` (§12, detalle en §3.3):
`contact_categories` gana `purpose_key text null` con un CHECK (`naviera |
taller | proveedor_repuestos | bodega_eeuu | courier`) y un `UNIQUE` llano —
migración `20261001120000`, sólo estructura, cero `INSERT`/`UPDATE` de datos.
Tres decisiones que el paso dejaba abiertas:

**1. `UNIQUE` llano, no parcial — una categoría jubilada CONSERVA su
propósito.** La alternativa (`UNIQUE (purpose_key) WHERE is_active`, o un
trigger que lo limpie al desactivar) liberaría el propósito automáticamente
al jubilar la categoría. Se descarta: desmarcar ya es una acción explícita y
reversible («—» en el `<select>`), y que un simple toggle de `is_active`
tuviera el efecto colateral de soltar un dato que vive en otra columna sería
sorprendente — nadie lo pediría mirando el botón de activar/desactivar. La
categoría jubilada sigue bloqueando el propósito para cualquier otra (el
mensaje de conflicto la nombra, así que quien lo intente ve exactamente cuál
hay que desmarcar primero). El **frontend**, en cambio, trata una categoría
inactiva con propósito como "no marcada": `resolveContactOptionsByPurpose`
(`contactos/lib/contact-category-purpose.ts`) sólo cuenta categorías con
`is_active = true`, así que un selector que dependa de ese propósito cae al
fallback de "todas las empresas compartidas" en vez de ofrecer las de una
categoría que ya no se usa. La base protege el dato (nadie más puede tomar
el propósito mientras la jubilada lo retenga); el frontend protege la UX (no
ofrecer una fuente que ya no corresponde). Son reglas distintas a propósito,
no una inconsistencia.

**2. El control de «Se usa como» recibe un prop `canEdit`, hoy siempre
`true`.** `/configuracion/contactos` está detrás de `requireRole('admin',
'owner')` y la RLS de `contact_categories` es la misma policy `FOR ALL` para
los dos roles — no existe hoy ningún visitante real que vea la pantalla sin
poder editarla, así que el caso "sin permiso, solo lectura" no es alcanzable
por ningún camino real. Se construye igual, como un prop explícito derivado
del mismo chequeo de rol que ya hace la página
(`profile.role === 'admin' || profile.role === 'owner'`, en vez de un
booleano suelto), siguiendo el mismo patrón defensivo que
`configuracion/lib/role-guards.ts` usa para el resto de la matriz de
permisos: deja el componente listo para cuando una RBAC más granular (Fases
4–7, diferidas) toque `contactos`, sin tener que tocar `CategoriasScreen` otra
vez para agregarlo entonces.

**3. El helper de selector es pura función + query, no una sola cosa.**
`resolveContactOptionsByPurpose` (sin I/O) vive en `lib/`, con sus tests;
`getContactOptionsByPurpose` (`queries/contact-options.ts`) sólo junta las
tres tablas y la llama. La separación es a propósito: la query de hoy lee
directo con el cliente de servidor, válido porque su único consumidor
(A4, todavía no construido) estará, al menos por ahora, dentro de pantallas
de admin/owner — pero si A4 termina necesitando estas opciones desde
`/vehiculos/usa/[id]` (abierta a cualquier perfil autenticado, no solo
admin/owner), la RLS de `contact_categories`/`contact_companies` (ambas:
admin/owner por rol) se lo va a impedir, y hará falta una RPC `SECURITY
DEFINER` — mismo motivo que ya llevó a `parts_contact_options` en el diseño
de repuestos (§3.4). Separar la regla pura de la query de hoy significa que
ese día se cambia quién llama a `resolveContactOptionsByPurpose`, no la
regla en sí. Queda anotado como punto de extensión en el README de
`contactos`, abierto para cuando se construya A4.

Sin cambios de RLS ni de `rbac-smoke`: la policy "contact_categories:
admin/owner" (`FOR ALL`) ya cubre la columna nueva con el mismo predicado
que el resto de la fila, y nada en el catálogo de permisos cambia.

## 2026-10-01 — A3 de repuestos-y-flujos: `vehicle_transport`

Paso A3 de `docs/repuestos-y-flujos.md` (§12, detalle en §3.1, §5.4, §7 y
§11): migración `20261001130000`, tabla `vehicle_transport` (naviera,
puertos, contenedor, booking, fechas — 1:1 con `vehicles`) + su RLS +
política restrictiva de la papelera + permiso `logistics.transport.write` +
backfill desde el embarque activo de cada vehículo. Tres puntos que el paso
dejaba para verificar contra la base real, no para asumir:

**1. Determinismo del backfill — verificado, no asumido.**
`shipment_vehicles_active_vehicle_uq` (`20260907123007_remote_schema.sql:13104`)
es un índice único parcial sobre `vehicle_id` solo, `WHERE removed_at IS
NULL`: ya garantiza a lo sumo un embarque activo por vehículo en toda la
base, hoy. El backfill no se apoya únicamente en esa garantía: usa
`SELECT DISTINCT ON (sv.vehicle_id) … ORDER BY sv.vehicle_id, sv.added_at
DESC` como cinturón de seguridad explícito (el más reciente gana), en vez de
dejar que un `ON CONFLICT (vehicle_id) DO NOTHING` mudo dependa de un orden
arbitrario de la query — si el índice único alguna vez se relajara, el
backfill seguiría siendo determinista por construcción. Verificado también
en producción antes del deploy con `scripts/medicion-a3-vehicle-transport.sql`
(consulta 2): debe dar cero vehículos con más de un embarque activo.

**2. La concesión del permiso es `INSERT … SELECT` sobre `role_permissions`,
no sobre `roles.key`.** Es el primer permiso del repo que se siembra así: el
diseño pide que lo reciba todo rol que **hoy** tenga `logistics.shipment.write`,
incluidos roles aditivos que sólo existen en producción (RBAC dinámico,
Fase 3+) — una lista literal `(role_key, permission_key) VALUES (...)` como
la que usan `20260907130000`/`20260912110000` sólo cubriría a los 3 roles de
sistema y dejaría afuera cualquier rol adicional creado desde
`/configuracion/roles`. Por eso:

```sql
INSERT INTO public.role_permissions (role_id, permission_key)
SELECT rp.role_id, 'logistics.transport.write'
FROM public.role_permissions rp WHERE rp.permission_key = 'logistics.shipment.write'
ON CONFLICT (role_id, permission_key) DO NOTHING;
```

Hace falta deshabilitar `rbac_guard_permission_admin_role_permissions`
alrededor del `INSERT`, exactamente por el motivo que documenta la cabecera
de `20260912110000` («POR QUÉ EL INSERT DE ROLE_PERMISSIONS DESHABILITA UN
TRIGGER»): `supabase db reset` aplica el `INSERT` de una fila _nueva_ en
`role_permissions` en un punto donde el GUC transaccional `rbac.admin_before`
todavía no está seteado, y el `CONSTRAINT TRIGGER` (`DEFERRED`) la rechaza
con «ningún administrador de permisos» aunque la fila no toque ninguna
clave `rbac.*`. Es seguro: el `INSERT` sólo agrega una clave nueva, nunca
quita ninguna de las 3 `rbac.*`. `logistics.transport.write` **no** entra al
arreglo `v_protected_keys` de `rbac_guard_permission_admin_exists()`/
`rbac_set_role_permissions()` — el diseño (§5.4) sólo pide ese refuerzo para
`logistics.state_config.write` y, más adelante, `flows.parts.write`.
Verificado localmente: tras `db reset`, `role_permissions` queda con
`logistics.transport.write` para exactamente los mismos roles que tienen
`logistics.shipment.write` (owner, admin en el seed local).

**3. `vehicles.port_id` no se toca.** Sigue siendo la decisión abierta #5 del
diseño (§14): nada lo escribe hoy, y qué significa en producción (puerto de
origen o destino) queda para cuando se decida si el filtro «Puerto» de
`/vehiculos` pasa a leer `vehicle_transport`. Este paso no lo bloquea ni lo
asume.

**Local vs. producción, una asimetría a tener presente**: en este repo los
seeds (`supabase/seed/*.sql`) corren DESPUÉS de todas las migraciones, así
que el backfill de la migración (que lee `shipment_vehicles`/`shipments`)
encuentra esas tablas vacías en un `supabase db reset` limpio — en
producción, donde esos datos ya existen, el backfill de la migración sí los
toma. Para que el criterio de A3 («`count(vehicle_transport) = count(shipment_vehicles
activos)` tras `db reset`») se cumpla también en local, `supabase/seed/05_logistica_ops.sql`
repite el mismo `INSERT … SELECT` después de sembrar `shipment_vehicles`
(comentado como tal, para que no se lea como una segunda fuente de verdad).

`deletePort` (`configuracion/actions/port-actions.ts`) y `getContactCompanyUsage`
(`contactos/queries/empresas.ts`, usada por `deleteEmpresa` y por el panel
«Dónde aparece») suman la FK nueva a su conteo de impacto
(`vehicle_transport.origin_port_id`/`destination_port_id` y
`vehicle_transport.carrier_company_id`, respectivamente) — ambas son
`ON DELETE SET NULL`, mismo criterio que las FK existentes de `shipments` a
esas mismas tablas.

Sin pantallas nuevas: la tarjeta «Transporte» en la ficha del vehículo es A4.

## 2026-10-01 — A4 de repuestos-y-flujos: tarjeta «Transporte» + el hueco que dejó A2

Paso A4 (`docs/repuestos-y-flujos.md` §12): la tarjeta «Transporte» en
`/logistica/vehiculo/[id]` y `/vehiculos/usa/[id]`, escritorio y teléfono.
Dos decisiones del paso:

**1. El hueco que dejó A2, cerrado con dos RPC `SECURITY DEFINER`.**
`getContactOptionsByPurpose()` (A2) lee `contact_categories`/
`contact_companies`/`contact_company_categories` con el cliente de servidor
normal — válido sólo detrás de `requireRole('admin','owner')`. La tarjeta
la ve un asesor en `/vehiculos/usa/[id]`, y también un rol aditivo con
`logistics.transport.write` que no sea admin/owner: ninguno de los dos
puede leer esas tres tablas directo. Mismo motivo exacto que llevó a
`parts_contact_options`/`parts_contact_names` en el diseño de repuestos
(§3.4), así que se resolvió con el mismo patrón — dos RPC nuevas
(`20261001140000_vehicle_transport_contact_rpcs.sql`), ninguna expone
teléfono/email/notas (sólo `id, name`):

- `vehicle_transport_contact_name(p_vehicle_id)` — lectura, mismo gate que
  la policy `"vehicle_transport: leer"` (`logistics.read.all` o
  `can_access_vehicle_logistics`). Sin acceso devuelve vacío, no un error
  — una RPC de lectura no debería comportarse distinto de la RLS que
  replica. Sigue mostrando el nombre de una naviera que después pasó a
  privada (§3.4). Al ser `SECURITY DEFINER` bypasea la RESTRICTIVE de la
  papelera de `vehicle_transport`, así que filtra `vehicles.deleted_at is
null` a mano — se verificó que haga falta (sin eso, un vehículo en la
  papelera seguiría resolviendo el nombre de su naviera).
- `vehicle_transport_contact_options(p_purpose)` — sólo con
  `logistics.transport.write`, raise `42501` si no. Replica en SQL la
  MISMA regla que ya tiene `resolveContactOptionsByPurpose()` (A2, con
  test): categoría **activa** con ese `purpose_key` → sus compartidas
  vinculadas; si ninguna → todas las compartidas, con
  `hasMarkedCategory: false` para el aviso de §3.3. Devuelve `jsonb` con
  esa forma exacta para que el cliente reuse el tipo `ContactOptionsByPurpose`
  de `contactos/lib/contact-category-purpose.ts` sin transformarlo — las dos
  implementaciones (TS pura y SQL) tienen que seguir dando el mismo
  resultado por construcción del predicado, no porque una llame a la otra
  (no se puede: SQL no ejecuta TS). Probado a mano contra el seed local: sin
  categoría «Naviera» marcada, las 10 compartidas con `hasMarkedCategory:
false`; marcándola, sólo las 2 vinculadas con `hasMarkedCategory: true`.

  Los puertos **no** tienen este problema: `"ports: leer autenticado"` ya
  es `USING (true)` para cualquier autenticado — verificado contra el
  catálogo antes de asumirlo, como pedía el encargo. La tarjeta lee `ports`
  directo, sin RPC.

**2. Dónde vive la tarjeta y cómo se monta en cada página.**
`VehicleTransportCard`/`VehicleTransportCardBody` +
`VehicleTransportFormModal` viven en `logistica/components/` (no en
`vehiculos`, aunque la consuma): es la misma pieza compartida entre las dos
páginas, y `logistica` ya es donde vive lo que ambas consumen por igual
(`getLogisticsPermissions`, el SQL del módulo). El body se separó de su
envoltorio porque los dos contextos envuelven distinto:
`/logistica/vehiculo/[id]` la monta como tarjeta independiente (mismo
patrón que `DecisionCard`/`PhaseRail`, ninguna de las dos es un
`AccordionSection` tampoco); `/vehiculos/usa/[id]` envuelve TODO su sidebar
en `AccordionSection`, así que la tarjeta completa (con su propio título)
hubiera duplicado el título del acordeón. `canWrite` (`logistics.transport.write`,
nueva en `getLogisticsPermissions()`) es la única bifurcación en los dos
lugares: sin ella, sólo lectura — ni botón «Editar» ni «Completar
transporte» — y la página ni siquiera pide la RPC de opciones (no tendría
permiso para usarla).

Validación de fechas: «llegada estimada no puede ser anterior a la
salida» se rechaza del lado del servidor (`upsertVehicleTransport`, antes
de tocar la base) con mensaje legible — no hay un patrón de "toast para
rango de fechas" ya establecido en el repo (el único precedente,
`agenda/event-form-fields.tsx`, es 100% client-side vía
`setCustomValidity()`), así que acá se sumó validación server-side nueva en
vez de copiar ese patrón: la del cliente es trivialmente saltable llamando
la action directo. Es una fila 1:1 (PK = `vehicle_id`), así que una sola
action (`upsertVehicleTransport`, `upsert` por esa PK) cubre alta y edición
— no hay distinción de "crear" vs. "editar" del lado de la base.

Verificado con Playwright (owner y asesor, 390 px y escritorio): sin la
clave la tarjeta es de sólo lectura; el estado vacío ofrece «Completar
transporte» sólo a quien puede escribir; el selector de naviera sin
categoría marcada muestra el aviso de §3.3; una fecha de llegada anterior a
la de salida se rechaza con el mensaje.

## 2026-10-01 — A5a de repuestos-y-flujos: `vehicle_state_requirements` admite requisitos de dato

**Problema**: `docs/repuestos-y-flujos.md` (§2, §12) necesita que un
requisito de fase pueda pedir un dato cargado (naviera, puerto, contenedor…)
y no solo un documento aprobado, sin romper nada de lo que hoy lee la tabla
mientras la evaluación real (A5b) y la UI para crearlos (A6) todavía no
existen.

- **Columnas nuevas** (`kind text not null default 'document'`, `field_key`,
  `min_files`, `max_files`, `allowed_mime_types`) + `document_type_id` pasa a
  nullable, con CHECKs de equivalencia (`(kind = 'document') = (document_type_id
is not null)`, análogo para `field_key`). Las filas existentes quedan
  `document` por el `DEFAULT`, sin `UPDATE`.
- **Trigger, no CHECK, para validar `field_key`**: una función `IMMUTABLE`
  referenciada desde un CHECK no se re-evalúa fila por fila cuando cambia el
  catálogo de claves válidas; un trigger `BEFORE INSERT OR UPDATE` sí. La
  política de escritura de la tabla es `FOR ALL`, así que el trigger —no
  `add_state_requirement`— es la única puerta que de verdad no se puede
  saltear. `_vehicle_state_requirement_fields()` (catálogo de 9 claves con
  etiqueta, §2.3) es deliberadamente **distinta** de `_vehicle_field_is_set()`
  (el evaluador real, que es A5b): ésta solo responde «¿existe y cómo se
  llama?», no «¿está cargado?».
- **De los "4 lectores SQL" que el diseño marcaba como riesgo (§2.6), solo 2
  necesitaban tocarse.** `logistics_chain_summary` y
  `logistics_document_coverage` arman su CTE `reqs` con un `select
r.document_type_id` crudo, sin join a `document_types` — una fila `field`
  se contaba como documento esperado que nunca se aprueba, y en `blocked`
  dejaba el vehículo bloqueado para siempre (`not exists` contra
  `vehicle_documents` nunca matchea `document_type_id = NULL`). Se les agregó
  `and r.document_type_id is not null`. `logistics_inbox_facts` y
  `logistics_document_task_facts` **no se tocaron**: verificado leyendo su
  cuerpo, su CTE `missing` ya hace `join document_types dt on dt.id =
r.document_type_id` (INNER JOIN), así que una fila `field`
  (`document_type_id NULL`) queda afuera por construcción, sin necesidad de
  ningún cambio. Confirmado en local insertando una fila `field` bloqueante a
  mano: los cuatro lectores dieron los mismos números con y sin ella.
- **Auditoría**: `set_state_requirement_blocking` (`20260907150000`, líneas
  260/263) armaba `v_doc_name || ' → ' || v_state_name` sin `coalesce` — con
  una fila `field` (`document_type_id NULL`) el nombre auditado salía `NULL`.
  Se la corrigió para resolver el nombre contra el catálogo de campos cuando
  `kind = 'field'` y `document_types` cuando no, con `coalesce` de cierre.
  `remove_state_requirement` ya tenía un `coalesce(v_doc_name, '?')`, pero su
  fallback era un `'?'` genérico — se le aplicó la misma resolución por
  catálogo para que audite un nombre legible (`"Naviera → <fase>"`), no un
  placeholder. `add_state_requirement` no se tocó: su propio `select ...
where id = p_document_type_id; if not found then raise` sigue exigiendo un
  `document_type_id` válido, así que no puede crear una fila `field` hoy — su
  propia falta de `coalesce` es inofensiva y queda para cuando A6 le cambie
  la firma.
- **TypeScript**: los 8 archivos de §2.6 que consultan la tabla ganaron
  `.eq('kind', 'document')` (o el filtro equivalente) más una guarda
  `!= null` donde el resultado alimenta una estructura que exige
  `document_type_id` no nulo — mismo patrón `!= null` que ya permite
  `eqeqeq` en este repo. Los dos "modelos" que tipan su parámetro como
  `VehicleStateRequirement[]` completo (`configuracion/lib/flow-model.ts`,
  `logistica/lib/flow-explainer-model.ts`) ganaron el mismo filtro puertas
  adentro, porque Supabase-js no angosta el tipo TS a partir de un `.eq()` de
  la query — sus llamantes podían filtrar en SQL, pero el tipo del parámetro
  seguía viendo `string | null` igual. `logistica/lib/state-transition.ts` y
  `logistica/lib/document-progress.ts` no se tocaron: tienen su propio tipo
  local, no importan el tipo generado.
- **Un test existente se tocó, con autorización explícita**: la fixture
  `makeRequirement()` de `configuracion/lib/flow-model.test.ts` devuelve un
  literal tipado como `VehicleStateRequirement` completo; las columnas nuevas
  son parte del `Row` generado y TS exige declararlas. Se agregaron con los
  valores que reproducen el comportamiento de siempre
  (`kind: 'document', field_key: null, min_files: 1, max_files: null,
allowed_mime_types: null`); ninguna aserción cambió.

Verificado en local (`db reset` limpio, `pnpm gen:types`/`typecheck`/`lint`/
`build`/`test` en verde, `gen:sql-snapshot` regenerado, `rbac-smoke --check`
sin diferencias — la sección `state_transition` quedó idéntica porque
`change_vehicle_state()` no se tocó: su `join document_types` ya excluye una
fila `field` del cálculo de documentos faltantes, sin evaluarla todavía).

## 2026-10-01 — A5b de repuestos-y-flujos: `change_vehicle_state` evalúa cantidad, formato y dato

**Problema**: A5a dejó el schema y los lectores tolerantes a una fila
`kind = 'field'`, pero `change_vehicle_state()` seguía sin evaluar nada
distinto de "existe al menos un documento aprobado" — ni cantidad
(`min_files`/`max_files`), ni formato (`allowed_mime_types`), ni datos. Este
paso lo cierra, con tres decisiones que el encargo pedía explícitas y una
corrección de un bug de A5a.

**1. `mime_type`/`storage_path` NULL en `vehicle_documents` (producción tiene
filas así: documentos cargados antes de que `mime_type` se empezara a llenar,
y originales físicos logueados pero nunca digitalizados — la columna siempre
fue nullable, sin CHECK que lo impida).** Decisión: un documento con
`mime_type IS NULL` cuenta como válido para **cualquier** `allowed_mime_types`
— no se excluye por falta de dato, sólo si su mime_type está presente y no
matchea la lista. `storage_path` no participa en el conteo, ni antes ni
ahora. Motivo: "lo que no acepto es que un vehículo que hoy avanza quede
frenado solo por tener documentos viejos sin mime_type" (encargo) — ya hoy
`change_vehicle_state` sólo mira `status = 'approved' and deleted_at is
null`, así que cualquier regla nueva tiene que seguir aceptando esas filas.
Consulta de solo lectura para medir el impacto en producción (en la cabecera
de `20261001160000_vehicle_state_requirement_evaluation.sql`):

```sql
select
  count(*) filter (where mime_type is null)   as aprobados_sin_mime_type,
  count(*) filter (where storage_path is null) as aprobados_sin_archivo
from vehicle_documents
where status = 'approved' and deleted_at is null;
```

**2. `allowed_mime_types = '{}'` (lista vacía).** Se **rechaza** con un CHECK
nuevo (`vehicle_state_requirements_allowed_mime_types_check`), no se
normaliza a NULL en silencio. Una lista vacía sólo puede ser un error de
carga — ningún formato cumpliría jamás ese requisito, dejándolo imposible de
satisfacer para siempre — y el repo prefiere fallar fuerte ante una config
sin sentido antes que adivinar qué quiso decir quien la cargó (mismo
criterio que "no adivinar equivalencias" de `20260912150000`). `NULL` sigue
siendo la forma de decir "lo que acepte el bucket".

**3. Arreglos al trigger `enforce_vehicle_state_requirement_shape()` de
A5a**, encontrados probándolo como `authenticated` en vez de como `postgres`
(que fue como se probó en A5a, y por eso el bug pasó desapercibido):
`authenticated` no tiene `SELECT` sobre `storage.buckets` (RLS habilitado,
cero políticas — ver `docs/rbac/baseline-policies.sql`, sin ninguna
`CREATE POLICY ... ON storage.buckets`), así que un trigger `plain` leía
`v_bucket_mimes = NULL` siempre, y `COALESCE(v_bucket_mimes, ARRAY[]::text[])`
convertía ese "no puedo leer" en "el bucket no acepta nada": un subconjunto
genuinamente válido de `allowed_mime_types` se rechazaba igual. Se pasó el
trigger a `SECURITY DEFINER` (lee la fila real, sin RLS de por medio) y se
sacó el `COALESCE`: bucket sin lista (`NULL`) ahora significa "acepta
cualquiera", no "ninguno".

**4. `_vehicle_field_is_set(p_vehicle_id, field_key)`** — el evaluador de un
requisito `kind = 'field'` (§2.2, §2.3): `SECURITY DEFINER`, filtra
`deleted_at IS NULL` por las dudas (bypasea RLS, mismo patrón que
`vehicle_transport_contact_name()`), clasificado en `trash-readers.ts`
(`filtra`, `['vehicle_transport', 'vehicles']`) y en `MANIFEST_FUNCTIONS`.
**El encargo pedía revocarle `EXECUTE` a `authenticated` "si sólo la llama la
RPC"** — la condición no se cumple: `logistics_chain_summary()` y
`logistics_inbox_facts()` (las dos `SECURITY INVOKER`) también la llaman,
para contar un vehículo bloqueado por dato en sus agregados, y ejecutan con
sus propios privilegios (no heredan los de `change_vehicle_state`). Revocarle
`EXECUTE` a `authenticated` habría roto esas dos vistas con `permission
denied`. Se le concede `EXECUTE` a `authenticated` (se revoca de `anon`),
documentado en el `COMMENT` de la función y acá por si alguien vuelve a
asumir "sólo la RPC la llama".

**Mensaje de rechazo**: para un requisito con la forma de hoy
(`min_files = 1`, sin tope ni formato) sigue siendo byte a byte
`Faltan documentos obligatorios para "X": A, B` — fijado por un test de
sql-parity que lee el `prosrc` congelado, no por una prueba de
comportamiento end-to-end (no existe infraestructura de integración contra
una base viva en este repo; `rbac-smoke --check` cumple ese rol para el caso
sembrado). Los casos nuevos agregan detalle al nombre con esta prioridad
—tope excedido, después formato, después cantidad— y un dato faltante suma
una segunda oración (`Faltan documentos obligatorios para "X": A. Faltan
datos obligatorios: C`) o, si sólo falta un dato, la reemplaza
(`Faltan datos obligatorios para "X": C`).

**Alcance de los lectores SQL que cuentan bloqueos.** De los cuatro de A5a,
sólo dos necesitaban la rama de dato: `logistics_chain_summary.blocked_count`
y `logistics_inbox_facts.is_blocked`. `logistics_document_coverage` no — es
cobertura documental, una métrica que por diseño excluye datos desde A5a (no
es "documentos esperados"). `logistics_document_task_facts` tampoco — es
candidatos a tarea de **Archivos**, y un dato faltante no genera ninguna
tarea de archivo (no hay nada que subir ni revisar). `logistics_inbox_facts`
fusiona la etiqueta del dato faltante a la MISMA columna
`missing_blocking_docs` (no una columna nueva): hoy ningún `missing_blocking_docs`
puede tener un dato mezclado (no existe ninguna fila `kind = 'field'` fuera
de una inserción manual), y cuando A6 permita crearlas de verdad, el único
efecto visible sería el botón "Subir `<nombre>`" de `lib/inbox-buckets.ts`
leyendo mal un nombre de dato como si fuera de documento — una pulida de UI
que se revisa junto con la UI de A6, no antes.

**Espejos TS — alcance real.** `state-transition.ts` (`computeTransitionBlock`)
y `document-progress.ts` ganaron cantidad/formato/dato completos, con tests
unitarios para los cuatro casos (`state-transition.test.ts`,
`document-progress.test.ts`, `vehicle-field-status.test.ts`). De los cuatro
llamantes de `computeTransitionBlock`, tres (`logistics-vehicles-list.ts`,
`entity-vehicle-readiness.ts`, `bulk-transition.ts`) tienen acceso directo a
`vehicle_documents` y pasan `mime_type` real. El cuarto,
`dashboard/queries/admin-operations.ts`, depende de
`logistics_admin_operations_facts()`, que sólo devuelve
`approved_document_type_ids` **distintos** por vehículo (sin `mime_type` ni
cuántos) — se le pasa `mime_type: null` para cada uno, que por la decisión
del punto 1 nunca rechaza de más; sólo podría no detectar un tope excedido o
una cantidad insuficiente, algo que hoy ningún requisito sembrado ejercita.
`flow-model.ts` no se tocó: mostrar un requisito de dato en el inspector de
`/configuracion/flujos` es A6, no A5b (mismo límite que ya fijó A5a).
`configuracion/lib/flow-fields.ts` (catálogo `field_key → label`, nuevo)
reemplaza la lista harcodeada que tenía el test de A5a; el test de paridad
ahora compara contra él de verdad.

**rbac-smoke, mejora sin cambiar el baseline.** La clasificación de
`scripts/rbac-smoke.sql` no tenía ningún bucket para un mensaje
`Faltan datos obligatorios%`: habría caído en `unreachable:other` con
`role_gate_not_reached`, aunque el rol sí se hubiera evaluado (sólo que
después de los documentos). Se agregó el bucket `allowed_missing_data` en
los dos bloques (transición normal e inicial) — no cambia `baseline.csv` hoy
(verificado con `--check`) porque ningún `vehicle_state_requirements`
sembrado es `kind = 'field'`, pero deja listo el día que A6 permita crear
uno.

Verificado en local con `change_vehicle_state` real (vía `psql`, como
`authenticated`, no `postgres`): dato faltante solo, documento + dato
faltando a la vez, cantidad (`0 de 4`), tope (`hay 6, máx. 4`), formato
(`sólo application/pdf`), un documento aprobado con `mime_type` NULL que
sigue contando contra un requisito con formato, FK de naviera borrada que
apaga el dato (`ON DELETE SET NULL`), texto en blanco que cuenta como no
cargado, un documento `uploaded` (no aprobado) que no cuenta, y un vehículo
de la papelera (`_vehicle_field_is_set` da `false` en vez de filtrar un
error). `pnpm gen:types`/`typecheck`/`lint`/`build`/`test` en verde,
`gen:sql-snapshot` regenerado, `rbac-smoke --check` sin diferencias en
`baseline.csv`/`baseline-policies.sql`.

## 2026-10-01 — A5b-fix: `_vehicle_field_is_set` era un oráculo de dato para `authenticated`, y `anon` tenía `EXECUTE` pese al `REVOKE … FROM PUBLIC`

Dos huecos reales que dejó A5b (`20261001160000`), cerrados en una migración
nueva (`20261001170000_vehicle_field_is_set_security_invoker.sql`) **sin
tocar la ya aplicada** — el patrón del repo para corregir una migración que
ya corrió en algún ambiente.

**Hueco 1 — `pg_default_acl` seguía dándole `EXECUTE` a `anon`.** El
encabezado de `20261001160000` decía "Sí se revoca de `anon`", pero nunca
había un `REVOKE ALL … FROM "anon"` explícito en ese archivo — sólo `REVOKE
ALL … FROM PUBLIC`, que no alcanza a un default-ACL que ya apunta a `anon`
directamente (deuda documentada en `docs/PLAN.md`, "`pg_default_acl` sigue
dejando `EXECUTE` a `anon`..."). Se agregó el `REVOKE … FROM anon` explícito
en la migración nueva.

**Hueco 2 — el que de verdad importa.** A diferencia de toda otra función
`SECURITY DEFINER` nueva de A4/A5a/A5b
(`vehicle_transport_contact_name`/`_options`, `set_state_requirement_blocking`,
`remove_state_requirement`, `change_vehicle_state`), que o llaman
`assert_authenticated()` + un chequeo de alcance (`has_permission(...)` o
`can_access_vehicle_logistics()`), o sólo operan sobre una fila que el
llamante ya nombró dentro de una transacción ya autorizada por esas
funciones, `_vehicle_field_is_set(p_vehicle_id, p_field_key)` no tenía
NINGUNO de los dos: `SECURITY DEFINER` (bypasea RLS) + un `p_vehicle_id`
arbitrario sin validar alcance. Con `EXECUTE` para `authenticated`,
cualquier usuario autenticado —incluso uno sin ningún permiso de
logística— podía invocarla directo por RPC para un vehículo cuya logística
no puede leer (`vehicle_transport: leer` exige `has_permission(
'logistics.read.all') OR can_access_vehicle_logistics(vehicle_id)`) y
aprender si, por ejemplo, ese vehículo ya tiene naviera cargada.

**La decisión — `SECURITY INVOKER`, no un chequeo de alcance a mano.** El
encargo pedía preferir pasarla a `SECURITY INVOKER` si los tres llamantes no
cambiaban de resultado, y comprobarlo contra el seed como owner, admin y
asesor — así fue. Verificado localmente (vía `psql`, alternando `ALTER
FUNCTION ... SECURITY DEFINER/INVOKER` sobre la misma base ya sembrada, para
comparar antes/después sin re-sembrar):

- `logistics_chain_summary(true)` y `logistics_inbox_facts(true, ...)`,
  como los cuatro perfiles del seed (`owner`, `admin`, `asesor2`, `asesor3`):
  mismo `md5(string_agg(...))` de la salida completa, DEFINER vs. INVOKER,
  los 4 roles × 2 funciones (8 comparaciones, las 8 idénticas).
- `change_vehicle_state()` con un requisito `kind = 'field'` insertado a
  mano en el destino de una transición real del seed: mismo mensaje byte a
  byte (`Faltan documentos obligatorios para "...": ... . Faltan datos
obligatorios: Naviera`) antes y después.

Por qué no hacía falta un chequeo de alcance a mano: `vehicle_transport`/
`vehicles` YA tienen el chequeo correcto en su propia RLS
(`vehicle_transport: leer` = `has_permission('logistics.read.all') OR
can_access_vehicle_logistics(vehicle_id)`; `vehicles: leer todos
autenticado` = `deleted_at IS NULL`, abierta a cualquier autenticado desde
antes de A5b — no es un hueco nuevo de esta función). Escribir
`assert_authenticated()` + `can_access_vehicle_logistics()` a mano en
plpgsql hubiera sido reimplementar en código una regla que el motor ya
aplica solo en SQL apenas la función deja de bypasear RLS. Por qué los tres
llamantes no pierden nada: `change_vehicle_state()` sigue siendo `SECURITY
DEFINER` (dueño `postgres`) — una función `DEFINER` corre con el rol
EFECTIVO de su dueño durante toda su ejecución, incluidas las funciones
`INVOKER` que llama desde adentro, así que nada cambia ahí (`postgres`
bypasea RLS por ser superusuario). `logistics_chain_summary()`/
`logistics_inbox_facts()` son `SECURITY INVOKER` desde que nacieron (G4/G6)
y arman su conjunto de `vehicle_id` con `logistics_chain_scope()` →
`logistics_vehicles`/`logistics_vehicles_scoped`, cuyo filtro para un
asesor (`created_by = auth.uid()` o lead propio) es un SUBCONJUNTO estricto
de lo que cubre `can_access_vehicle_logistics()` — todo `vehicle_id` que
llega a `_vehicle_field_is_set()` desde esas dos funciones YA pasa la RLS de
`vehicle_transport` por construcción.

**Revisión del resto del rango (20261001130000-20261001160000), pedida en
el encargo.** Ninguna otra función nueva depende sólo de `REVOKE … FROM
PUBLIC` sin alguna de las dos defensas de arriba:
`vehicle_transport_contact_name`/`_options` ya tenían su propio `REVOKE …
FROM "anon"` explícito desde que nacieron (`20261001140000`);
`set_state_requirement_blocking`/`remove_state_requirement`/
`change_vehicle_state` llaman `assert_authenticated()` +
`has_permission(...)`; `enforce_vehicle_state_requirement_shape` es un
trigger — Postgres rechaza invocarla fuera de ese contexto
(`trigger functions can only be called as triggers`), así que el `GRANT` a
`authenticated` no es una superficie real pese a no tener `REVOKE … FROM
anon`; `_vehicle_state_requirement_fields()` no lee ninguna tabla (es un
catálogo fijo vía `VALUES`), misma sensibilidad que `vehicle_states`/
`document_types`, ya legibles por cualquier autenticado.

**Consecuencia en la red de paridad.** `_vehicle_field_is_set` sale de
`test/sql-parity/trash-readers.ts`: esa red (Red 2) está acotada a
funciones `SECURITY DEFINER` por diseño (`trash-readers.sql-parity.test.ts`
falla si una entrada "ya no es DEFINER" — hay que sacarla, no dejarla). El
test de paridad de A5b (`vehicle-state-requirement-evaluation.sql-parity.test.ts`)
ahora fija `securityDefiner === false`. Nueva sonda en
`scripts/leak-guardrails-smoke.sql` (bloque F6): como `anon`, la llamada
falla con `permission denied`; como un asesor sin acceso a la logística de
un vehículo con `transport.carrier` realmente cargado, el resultado es
`false` (no distingue "no cargado" de "no lo puedo ver" — mismo
comportamiento que tendría consultando `vehicle_transport` directo, nunca
un error ni el dato real).

Verificado: `pnpm verify:leaks` (90 OK · 0 FAIL, incluidas las 2 nuevas de
F6), `scripts/rbac-smoke.sh --check` (`baseline.csv`/`baseline-policies.sql`
idénticos — el único `FAIL` que muestra, `perspective_matrix_rpc_matches_role_gate`,
es deuda preexistente sin relación con este fix, confirmada reproduciéndola
contra `8f64a93b` sin ninguno de estos cambios), `pnpm test` (2072 passed · 1
skipped), `pnpm typecheck`/`lint`/`build` en verde, `pnpm gen:sql-snapshot`
regenerado (55 funciones DEFINER de papelera, antes 56 — `_vehicle_field_is_set`
salió de la cuenta).

## 2026-10-01 — El `FAIL` de `rbac-smoke` (admin + `logistics.state_config.write`) era el smoke desactualizado, no un permiso roto

Diagnosticado corriendo `rbac-smoke.sh --check` con `supabase db reset` real
contra `b3b6086d` (A5a), `8f64a93b` (A5b) y el commit del fix de
`_vehicle_field_is_set` (`177850dd`): el mismo `FAIL`
(`perspective_matrix_rpc_matches_role_gate`) y el mismo `MISMATCH`
(`role_gate_drift,admin,logistics.state_config.write,canConfigStates`)
aparecían en los tres — y yendo más atrás con `git show <sha>:docs/rbac/
baseline.csv` (sin reset), en `92b73192` (A3) también, hasta el commit que
creó el archivo (`05811f1b baseline`). Es decir: nada de A3/A4/A5a/A5b ni del
fix de `_vehicle_field_is_set` lo causó — es anterior a toda esa cadena de
trabajo.

**Opción elegida (1 de 3 consideradas): el permiso del admin es deliberado
desde `20260912110000_admin_vehicle_state_config_write.sql`** (ver la entrada
de 2026-09-12 arriba), así que lo que había que corregir era la expectativa
del smoke, no `role_permissions` (opción 2, revertir el permiso — descartada,
hubiera deshecho una decisión de producto ya tomada) ni dejarlo como deuda
documentada sin tocar código (opción 3 — innecesaria, la 1 no tenía costo
real). `scripts/rbac-smoke.sql` transcribía a mano, en tres lugares distintos
(`role_gate_drift` de `ASSERT 1`, la matriz `perspective` de `ASSERT 2`, la
comparación `ASSERT 2b`), un `ROLE_GATE` donde `canConfigStates` era
`'{owner}'` mientras las otras 6 claves de logística ya eran
`'{admin,owner}'` — una transcripción de 2026-08-05 (Fase 3 del RBAC) que
nunca se actualizó cuando `20260912110000` cambió `role_permissions` un mes
después. Detalle completo del diff (4 líneas de `baseline.csv`,
`baseline-policies.sql` idéntico) en `docs/rbac/README.md`, entrada
"2026-10-01 · corrección de `scripts/rbac-smoke.sql`".

**Lo que NO se tocó, a propósito**: ninguna migración, `role_permissions`, ni
el comentario de `ASSERT 2` que congela "cómo resolvía permisos el frontend
ANTES de la Fase 3" para las otras 6 claves — se agregó una excepción
explícita documentando por qué `canConfigStates` sí se actualiza (el permiso
que protege es posterior a esa foto congelada, así que congelarlo al valor
pre-Fase-3 lo hubiera vuelto una foto de un comportamiento que ya no existe
en ningún lado). También se corrigieron, buscando la misma afirmación vieja
(«`logistics.state_config.write`, hoy sólo owner» / «admin entra en solo
lectura»), `src/features/configuracion/README.md`, `docs/logistica-flujo.md`
(dos lugares) y `src/features/logistica/README.md` — todos databan de antes
del 2026-09-12 y nunca se habían corregido. `docs/rbac/02-verificacion-
objetivo.md` (N5) tenía algo más que prosa vieja: su recorrido manual usaba
`logistics.state_config.write` como la única clave que distinguía al Dueño
del admin, y hoy esa clave ya no distingue a nadie (el Dueño sólo conserva en
exclusiva `rbac.role.read`/`rbac.role.write` — verificado contra el seed —,
que son justo las dos que el propio recorrido le otorga al admin en su paso
de preparación). Se marcó como desactualizado con una nota explicando por
qué, en vez de inventar un recorrido nuevo sin poder validarlo contra la UI
real en esta sesión.

**Verificación**: `bash scripts/rbac-smoke.sh` (sin `--check`, para ver el
stdout entero) da `FAIL=0 · ROLE_GATE MISMATCH=0`, las 6 líneas de `assert`
en `PASS`. `pnpm test`, `pnpm typecheck`, `pnpm run lint`, `pnpm build` y
`git status` limpios. `docs/PLAN.md` tenía este mismo pendiente anotado
("actualizar la transcripción del smoke") y se cerró ahí también.

## 2026-10-02 — A6 de repuestos-y-flujos: UI de requisitos de documento y de dato

A5a/A5b dejaron el schema y la evaluación de `change_vehicle_state()` listos
para requisitos `kind = 'field'` y para `min_files`/`max_files`/
`allowed_mime_types`, pero nadie podía crearlos: `add_state_requirement()`
seguía exigiendo `document_type_id` no nulo (la propia A5a lo dejó anotado a
propósito, "eso es A6"). Esta entrada cierra A6: administración completa de
los dos tipos de requisito desde `/configuracion/flujos`, y la ficha del
vehículo anticipando lo que pide la próxima fase.

**`add_state_requirement` cambia de firma (`20261001180000`)**: DROP + CREATE
(nunca `CREATE OR REPLACE` con otra lista de tipos — dejaría una sobrecarga
ambigua), gana `p_kind`/`p_field_key`/`p_min_files`/`p_max_files`/
`p_allowed_mime_types`. Valida con mensajes legibles ANTES de depender del
CHECK/UNIQUE crudo: `kind` inválido, el identificador que exige cada `kind`,
`min_files <= max_files`, `allowed_mime_types` no vacío, y duplicado — por
`document_type_id` o por `field_key` según corresponda (antes sólo
comparaba por `document_type_id`; el `UNIQUE(state_id, field_key)` de A5a no
tenía ningún caller que pudiera dispararlo con un mensaje propio). Audita con
la misma rama `coalesce`/`_vehicle_state_requirement_fields()` que ya tenían
`set_state_requirement_blocking`/`remove_state_requirement` desde A5a.

**`set_state_requirement_shape`, RPC nueva**: edita `min_files`/`max_files`/
`allowed_mime_types` de un requisito `kind = 'document'` ya creado —
reemplazo completo de los tres juntos, no un patch parcial: `NULL` es un
valor de negocio real en los dos últimos ("sin tope"/"lo que acepte el
bucket"), así que no sirve como sentinela de "no tocar". Rechaza editar un
requisito `kind = 'field'` (no tiene forma que editar). **Decisión**: no se
puede editar `kind`, `document_type_id` ni `field_key` de un requisito
existente — para cambiar el tipo o el dato pedido hay que quitar y volver a
crear, misma limitación que ya existía para `document_type_id`.

**Gap real que destapó la verificación en vivo, no el diseño**:
`getFlujosData()` (`configuracion/queries/flujos.ts`) seguía con
`.eq('kind', 'document')` en su query de `vehicle_state_requirements` — un
filtro de A5a (cuando el inspector todavía no sabía mostrar datos) que nadie
sacó al escribir la UI de A6. Sin la columna de datos en el resultado,
`buildFlowModel` nunca veía las filas `field` aunque el trigger y la RPC ya
las crearan: la fase los guardaba en la base pero la pantalla seguía
mostrando "Nada". Se encontró recién al crear un requisito de dato de
verdad con Playwright contra la base local y ver que la card nunca
aparecía — ningún test unitario lo cubría porque todos construían el
`FlowModel` a mano, nunca a través de la query real. Se sacó el filtro (la
función ya no necesita separar por `kind`, `buildFlowModel` resuelve los dos
tipos).

**Alcance que el dueño pidió ampliar sobre el paso original**: dos
decisiones tomadas explícitamente para esta entrada, no implícitas en el
texto de A6 del documento de diseño:

1. **La ficha del vehículo gestiona varios archivos, no sólo los anticipa.**
   Cuando un requisito pide `min_files > 1` o fija un `max_files`
   (`MultiDocumentChecklistRow`, nuevo, hermano de `DocumentChecklistRow` —
   el caso por defecto, `min_files = 1 ∧ max_files = NULL`, sigue en la fila
   de siempre sin tocar), el checklist lista todos los documentos vivos del
   tipo (no sólo "el vigente") y permite agregar hasta el tope, aprobar,
   rechazar y quitar cada uno. La base ya toleraba esto —no hay `UNIQUE`
   sobre `(vehicle_id, document_type_id)` en `vehicle_documents`, el
   comentario de la tabla dice explícito "un mismo tipo puede recargarse
   tras un rechazo y se conserva el historial de intentos"— así que no hizo
   falta ninguna migración para esto, sólo la UI.
2. **Infraestructura de Playwright nueva, committeada.** El repo no tenía
   ninguna (`playwright` sólo era devDependency de
   `scripts/verify-appraisal-report.ts`, que empaqueta componentes
   aislados con esbuild, sin pasar por `pnpm dev`). Se agregó
   `@playwright/test` (misma versión `1.62.1` que la ya instalada),
   `playwright.config.ts` (`workers: 1` a propósito: el spec escribe
   estado real en la base local de este dev, no corre dentro de un
   `BEGIN … ROLLBACK` como `rbac-smoke.sh`), `e2e/auth.setup.ts` (login
   real por UI como `owner@importadora.bo` / `password123` — las
   credenciales fijas del seed local, con la misma guardia de "nunca
   contra algo que no sea 127.0.0.1/localhost" que ya usa
   `rbac-smoke.sh`), y `e2e/fixtures/db.ts` (una fase y un vehículo de
   prueba por `psql` dentro del contenedor —no hay `psql` en el PATH de
   este entorno, sólo en el contenedor que levanta `supabase start`—,
   aislados de la cadena real y con cleanup en `afterAll`).

**Dos descubrimientos del propio formulario de login y del modal de
Transporte, no de A6**: ninguno de los dos asocia su `<label>` con el
`<input>` (sin `htmlFor`, sin envolverlo) — `getByLabel` de Playwright no
los encuentra. El spec usa `getByPlaceholder` para el login y
`select[name="carrier_company_id"]` para la Naviera. No se tocó ninguno de
los dos componentes: no es un bug de accesibilidad que A6 haya introducido,
y arreglarlo es una entrada aparte si alguna vez importa para un lector de
pantalla real.

**Corrección (2026-10-02, causa probada): el `FAIL` de `WEB` era real y era del
entorno, no del repo.** Esta entrada lo atribuía a `pg_default_acl`; una
corrección posterior lo dio por no reproducible («90 OK · 0 FAIL en tres
commits»). Las dos veces se midió con una CLI distinta sin saberlo. La causa
es la **versión de la CLI de Supabase que hace el `db reset`**: antes de aplicar
las migraciones, `db reset` hace un bootstrap propio que deja el default ACL de
`postgres` en `public` distinto según la versión. Sobre la misma base, con la
misma imagen de Postgres (`17.6.1.121`) y las mismas migraciones:

| CLI que hizo el `db reset`                          | default ACL de tablas (`postgres`, `public`) | `anon` `SELECT` sobre `vehicles` | `verify:leaks`          |
| --------------------------------------------------- | -------------------------------------------- | -------------------------------- | ----------------------- |
| `supabase` instalada (`2.109.1`, la de `gen:types`) | `anon=Dxtm`                                  | no                               | 101 OK · 0 FAIL         |
| `pnpm dlx supabase@2.117.0`                         | `anon=arwdDxtm` (y `anon=X` en funciones)    | **sí** (`anon=arwdm` por tabla)  | 100 OK · 1 FAIL (`WEB`) |

Se alternó entre las dos sobre el mismo stack (reset con 2.117.0 → contaminado;
reset con 2.109.1 → sano), así que lo único que cambia es la CLI. La imagen no
influye (probadas `.121`, `.143`, `.159` y `.165` con 2.117.0: todas
contaminadas). Con `anon` sin privilegios de tabla, el `SELECT` del assert falla
por permisos y pasa; con ellos, la RLS devuelve 0 filas sin error y el assert lo
toma por lectura. `pnpm dlx supabase` sin versión resuelve la última, y
`README.md` lo pedía así: por eso el entorno de cada sesión dependía de cuándo
se había hecho el último `reset`. **El mismo cambio movía 441 filas de
`rbac-smoke`** contra la baseline commiteada (ver la entrada de B1). Desde esta
corrección, `scripts/env-guard.sql` aborta ambos scripts con «entorno
contaminado: …» si la base salió de un bootstrap así, y `README.md` pide la CLI
instalada.

**Verificación**: `supabase db reset` limpio; `pnpm gen:types`,
`pnpm gen:sql-snapshot` (mismo digest antes/después de A6, sin residuo),
`pnpm typecheck`, `pnpm run lint`, `pnpm build` y `pnpm test`
(166 archivos · 2106 tests) en 0 errores. `bash scripts/rbac-smoke.sh` (sin
`--check`) da `FAIL=0 · ROLE_GATE MISMATCH=0`, `baseline-policies.sql`
idéntico al commiteado (confirmado con `--check`: A6 no cambia ninguna
policy) — el único diff de `baseline.csv` es el ruido de `pg_default_acl`
ya descripto, no se commiteó. `pnpm test:e2e` (`e2e/flujos-requisitos.spec.ts`)
corrido en vivo contra la base local, dos veces consecutivas, las dos en
verde: crea «Naviera» (dato, bloqueante) y «DUI, PDF, 2 a 4» (documento,
bloqueante) en una fase de prueba; la ficha del vehículo muestra
"Se pide en «fase» · PDF · 0 de 2-4"; `StateChanger` bloquea el destino con
`title="Falta: DUI, Naviera"`; tras cargar la Naviera en «Transporte» y
subir+aprobar 2 PDFs de DUI por «Historial de documentos», el destino se
habilita y el vehículo avanza. Cleanup de la fixture verificado por SQL
directo tras cada corrida (cero filas `E2E A6%`/`E2E-A6%` residuales).

## 2026-10-02 — A7 de repuestos-y-flujos (base y espejo): roles adicionales en el flujo de vehículos

Base de §4.2 de `docs/repuestos-y-flujos.md`: un rol RBAC aditivo puede
habilitar transiciones del flujo de vehículos. El inspector por transición
que las edita es **A7b** y no entra acá.

**Qué se hizo (`20261002100000` + `20261002110000`)**: las dos tablas puente
de la Fase 6 del RBAC con sus nombres (`vehicle_state_allowed_roles`,
`vehicle_state_transition_allowed_roles`; FK a `roles` `ON DELETE RESTRICT`,
sólo roles no-sistema por trigger, sin backfill); `set_vehicle_state_allowed_roles`
y `set_vehicle_transition_roles` (gate `logistics.state_config.write` +
`rbac_role_is_dominated_by_me` sobre cada rol que se agrega o se quita);
precuenta en `rbac_delete_role`; rama aditiva en `change_vehicle_state`
(misma firma). Precedencia, la de siempre: si la transición tiene lista
propia mandan sus filas, si no las de la fase destino. El servidor mira los
roles REALES de `auth.uid()`; la perspectiva no llega a la base.

### 📣 Cambio visible: «Cambiar estado» pasa a ofrecer lo que el RPC acepta

`resolveStateTargets` (`vehiculos/lib/state-targets.ts`) pasa a la regla real
del RPC: owner/admin siempre; si no, el rol base en
`coalesce(transición.allowed_roles, fase.allowed_roles)`; si no, un rol
adicional concedido. Hasta acá miraba sólo `vehicle_states.allowed_roles` del
destino, ignoraba la lista de la transición y la exención de owner/admin, y
trataba `'{}'` como «cualquiera» cuando la base lo trata como «nadie salvo
owner/admin». **Nada cambia en lo que la base decide**; cambia lo que la UI
ofrece. Contra el seed, 14 pares (arista, rol de sistema):

- **El asesor deja de ver 13 destinos que el RPC ya le rechazaba** — 9 porque
  la fase destino tiene `allowed_roles = '{}'` (las fases logísticas) y 4
  porque la transición trae su lista propia `{owner,admin}` aunque la fase
  incluya al asesor (las tres que entran a «En patio» y «Pago parcial →
  Reservado»). Hoy el asesor los veía, hacía clic y recibía «Tu rol no tiene
  permiso para esta transición».
- **El admin empieza a ver 1 destino que el RPC ya le aceptaba**: «En proceso
  de entrega → Entregado» (fase y transición `{owner}`; el admin está exento
  en el RPC). ⚠ El diseño (§4.2) y el encargo hablaban de «el único cambio
  visible» como el del asesor; no es así: la regla real incluye la exención
  de owner/admin, así que el admin gana este destino. Es la misma dirección
  (la UI deja de mentir sobre lo que el servidor hace), pero es un cambio que
  un admin va a notar.

**Producción puede tener más**: las fases creadas desde la pantalla después
del 2026-09-22 (`update_vehicle_state` admite `allowed_roles`;
`add_vehicle_state_transition` crea transiciones que heredan) pueden tener
listas distintas del seed, incluido `'{}'`. La cabecera de `20261002110000`
trae una **consulta de solo lectura** que lista, para la base donde se corra,
cada par (arista, rol de sistema) que cambia de visibilidad y en qué
sentido. Correrla antes de desplegar el frontend.

El test que lo fija se escribió **antes** de cambiar el espejo:
`vehiculos/lib/state-targets.baseline.test.ts` arma el catálogo con la
sección nueva `state_catalog` de `rbac-smoke` y exige que `resolveStateTargets`
reproduzca ASSERT 4 (`state_transition`) caso por caso para owner, admin y
asesor. Contra el espejo viejo daba exactamente esas 14 discrepancias
(13 del asesor, 1 del admin); con el nuevo, 0.

### Decisiones

- **Sin política de escritura en las tablas puente** (desvío de §5.1, que
  anota `rls:…(all)` para la clave). Una `FOR ALL` por
  `logistics.state_config.write` dejaría insertar concesiones por PostgREST
  sin la regla de dominancia, que §4.2 exige para escribirlas. Las tablas son
  de lectura abierta (`SELECT` para `authenticated`, como `vehicle_states`) y
  la RPC es la única puerta, además auditada — mismo criterio que las cuatro
  tablas del RBAC. `MANIFEST_TABLE_POLICIES` y el bloque F7 de
  `verify:leaks` fijan que no aparezca una puerta lateral.
- **Dominancia sobre lo que cambia**, no sobre lo que queda: si no, quien no
  domina un rol ya concedido no podría tocar nada más de esa fase. Dar y
  quitar tienen mensajes propios (`No podés darle a «X»…` / `No podés quitarle
a «X»…`), con las claves que faltan, `42501`. El enum `allowed_roles` de la
  transición **no** pasa por dominancia: es la misma columna que
  `update_vehicle_state()` ya expone en la fase sin ese chequeo, y sus únicos
  valores con efecto son de sistema (owner/admin exentos; `advisor` no tiene
  permisos, lo domina cualquiera).
- **Filas puente en una transición sin lista propia se rechazan** (`22023`):
  con `allowed_roles` NULL manda la fase, así que no tendrían efecto y la
  pantalla mentiría. «Usar la regla de la fase» = `allowed_roles` NULL y sin
  filas.
- **Un rol de sistema lo rechaza el trigger** (`23514`), no la RPC: la misma
  frase sale por la RPC o por un INSERT directo como `postgres`. Si quien
  concede no domina ese rol de sistema (un admin con `owner`), sale antes la
  dominancia — también legible, también `42501`.
- **`rbac_delete_role` cuenta antes de borrar** y nombra cada fase y
  transición donde el rol está concedido (`P0001`, como el chequeo de
  personas asignadas, que sigue yendo primero). Antes habría salido el
  `23503` crudo de la FK.
- **Auditoría**: `transition_updated` es valor nuevo de `log_action`, en su
  propia migración (55P04); la concesión por fase sale como `state_updated`
  con `extra_roles`. Llevan nombres, no uuids (el historial no hace joins), y
  repetir la misma regla no audita. `flow-history.tsx` pinta las listas
  separadas por coma (`String([])` daba una píldora vacía).
- **«Qué roles tengo» para el espejo** sale de `getRoleSubjects()`
  (`auth/lib/role-subjects.ts`), la misma fuente que
  `getEffectivePermissions()`: los roles reales (`my_role_context().is_assigned`)
  y, si se simula, la perspectiva como una persona que sólo tuviera ese rol.
  Se **intersectan**: la perspectiva sólo esconde destinos, nunca muestra uno
  que el servidor le rechazaría a quien mira (un asesor que domina un rol con
  concesiones, pero no lo tiene, no las ve al simularlo).
- `logistics.state_config.write` suma `fn:set_vehicle_state_allowed_roles,
fn:set_vehicle_transition_roles` a su `enforced_at` (metadatos del
  catálogo, idempotente, mismo tipo de `UPDATE` que A1).

### Comportamiento preservado y cómo se probó

Con las tablas puente vacías la matriz (transición × actor) de
`change_vehicle_state` es la de antes **con el mensaje completo y el
SQLSTATE**: `test/sql-parity/state-transition-matrix-probe.ts` la mide en
cada `gen:sql-snapshot` y `vehicle-transition-roles.sql-parity.test.ts` la
compara contra una foto tomada de la base de `2ccefdf9` tras `supabase db
reset`, antes de escribir la migración (`state-transition-matrix.pre-a7.json`,
184 casos, no se regenera). `rbac-smoke --check` tras aplicar: 0 líneas de
`state_transition` en el diff.

Los casos nuevos, con las RPC reales, en `vehicle-transition-roles-probe.ts`
(`BEGIN … ROLLBACK`): sin concesión, rechazo de siempre; concedido en la
transición, mueve; otro asesor sin el rol, no; concedido sólo en la fase con
transición de lista propia, no; transición sin lista, usa la fase (`'{}'` →
no; concedido en la fase → sí); dominancia al dar y al quitar; rol de
sistema por RPC y por INSERT directo; borrar un rol concedido; sin la clave;
escritura directa; auditoría e idempotencia; volver a la regla de la fase.
En vivo, `e2e/roles-adicionales.spec.ts`: como `asesor1` con un rol aditivo,
`/vehiculos/usa/[id]` no ofrece el destino; tras concederlo con la RPC (como
el dueño), lo ofrece y el vehículo se mueve.

**Verificación**: `supabase db reset` limpio; `pnpm gen:types`,
`pnpm typecheck`, `pnpm run lint`, `pnpm build` en 0 errores / 0 warnings;
`pnpm test` verde; `pnpm gen:sql-snapshot` regenerado;
`bash scripts/rbac-smoke.sh`: `FAIL=0 · ROLE_GATE MISMATCH=0`, baseline
nueva con fila en el historial de `docs/rbac/README.md`; `pnpm verify:leaks`:
`93 OK · 0 FAIL` (los 3 nuevos, F7, verificados también en negativo: con un
GRANT inyectado dentro de una transacción, los tres dan FAIL).

## 2026-10-02 — A7b de repuestos-y-flujos: el inspector muestra y edita la regla de roles por transición

Cierra A7 (§4.2 de `docs/repuestos-y-flujos.md`; hallazgo en §13). La base y las
dos RPC ya estaban (`c74e0ef8`); esto es la pantalla. **No hay migración**:
`gen:types` y `gen:sql-snapshot` salen sin diff, y `rbac-smoke --check` contra
el seed recién reseteado da idéntico al baseline.

**La pantalla muestra la regla, no la reimplementa.** `lib/flow-role-rules.ts`
es el espejo de lectura de `passesRoleGate()` (`vehiculos`): lo que ese espejo
evalúa para un sujeto, acá se describe sin sujeto. Por cada transición que
entra a la fase, el inspector dice (a) «Siempre pueden: Dueño y admin» —en
todas, sin condicional: una lista `{owner}` no excluye al admin y `{}` es
«nadie más»—, (b) quién manda, **lista propia** o **regla de la fase**, y (c)
asesores y roles adicionales concedidos _donde manda la regla_ (las filas de la
transición si tiene lista propia, las de la fase si no).

**La casilla «Los asesores también pueden» de la fase se reemplazó**, no se
retocó: no tenía efecto en las transiciones con lista propia (todas las
sembradas) y decir «Esta opción se usa cuando la transición no define una regla
más específica» no alcanzaba para que alguien lo notara. Ahora hay un bloque
«Regla de la fase» que dice **en cuántas entradas manda hoy** (y cuenta la
entrada inicial de una fase inicial, donde no hay transición) y que las de lista
propia no la miran; si no manda en ninguna, dice que cambiarla no afecta a nadie.
Asesor y roles adicionales de la fase se editan juntos, con un borrador y
«Guardar».

### Decisiones

- **Un solo editor para fase y transición** (`role-rule-editor.tsx`): asesores
  sí/no + roles adicionales, borrador local, nada se escribe hasta «Guardar»,
  «Guardar» deshabilitado si no cambió nada. Sólo se tocan las claves del enum
  que importan: se agrega o se quita `advisor` y el resto de la lista (`owner`,
  `admin`) se conserva tal cual, para no auditar un cambio que no es cambio.
- **Una transición que hoy sigue la fase pasa a tener lista propia al
  guardar** (la RPC rechaza filas puente sin lista propia, `22023`), y el editor
  lo dice antes. La lista inicial es la efectiva (la de la fase), con el asesor
  ajustado.
- **Roles no ofrecidos / deshabilitados.** Los de sistema no se ofrecen (el
  trigger los rechaza; dueño y admin ya pueden siempre y el asesor es su
  casilla). Un rol que quien edita no domina aparece deshabilitado con el
  motivo (los permisos que le faltan, por nombre); si ya estaba concedido
  sigue marcado y **viaja al guardar** — la RPC reemplaza el conjunto
  completo y sin eso se lo estaría quitando sin dominancia. La dominancia sale
  de `my_role_context().is_selectable` (la misma que calcula la base, con los
  permisos reales); el motivo nombra lo que falta en `getEffectivePermissions()`
  (la regla de lint prohíbe `my_permissions()` directo): bajo una perspectiva
  puede nombrar de más, nunca de menos, y un rol no dominado tiene siempre al
  menos uno. «Usar la regla de la fase» se deshabilita si quitaría un rol así.
- **Avisos antes de guardar, en dos capas**: en vivo en el editor y un diálogo
  de confirmación («Guardar igual»). Un aviso por transición que, tras el
  cambio, sólo deja pasar a dueño y admin, otro por cada entrada que sigue la
  fase si se cierra la fase, y otro si la fase queda sin ninguna entrada
  abierta. **Sólo cuenta lo que cambia**: algo que ya era sólo de dueño y admin
  y sigue siéndolo no avisa.
- **Volver a «usar la regla de la fase»** cuenta antes de confirmar qué pasa
  con el asesor (pasa a poder / deja de poder / sigue igual), qué roles de la
  transición dejan de poder, cuáles de la fase empiezan a valer y si queda sólo
  dueño y admin (`revertImpact`).
- **La fase se guarda con dos RPC, no una** (`setStateRoleRule`): los roles
  adicionales (`set_vehicle_state_allowed_roles`) y, sólo si cambió el asesor,
  `update_vehicle_state` con el bloqueo optimista. No hay RPC que haga las dos
  cosas en una transacción y no se creó una sólo para esto; se llama primero la
  que puede rechazar por dominancia (el fallo común no deja nada a medias) y,
  si la segunda falla, el mensaje dice qué quedó guardado.
- **Historial en frases**: las filas `transition_updated` y `state_updated`
  con `extra_roles` se leen ««Encargado de repuestos» ahora puede mover un
  vehículo de «Grúa → Patio»» (`describeRuleAudit`, sobre los nombres que el
  jsonb ya guarda — sin joins), en vez del diff crudo; `allowed_roles` del resto
  de las filas sale como «Dueño, Admin, Asesor», no `owner, admin, advisor`.
- **Sin `logistics.state_config.write` todo es lectura**: la regla efectiva se
  ve igual (explica por qué un asesor no puede mover un vehículo), sin botones
  ni casillas.
- **Teléfono (390 px)**: las casillas miden ≥ 44 px de alto, no hay scroll
  horizontal (medido en Playwright) y el editor se usa de punta a punta.

### Cómo se probó

- Unitarios (`lib/flow-role-rules.test.ts`): precedencia lista propia / fase,
  `{}` no es «cualquiera», entrada inicial, avisos (cierra una transición,
  cierra la fase, no repite lo que ya estaba cerrado), impacto de volver a la
  regla de la fase, frases del historial.
- Componente: `role-rule-section.test.tsx` (qué manda, roles no ofrecidos y
  deshabilitados con motivo, rol no dominado concedido viaja al guardar,
  solo lectura, avisos en vivo), `flow-history.test.tsx`,
  `flujos-screen.test.tsx` (el diálogo cuenta qué cambia **antes** de llamar a
  la acción; cancelar no escribe).
- En vivo, `e2e/flujos-roles-ui.spec.ts`: **como owner se concede un rol
  adicional desde la pantalla**, queda en el historial con rol y transición por
  nombre, y un asesor con ese rol mueve el vehículo desde
  `/vehiculos/usa/[id]`; cerrar una transición avisa antes de guardar y volver a
  la regla de la fase cuenta qué cambia; a 390 px se edita y no desborda.
  `pnpm test:e2e`: 6/6 (con A6 y los dos de A7 de antes).

**Verificación**: `supabase db reset` limpio; `pnpm typecheck`, `pnpm run
lint`, `pnpm build` en 0 errores / 0 warnings; `pnpm test` verde (2176);
`bash scripts/rbac-smoke.sh --check`: `FAIL=0 · ROLE_GATE MISMATCH=0`,
baseline.csv y baseline-policies.sql idénticos; `pnpm verify:leaks`: `93 OK ·
0 FAIL`. (Un primer `--check` sin reset dio diff de filas de residuo —
`audit_logs`, `notifications`, `visited_items`, `storage.objects`— de las
corridas e2e previas sobre la misma base, no de catálogo; contra el seed
reseteado, idéntico.)

## 2026-10-02 — `XCell`: núcleo en `ui/`, sin features, con un solo slot para el ⚙

Repuestos va a usar la misma celda numérica que el cotizador, y importarla de
`cotizaciones` arrastraría `QuoteDefaultModal` (que sólo sabe escribir
`app_settings` y `quote_formula_versions`). Se extrajo el núcleo a
`src/components/ui/x-cell.tsx`; `cotizaciones/components/x-cell.tsx` quedó como
envoltorio con el mismo nombre y las mismas props (menos `decimals`), y los
archivos de los wizards no cambiaron.

Lo que hay que respetar:

- **El núcleo no importa `@/features/*`.** Recibe `live` y `settingsSlot` por
  props; el ⚙ (`XCellSettingsButton` + su modal) lo monta quien usa la celda. No
  hay regla de ESLint que lo haga cumplir (comprobado en este paso: un import de
  `@/features/live/...` dentro del núcleo pasa `eslint` con 0 errores), así que
  hoy lo sostiene la revisión.
- **Un solo `settingsSlot`, no dos.** El diseño (§9.4) nombraba también un
  `formulaSettingsSlot?`, pero la celda sólo tiene un ⚙: el valor secundario
  usa el mismo y lo resuelve el envoltorio. Se agrega otro el día que haya dos.
- **El slot sólo se muestra con la celda habilitada y sin editar**, igual que
  el ⚙ de antes; el modal vive dentro del slot, no al final de la celda (usa
  portal, no cambia el layout).
- **`decimals` rige sólo el formato `usd`** (principal y secundario); por
  defecto 0, que es el `fmtUsd` de siempre. `pct` y `raw` no cambian.

## 2026-10-02 — B1 de repuestos-y-flujos: la sección entra por clave y los catálogos son cinco tablas con seis RPC genéricas

**Respuestas del dueño que entran con este paso** (anotadas en
`docs/repuestos-y-flujos.md` §14): el cliente del proyecto es un dato propio con
vínculo opcional a un lead (#1, lo usa B3); las claves `parts.cost.*` se siembran
**sólo en `owner`**, el admin no recibe nada por migración y se le dan después
desde la matriz (#2, lo usa B7); «Entregado» lo pueden marcar dueño y admin,
como ya permite la base desde A7a (no hay nada que cambiar).

**Qué quedó** (`20261002120000` + `20261002130000`): `src/features/repuestos/`,
el grupo `(repuestos)` con layout/sidebar/nav móvil, cinco catálogos
(`part_conditions`, `part_transport_modes`, `part_types`,
`part_origin_countries`, `part_document_types`) **sin ningún valor** —los carga
el dueño desde `/repuestos/catalogos` en cada ambiente—, las claves
`parts.project.read` y `parts.catalog.write` (concedidas a `owner` y `admin` por
`roles.key`, con el trigger del guardián deshabilitado alrededor del `INSERT`,
como `20260912110000`) y `/repuestos` con su estado vacío.

Lo que hay que respetar:

1. **La sección entra por clave, no por rol.** El layout hace
   `getEffectivePermissions().has('parts.project.read')` y `notFound()` si falta;
   no hay `getPerspective().role` en ningún lado, a diferencia de `(logistica)`.
   El ítem «Repuestos» de la nav principal (`NAV`, sección propia) lleva
   `permission: 'parts.project.read'`: es **el primer ítem que usa
   `NavItem.permission`**. El diseño lo ponía en B4; entró acá porque sin él la
   sección no tiene entrada.
2. **La nav de `(repuestos)` baja permisos, no grupos.** Los items llevan su
   ícono como componente y no pueden cruzar de Server a Client Component;
   `PartsNavList` (cliente) importa `PARTS_NAV` y filtra por los permisos que le
   llegan como strings. Esto lo destapó el e2e (el layout daba un error 500 al
   primer render con acceso); los tests de unidad no lo ven.
3. **Seis RPC genéricas, no treinta.** Las cinco tablas son idénticas, así que
   `create_/update_/set_..._active/swap_.../delete_parts_catalog_entry` y
   `get_parts_catalog_reference_counts` reciben `p_catalog` y lo resuelven contra
   una **lista cerrada** (`_parts_catalog_meta`) antes de tocar SQL dinámico:
   nada que mande el cliente llega a un identificador. `PARTS_CATALOGS` en
   TypeScript es su espejo y `parts-catalogs.sql-parity.test.ts` los compara (ya
   atrapó una divergencia de título durante este paso).
4. **Borrar cuenta referencias leyendo `pg_constraint`**, no una lista a mano
   (toda FK de una columna hacia la tabla del catálogo, con cualquier
   `ON DELETE`, contando también filas con borrado suave). Cuando B2/B3/B6 sumen
   `part_items.condition_id`, `part_state_requirements.document_type_id`, etc., el
   borrado se frena **solo** y con mensaje legible, sin tocar la función. Es el
   patrón de `delete_document_type`, sin su lista fija. Desactivar es la baja que
   no rompe nada y es reversible.
5. **Nombre único sin distinguir mayúsculas ni espacios** (índice sobre
   `lower(btrim(name))`): «Usado» y «usado » son el mismo valor. Las RPC
   chequean antes y atrapan `unique_violation` por si dos personas crean a la vez;
   nadie ve el `23505` crudo.
6. **Dos puertas de escritura, como `document_types`**: políticas RLS por
   `parts.catalog.write` (lo que dice `enforced_at`) y las RPC. Una escritura
   directa por PostgREST pasa la RLS pero no deja auditoría; la UI usa siempre las
   RPC. `parts_catalog_created|updated|deleted` son `log_action` genéricos (uno
   por verbo, no por catálogo; en su propia migración por el `55P04`).
7. **`enforced_at` dice sólo lo que hoy se hace cumplir** (los `select` de los
   cinco catálogos para `parts.project.read`). Cada paso siguiente (B3, B6…)
   suma su tabla al texto en su propia migración.
8. **El sidebar no enlaza todavía a `/configuracion/flujos` ni a
   `/configuracion/cotizacion`**: no hay a dónde llevar (la pestaña de repuestos
   es B2; el cotizador, B9) y esa página sigue siendo sólo de admin/owner. El
   estado vacío sí manda a `/configuracion/flujos?flujo=repuestos`, pero sólo a
   quien `getPartsPermissions().canConfigureFlow` deja entrar hoy (admin/owner con
   `logistics.state_config.write`); a los demás les dice quién lo hace en vez de un 404. B2 cambia esa línea a `flows.parts.write`.
9. **El cajón móvil trae el enlace «Panel»**; el de logística no (en escritorio
   vive en la cabecera de la sidebar). No se tocó logística: queda anotado como
   hallazgo colateral.

**No protegidas por el guardián**: `parts.project.read` y `parts.catalog.write`
no entran al arreglo de claves protegidas (B2 lo extiende con
`flows.parts.write`, según §5.4). Si algún día ningún rol las conserva, nadie
puede volver a otorgarlas (regla de dominancia): vale para toda clave y el
arreglo deja preparada la extensión; no se amplió acá porque el pedido de B1 no
lo incluía.

### El `FAIL` de `WEB` de `verify:leaks` y el ruido de `rbac-smoke`: no eran de B1 — causa probada, entorno corregido

Al cerrar B1, `verify:leaks` daba 1 FAIL (`WEB`) y `rbac-smoke --check` 441 filas
de diferencia contra la baseline commiteada. Se bisecó con `supabase db reset`
real: `HEAD` limpio (`872733e1`) daba lo mismo, y no hay diferencias en
`supabase/`, `scripts/` ni `test/` entre `c74e0ef8` (A7, que había reportado 0
FAIL) y `HEAD`. Un paso posterior (ver la corrección de la entrada de A6, arriba)
probó la causa: **la versión de la CLI que hace el `db reset`** (2.117+ por
`pnpm dlx supabase` vs la instalada, 2.109.1). Con un stack nuevo de verdad
(`supabase stop --no-backup`, `supabase start`, `supabase db reset`, todo con la
CLI instalada) y el árbol de B1: `verify:leaks` **101 OK · 0 FAIL** y
`rbac-smoke --check` **sin diferencias**, `FAIL=0 · ROLE_GATE MISMATCH=0`.

La baseline de `rbac-smoke` que entró en B1 se había armado fusionando a mano
(corrida en `HEAD` limpio + corrida con B1, sólo la diferencia entre las dos,
aplicada a la commiteada). Contra el stack sano **es idéntica byte a byte** a lo
que el smoke produce: la fusión no introdujo ninguna diferencia, no hizo falta
regenerarla.

Lo que hay que respetar de acá en adelante:

- **Usar siempre la CLI instalada** (`supabase …`, la misma que usa `gen:types`),
  no `pnpm dlx supabase`. Si alguna vez hay que cambiar de versión, la baseline y
  el assert `WEB` se vuelven a medir contra un stack nuevo, no se «explican».
- `scripts/env-guard.sql` corre antes de `rbac-smoke.sh` y de
  `leak-guardrails-smoke.sh` y aborta (exit 2) si el default ACL de `postgres` en
  `public` o los privilegios de tabla de `anon` no son los que dejan las
  migraciones sobre un bootstrap sano. Probado en los dos sentidos sobre el
  mismo stack: tras un reset con 2.117.0 ambos abortan con el mensaje; tras uno
  con 2.109.1 ambos miden.
- `rbac-smoke.sh` apuntaba por defecto al puerto `54322` (el del proyecto vecino,
  `coramo`) y sólo funcionaba porque sin `psql` en el `PATH` caía a `docker exec`;
  ahora es `54342`, como `leak-guardrails-smoke.sh`.
- La infraestructura: un `db reset` desde un worktree comparte el stack local
  (`supabase_db_ip`) y lo rompe para el árbol principal; para bisecar se hace
  checkout en el árbol principal. `supabase/.temp/` está en `.gitignore`: un
  worktree no lo trae y la CLI usa pines por defecto.

**Verificación**: ver el mensaje del commit.

## 2026-10-02 — B2a de repuestos-y-flujos: la base del flujo de repuestos (cuatro tablas, once RPC gemelas y `flows.parts.write`)

Base de §1.1, §2, §4.3, §5.1 y §5.4 de `docs/repuestos-y-flujos.md`. **La
pantalla (selector en `/configuracion/flujos`, gate por clave, capacidades en
`flow-model`) es B2b y no entra**: hoy nada de `src/` llama a estas RPC.

**Qué quedó** (`20261002140000`, sin valor nuevo de `log_action`): `part_states`,
`part_state_transitions`, `part_state_requirements` (documento y dato desde el
día uno, con la forma de A5a/A5b) y `part_state_allowed_roles`, **sin ninguna
fila** (producción no recibe fases, transiciones ni requisitos; los carga el
dueño desde la UI). Once RPC `*_part_state*` con la misma firma y los mismos
SQLSTATE que las de vehículos. La clave `flows.parts.write` (módulo «Flujos»),
concedida a `owner` y `admin` por `roles.key` con `ON CONFLICT DO NOTHING` y el
trigger del guardián deshabilitado alrededor del `INSERT`, y agregada al arreglo
de claves protegidas de A1: quitársela al último rol que la tiene falla, por la
RPC (`rbac_set_role_permissions`, mensaje amable) y por el `CONSTRAINT TRIGGER`
si se saltea. Es la clave que abre `fn:*` y `rls:*` de §5.1; `enforced_at` dice
sólo lo que hoy la hace cumplir.

### Decisiones

1. **Una fase con transiciones o requisitos no se borra: da un mensaje legible.**
   `delete_vehicle_state` cascadea transiciones y requisitos (y la pantalla
   cuenta cuántos se van antes de confirmar). `delete_part_state` **no**: las FK
   son `RESTRICT` y la RPC cuenta antes de borrar y lo dice — `No se puede borrar
«X»: tiene 2 transición(es) y 1 requisito(s). Quitalos primero, o jubilá la
fase en su lugar…` (`23514`, nombrando sólo lo que hay). Es el patrón de
   `rbac_delete_role` con las concesiones y el mismo SQLSTATE que el «fase en
   uso» de vehículos. Un `DELETE` directo por la API sale por el `23503` de la
   FK en vez de llevarse la configuración puesta. La fase inicial tampoco se
   borra. **Es una lectura del pedido, no del diseño** (§1.1 sólo dice «mismo
   contrato»): si se prefiere cascada, es cambiar las tres FK a `CASCADE` y
   quitar el bloque de conteo de `delete_part_state`. **Revertida en B2b** (ver
   la entrada siguiente): se prefirió la cascada. Lo que B2b tiene que
   respetar: el diálogo de borrar una fase de repuestos **no puede decir «se
   van N transiciones»** — tiene que ofrecer borrar sólo cuando no hay ninguna
   y, si no, decir cuántas hay y que se quitan primero (o jubilar). Los roles
   concedidos (`part_state_allowed_roles`) sí se van en cascada: son la regla
   propia de la fase, y sus nombres quedan en la fila de auditoría. Cuando B3
   cree `part_items`, `delete_part_state` suma «ítems en la fase» e historial
   **antes** del chequeo de la inicial, como `delete_vehicle_state`.
2. **El catálogo de datos evaluables de repuestos nace vacío.** Forma:
   `_part_state_requirement_fields()` devuelve `(field_key, label)` — idéntica a
   `_vehicle_state_requirement_fields()` — y su espejo es `PART_FLOW_FIELDS` en
   `configuracion/lib/flow-fields.ts` (con `flowFieldLabel` sirviendo a los dos
   flujos: los prefijos no se pisan, `transport.*`/`vehicle.*` frente a
   `item.*`/`project.*`, y un test lo exige). **Por qué vacío y no con las claves
   que §6.2 ya fija:** §2.3 dice que cada clave tiene «una fuente concreta y su
   evaluador», y `_part_item_field_is_set()` necesita `part_items`, que nace en
   B3. Con las `item.*` en el catálogo, B2b dejaría a la UI crear «el proveedor es
   obligatorio» sobre una fase y, el día que B3 llegue, esa fase empezaría a
   frenar ítems de golpe — justo lo que §11.3 ordena evitar (los lectores
   toleran, la base evalúa, **recién después** la UI permite crearlo). Con el
   catálogo vacío el trigger rechaza todo requisito de dato (`23514`) y la RPC
   `add_part_state_requirement` también, con el mismo mensaje; los de documento
   funcionan desde hoy. Vehículos hizo el orden inverso en A5a (catálogo lleno,
   evaluador en A5b) porque ahí la UI venía después del evaluador (A6); en
   repuestos la UI (B2b) viene **antes** del evaluador (B3). **B3 llena el
   catálogo** —las claves `item.*` de §2.3— **y crea `_part_item_field_is_set()`
   en la misma migración**, agregando las filas a `PART_FLOW_FIELDS`; el test de
   paridad compara las dos listas por pares `(clave, etiqueta)` y no necesita
   cambios. `project.vehicle_arrived` entra con B5 y `project.client_paid` con B7.
3. **`part_state_allowed_roles` se escribe sólo por RPC, sin política de
   escritura** (desvío de A7a; §5.1 estaba desactualizado y quedó corregido). Una
   política por `flows.parts.write` dejaría insertar concesiones por PostgREST sin
   la regla de dominancia. La tabla es de lectura abierta y `set_part_state_allowed_roles`
   es la única puerta: dominancia (`rbac_role_is_dominated_by_me`) sobre lo que
   cambia, `42501` con las claves que faltan, sin escribir nada; idempotente (sin
   cambios no audita); audita `state_updated` con `extra_roles` por nombre.
   **Acepta cualquier rol, también los de sistema** (§4.3): no hay enum que lo
   cubra, así que no hay trigger de «sólo no-sistema». Sin filas = cualquiera con
   `parts.item.advance`; con filas = además uno de esos roles (la evaluación es de
   B3). `verify:leaks` F9 y `MANIFEST_TABLE_POLICIES` fijan que no aparezca una
   puerta lateral.
4. **Las transiciones de repuestos son sólo alta y baja**: sin lista de roles
   propia (§4.3) no hay nada que editar, así que no hay política de `UPDATE` ni
   `GRANT UPDATE` para `authenticated`.
5. **Mismos verbos de `log_action`, distinto `target_table`** (`part_states`,
   `part_state_transitions`, `part_state_requirements`): precedente de
   `parts_catalog_*` en B1. Consecuencia para B2b: `getFlujosAudit()` filtra sólo
   por acción, así que una vez que la UI cree fases de repuestos el historial del
   flujo de vehículos las mostraría mezcladas. **B2b tiene que acotar cada
   historial por `target_table`**; no se toca acá para dejar la UI de vehículos
   exactamente como está. `/actividad` ya las rotula (`Fase de repuestos`,
   `Transición de fase de repuestos`, `Requisito de fase de repuestos`).
6. **`rbac_delete_role` cuenta también las concesiones de repuestos.**
   `part_state_allowed_roles.role_id` es `ON DELETE RESTRICT`; sin el bloque,
   borrar un rol concedido saldría con el `23503` crudo — lo que A7a cerró para
   vehículos. Mismo cuerpo que A7a más un bloque: `El rol "X" puede mover
repuestos en el flujo (Fase): quitale esas concesiones antes de borrarlo.`
   (`P0001`). El mensaje de vehículos no cambia (lo fija la sonda de A7).
7. **`part_state_requirements.document_type_id` → `part_document_types` con
   `RESTRICT`**, y el borrado de un tipo de documento de repuestos se frena solo,
   con mensaje legible, **sin tocar `delete_parts_catalog_entry`** (B1 cuenta toda
   FK desde `pg_constraint`): lo confirma la sonda (`está en uso (1 referencia(s))`).
8. **Lecciones aplicadas**: el trigger de forma es `SECURITY DEFINER` (lee
   `storage.buckets`, A5b) y trata un bucket sin lista como «acepta cualquiera»;
   toda tabla y función nueva con `REVOKE` explícito a `anon` y, a `authenticated`,
   sólo lo que usa (`SELECT/INSERT/UPDATE/DELETE` en tres tablas, `SELECT` en la
   cuarta); toda política `TO authenticated`; las funciones nuevas no nombran
   tablas de la papelera en su cuerpo (la Red 2 las trataría como lectoras: el
   texto de contexto va en la cabecera de la migración, que no es un cuerpo). Los
   dos helpers (catálogo y trigger) no son ejecutables por `authenticated`
   (§11.2); lo probó la sonda: un `authenticated` con la clave inserta un
   requisito válido igual, porque Postgres no revisa `EXECUTE` al disparar un
   trigger.

### Paridad con vehículos: por comportamiento, no por texto

`test/sql-parity/part-flow-config-probe.ts` (en `gen:sql-snapshot`, dentro de un
`BEGIN … ROLLBACK`, como la de A7) corre **cada caso contra la RPC de vehículos y
contra su gemela**, con el mismo actor y fixtures gemelos: **58 pares**, todos con
el mismo SQLSTATE. Fija por nombre los cuatro casos del pedido —duplicado
(`23505` en alta, edición, transición y requisito), conflicto de orden (entonces `40001`,
hoy `PT409`, en `update` y `reorder`), sin
permiso (`42501` en cada una de las once RPC) y fase en uso (`23514`)— además de
la firma, que tiene que ser idéntica argumento por argumento
(`flow-config-twins.sql-parity.test.ts`). Un cuerpo que diga `errcode = '23505'`
puede no llegar nunca a esa rama; la sonda sí lo ve.

Las **cuatro divergencias son a propósito y están nombradas, con las dos salidas
a la vista**; una quinta es un bug: borrar con transiciones o requisitos
(vehículos cascadea; repuestos `23514`), un rol de sistema como concesión
(vehículos `23514` por trigger; repuestos lo acepta), `allowed_roles` en el patch
de la fase (vehículos lo edita; repuestos no tiene esa columna, `22023`) y un
requisito de dato (vehículos acepta uno de su catálogo; el de repuestos nace
vacío, `23514`). Lo sólo-repuestos: el borrado con un solo tipo de dependencia,
las FK frente a un `DELETE` crudo, las escrituras directas por la API, la
auditoría de cada verbo (11 filas, `target_table` de repuestos, repetir el mismo
conjunto de roles no audita) y el guardián de la clave.

### Comportamiento preservado y cómo se probó

Los tests de vehículos y la sección `state_transition` quedan sin cambios:
**ningún archivo de test existente se modificó** (sólo se agregaron dos), las
sondas congeladas de A7 (`stateTransitionMatrixProbe`, `vehicleTransitionRolesProbe`)
son idénticas a las de `HEAD` en el snapshot regenerado, y la baseline de
`rbac-smoke` tiene **0 líneas de diff** en `state_transition` (184) y en
`state_catalog`. Una fase de repuestos creada por RPC no aparece en ninguna
lectura de vehículos (tablas separadas, §1.2): ningún lector de `vehicle_states`
cambia.

### Qué heredan B2b y B3

- **B2b**: acotar cada historial por `target_table` (5); el diálogo de borrar una
  fase de repuestos no cascadea (1); el selector pasa las acciones de uno u otro
  flujo (misma firma, lo fija el test); `getPartsPermissions().canConfigureFlow`
  pasa de «admin/owner con `logistics.state_config.write`» a `flows.parts.write`;
  los enlaces del sidebar de `(repuestos)` a `/configuracion/flujos?flujo=repuestos`.
- **B3**: llenar el catálogo y crear `_part_item_field_is_set()` juntos (2);
  `delete_part_state` suma ítems e historial (1); `change_part_item_state(s)`
  evalúa roles con `part_state_allowed_roles` (3) y `parts.item.advance`; las
  FK a raíces de la papelera (`TRASH_FOREIGN_KEYS`).

**Verificación**: `supabase db reset` limpio con la CLI instalada (2.109.1) desde
el árbol principal; `pnpm gen:types`, `pnpm typecheck`, `pnpm run lint`
(0 errores / 0 warnings), `pnpm build`; `pnpm test` verde (2407 tests; el único
skip es el de regenerar el golden de plantillas, por diseño) con 162 tests nuevos;
`pnpm gen:sql-snapshot` regenerado; `bash scripts/rbac-smoke.sh`: `FAIL=0 ·
ROLE_GATE MISMATCH=0`, baseline nueva con fila en el historial de
`docs/rbac/README.md` y `--check` idéntico después; `pnpm verify:leaks`:
`111 OK · 0 FAIL` (los 10 nuevos, F9, verificados también en negativo: con GRANTs
y políticas inyectadas dentro de una transacción, 7 de los 10 dan `FAIL` y los
tres que miden controles positivos o el gate de la RPC siguen en `PASS`, como
corresponde). Reaplicar la siembra de la clave deja los mismos conteos (15 / 28).

## 2026-10-02 — B2b de repuestos-y-flujos: la pantalla del flujo de repuestos (selector, gate por clave, capacidades) y la cascada de `delete_part_state`

La parte de UI de B2 (§1.1, §1.3, §4.3, §5.3 de `docs/repuestos-y-flujos.md`).
`/configuracion/flujos` gobierna ahora a vehículos **y** a repuestos
(`?flujo=repuestos`), entra por clave, y `flow-model` recibe la tabla de
capacidades por flujo. Antes, un ajuste de base que el diálogo de borrar
necesitaba.

### Decisiones

1. **`delete_part_state` cascadea, como `delete_vehicle_state` (revierte la
   decisión 1 de B2a).** Migración `20261002150000`: las tres FK que apuntaban a
   `part_states` con `RESTRICT` (las dos de `part_state_transitions`, la de
   `part_state_requirements.state_id`) pasan a `CASCADE` —`part_state_allowed_roles`
   ya lo era—, y la RPC deja de contar y rechazar: cuenta lo que se va y lo deja
   en la auditoría **antes** del `DELETE` (`transitions_removed`,
   `requirements_removed`, `extra_roles` por nombre). **Por qué**: el diálogo de
   la pantalla cuenta lo que se va y borra, igual que en vehículos; quien arma las
   doce fases del Excel y se equivoca de una no tiene por qué quitar sus
   transiciones una por una antes. Consecuencia buena: un `DELETE` directo por la
   API (la RLS lo permite con la clave) se comporta igual en los dos flujos.
   **`part_state_requirements.document_type_id` sigue `RESTRICT`**: un tipo de
   documento en uso se frena solo (B1). **«Sigue rechazando si hay ítems en la
   fase»**: hoy no puede haberlos —`part_items` nace en B3—, así que no hay nada que
   rechazar ni nada que escribir; cuando B3 cree `part_items` y su historial,
   `delete_part_state` suma ahí el rechazo (antes del chequeo de la inicial) y las
   FK de esas tablas hacia `part_states` nacen `RESTRICT`: un ítem nunca se va en
   cascada con su fase. **La sonda de paridad** (`part-flow-config-probe.ts`) lo
   refleja: «borrar con dos transiciones y un requisito» deja de ser una
   _divergencia_ (quedan tres) y pasa a ser un **gemelo** —`deleteState/withConfig`
   y `deleteState/rawWithConfig` (el `DELETE` directo)—, y un caso `cascade`
   borra de verdad una fase gemela en cada flujo y mide que se fue con sus
   transiciones, su requisito y su rol concedido, y que la auditoría dice 2 y 1.
   «Fase con ítems» no tiene gemelo todavía y queda en `vehiclesOnly`, para que B3
   lo convierta en un par.
2. **Las filas de repuestos se adaptan a la forma de las de vehículos, no se
   duplican las pantallas** (`configuracion/lib/part-flow-data.ts`). Alternativa
   descartada: un tipo `FlowState` genérico en `buildFlowModel`, los componentes
   y los tests; toca decenas de firmas y los tests de vehículos. Las columnas que
   sólo tienen sentido para vehículos van con un valor neutro y **ninguna sección
   que las muestre se renderiza** (`FLOW_CAPABILITIES`); `allowed_roles = null` en
   la transición dice «sin lista propia, manda la fase», que es lo que es (§4.3).
   Lo que se paga: `FlowStateVM.vehicles` guarda también los ítems de repuestos
   (hoy siempre 0), anotado en el modelo.
3. **Capacidades por flujo en una sola tabla** (`FLOW_CAPABILITIES` en
   `flow-model.ts`): logística, demora, vitrina, portal, «cuenta como llegada»,
   regla de roles (`'vehicle'` | `'phase'`), datos evaluables (el catálogo de
   cada flujo), dónde vive el catálogo de documentos y el sustantivo (vehículo /
   repuesto). Nadie compara `kind` a mano. `buildFlowChecks` corre «umbral» sólo
   en vehículos. **`arrivalMarker` está en la tabla pero no tiene sección que la
   consuma**: es de B5 (la marca «cuenta como llegada»); está para que el test
   fije que repuestos no la tiene y para que B5 sólo agregue la sección.
4. **El gate (§5.3) es por clave, y está en un módulo puro** (`lib/flow-access.ts`).
   _Edita_ cada pestaña quien tiene su clave; _ve_ una pestaña quien la edita y,
   además, dueño y admin aunque no la tengan (solo lectura: la configuración del
   flujo es lo que explica por qué algo está trabado, la razón del cambio de A1).
   _Entra_ quien ve alguna. **Un `?flujo=` que no puede ver cae a la pestaña que sí
   puede ver** —vehículos antes que repuestos—: ni 404 ni pantalla vacía; `notFound()`
   sólo si no ve ninguna. El rol sale de `getPerspective()` y las claves de
   `getEffectivePermissions()` (ya intersectada con la perspectiva): **un cambio
   chico de comportamiento en vehículos** —bajo una perspectiva simulada de
   asesor, el dueño seguía viendo la pantalla en solo lectura porque el gate
   usaba su rol real; ahora recibe el 404 que recibiría un asesor, como el resto
   de la app—.
5. **Roles en repuestos (§4.3): sólo por fase, sin exención, y la pantalla avisa
   «nadie puede mover hasta acá».** `PartRoleRuleSection` reusa el
   `RoleRuleEditor` de A7b —sin casilla de asesor, con los roles de sistema
   (`includeSystemRoles`)— y no ofrece lista por transición ni «usar la regla de
   la fase». **El aviso se calcula por persona, no por rol**: una fase restringida
   a roles queda sin nadie cuando _ninguna persona activa que tiene
   `parts.item.advance`_ tiene alguno de esos roles (`user_roles ⋈ role_permissions`,
   de lectura abierta; las personas bloqueadas no cuentan). Por rol sería
   incorrecto: una persona con «Encargado» (sin la clave) más «Asesor» (con ella)
   sí puede mover. Se muestra siempre que la regla guardada deja la fase sin
   nadie, y en el editor y en un diálogo de confirmación antes de guardar (se
   puede guardar igual: es un aviso, la base no lo impide). Es informativo: lo
   que de verdad decide es `change_part_item_state` (B3). Con `advanceHolders`
   ausente no se inventa ningún aviso.
6. **Cada historial se acota por `target_table`** (el pendiente que B2a dejó):
   `getFlujosAudit(flujo)` filtra por `FLUJOS_AUDIT_TABLES[flujo]` —vehículos:
   `vehicle_states`, `vehicle_state_transitions`, `vehicle_state_requirements`,
   `document_types`; repuestos: sus tres—. Lo comprueba el e2e: tras armar las
   fases, el historial de vehículos no menciona ninguna.
7. **«Qué pide para entrar» en repuestos ofrece sólo documento** mientras
   `PART_FLOW_FIELDS` esté vacío (sin selector Documento/Dato), no ofrece
   «Renombrar» el tipo —el catálogo de repuestos se edita en `/repuestos/catalogos`
   con `parts.catalog.write`, otra clave—, y el botón «Catálogo de documentos» es un
   enlace allí (sólo si la persona tiene `parts.project.read`; si no, no se muestra
   en vez de llevar a un 404). Cuando no hay tipos activos que pedir, la sección lo
   dice y apunta a Catálogos.
8. **Acciones propias, con la misma firma** (`actions/part-state-actions.ts`):
   las once RPC, gate `flows.parts.write`. `FlujosActions` tiene ahora opcionales
   las que sólo existen en vehículos (`onSetTransitionRoles` y las del catálogo de
   documentos); la pantalla las llama con un `missingAction` que dice por qué en
   vez de callar. `setPartStateRoles` rechaza `allowedRoles` en vez de ignorarlo.
9. **Enlaces**: `getPartsPermissions().canConfigureFlow` pasa de «admin/owner con
   `logistics.state_config.write`» a `flows.parts.write`, y la sidebar de
   `(repuestos)` suma «Flujo de fases» → `/configuracion/flujos?flujo=repuestos`,
   visible sólo con esa clave (el primer ítem de la sidebar que apunta fuera de la
   sección; no se enciende nunca).
10. **Lo único visible en la pestaña de vehículos**: el diálogo de borrar una fase
    decía «transiciónes» (error de plural de siempre) y «requisitos de documento»
    aunque hubiera de dato; ahora dice «Con ella se van 2 transiciones y 1
    requisito.» (`stateCascade`, puro, con tests). Ningún test de la pestaña de
    vehículos se tocó.

### Verificación

`supabase db reset` limpio con la CLI instalada (2.109.1) desde el árbol
principal; `pnpm gen:sql-snapshot` regenerado; `pnpm typecheck`, `pnpm run lint`
(0 errores / 0 warnings) y `pnpm build` en verde; `pnpm test` verde (2456 tests, el
único skip es el de regenerar el golden de plantillas). Los 12 tests de e2e pasan
(Playwright contra el stack local): los tres nuevos de `e2e/repuestos-flujo.spec.ts`
—las doce fases con sus veinte transiciones armadas desde la UI, un rol aditivo con
sólo `flows.parts.write`, y borrar una fase viendo «3 transiciones» antes de
confirmar— más los de A6, A7b y B1, sin cambios. `bash scripts/rbac-smoke.sh
--check` con `FAIL=0 · ROLE_GATE MISMATCH=0` y `baseline.csv` /
`baseline-policies.sql` **idénticos** (el paso no cambia políticas ni catálogo: sólo
FK y el cuerpo de una función); `pnpm verify:leaks`: `111 OK · 0 FAIL`.

**Una nota de proceso**: una corrida de `rbac-smoke` sobre una base con residuo
(los e2e y una fase `fase repuestos` que no creó ningún spec) dio diferencias en
las líneas `residue` y `rls_sweep` de la baseline —conteos de `audit_logs`,
`part_states` y `vehicle_state_transitions`, no de políticas—. No es una
regresión: tras `supabase db reset` el `--check` da cero diferencias. Por eso
`rbac-smoke --check` se corre sobre una base recién reseteada.

## 2026-10-02 — «anon cerrado»: una red estática sobre las migraciones, y una auditoría de lo ya aplicado

**Problema**: `verify:leaks` y `rbac-smoke` miden `anon` en el stack **local**,
y allí `anon` no recibe privilegios por defecto (`anon=Dxtm`: sólo el residuo
`TRUNCATE/REFERENCES/TRIGGER`). Un `REVOKE … FROM anon` olvidado no se nota en
esa base, pero en un proyecto alojado de Supabase `anon` **sí** recibe
privilegios y `EXECUTE` por `ALTER DEFAULT PRIVILEGES` (`pg_default_acl`), como
hacía la CLI 2.117. La red local dejó de poder detectar ese olvido; hace falta
una que no dependa del entorno. Y un `REVOKE … FROM PUBLIC` **no** alcanza:
`anon` es un rol con grant propio, no hereda de PUBLIC lo que le dieron aparte.

**La regla** (desde `20261002160000`, la migración correctiva), por archivo:

- cada `CREATE TABLE` en `public` tiene después, en el **mismo archivo**, un
  `REVOKE ALL … FROM anon`;
- cada `CREATE FUNCTION/PROCEDURE` en `public`, salvo las que devuelven
  `trigger`, también (misma firma: nombre y aridad);
- **un `CREATE OR REPLACE` repite su `REVOKE`.** Postgres conserva las ACL al
  reemplazar, pero la red no ve la migración original, y fue justo ahí donde se
  coló el hueco: las cuatro RPC de `20261001150000` sólo hicieron `REVOKE …
FROM PUBLIC`;
- **nada de `DO` dinámico para revocar** (`execute format('REVOKE …')`):
  correcto al ejecutarse, ilegible estáticamente. B1/B2a lo usaban; ahora el
  analizador lo rechaza como indecidible;
- cada `CREATE POLICY` declara `TO` explícito y no nombra `public` ni `anon`.
  Única excepción, por **nombre exacto + tabla + `RESTRICTIVE`** (no un
  patrón): `vehicle_transport: vehículo fuera de la papelera`. Una `RESTRICTIVE`
  sólo resta filas a todos —`anon` incluido— y `TO PUBLIC` es lo correcto ahí;
  `trash-policies.sql-parity` fija su texto. Vive en
  `RESTRICTIVE_PUBLIC_EXCEPTIONS` (`test/sql-parity/anon-grants.ts`) con su
  motivo, y un test falla si deja de existir en las migraciones.
- un `GRANT … TO anon|PUBLIC` posterior sobre el mismo objeto reabre el hueco y
  también falla; un `REVOKE` parcial (`REVOKE SELECT …`) no cuenta: se usa
  `ALL`.

**El analizador no puede dar falsos verdes** (`test/sql-parity/anon-grants.ts`,
con `anon-grants.test.ts`): tokeniza (comentarios, literales, `$$`) en vez de
buscar con regex en el texto, y todo lo que no sabe decidir —bloque `DO` con
DDL/permisos, sobrecarga ambigua por aridad, comilla sin cerrar, `REVOKE` que
no entiende y nombra `anon`— se devuelve como violación con su motivo, no se
ignora. Se prueba **en negativo** con migraciones falsas en
`test/sql-parity/fixtures/anon-grants/`, nunca en `supabase/migrations/`.
**Alcance**: migraciones desde `FIRST_GUARDED` (`20261002160000`). Lo anterior
es historia aplicada y no se edita; su estado real lo mira la auditoría.

**La migración correctiva** (`20261002160000_anon_revoke_static_closure.sql`)
hace `REVOKE ALL … FROM PUBLIC` y `FROM anon`, estáticos y con firma completa,
sobre las 27 funciones que la primera corrida de la red marcó (las 17 de B1/B2a
más `rbac_*`, las `logistics_*`, `change_vehicle_state`…). No toca
`authenticated` ni `service_role` (tienen su GRANT explícito; verificado en
`proacl`). Se cruzó antes con lo que el sitio público llama como `anon`
(`registrar_evento`, `solicitar_asesor`, `portal_*`, y `get_registration_open`
de la lista blanca de `rbac-smoke`): **ninguna coincide.** `rbac-smoke` ganó
siete sondas `anon_rpc` (50–56) para las que aún no tenían.

**Lo que dejó a la vista la auditoría local** (sin arreglar, fuera de alcance):
en la base local `anon` ejecuta ~25 funciones `SECURITY DEFINER` de `public`
**por el EXECUTE de PUBLIC** que nunca se revocó (`create_vehicle_state`,
`delete_event`, `delete_task`, `delete_vehicle_document`,
`rename_document_type`…, más los `can_see_*`). La lista blanca de `verify:leaks`
sólo cubre 13 + 9, así que no las ve; probablemente se frenan por dentro con
`assert_authenticated()`, pero «probablemente» es lo que `rbac-smoke` quiso
evitar con `expect_no_grant`. **Resuelto en la entrada siguiente** (36 funciones, medidas de verdad).

**`scripts/auditoria-anon-produccion.sql`** es el complemento sobre lo ya
aplicado: una sola `SELECT` de sólo lectura sobre el catálogo, para que el dueño
la corra **una vez** en el editor SQL de producción. Ordenada por urgencia:
tablas con privilegio de `anon` y sin RLS o con política abierta primero;
luego funciones `SECURITY DEFINER`, vistas, funciones invoker y de trigger,
políticas `TO public`, y `pg_default_acl`. Lista **siempre** las cuatro de
`20261001150000` —abiertas o no— para saber si producción las tuvo abiertas
antes de desplegar la corrección. Hay que correrla **antes** de aplicar
`20261002160000` si se quiere esa respuesta.

## 2026-10-02 — «anon cerrado», segunda parte: 36 funciones `SECURITY DEFINER` de `public` seguían ejecutables por PUBLIC

**Problema**: la auditoría local de la entrada anterior mostró que `anon` ejecutaba
36 funciones `SECURITY DEFINER` de `public`, por el `EXECUTE` de PUBLIC que
Postgres concede al crear toda función y que nadie revocó (`20260803180000`
cerró el esquema entero, pero lo creado después sin su `REVOKE` quedó abierto).
`verify:leaks` y `rbac-smoke` sólo vigilaban listas escritas a mano, así que no
las veían. «Probablemente se frenan por dentro» no es una medida; se llamaron de
verdad como `anon` (rol `anon`, `request.jwt.claims = {"role":"anon"}`, en una
subtransacción con `ROLLBACK`, con ids reales del seed y un testigo del dato
antes/después):

| Grupo                       | Funciones                                                                                                                                                                                                                                                                                                                                                | Primera barrera que encuentra `anon`                                                                                              | Resultado de la llamada real                                 |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **14 mutadoras**            | `delete_event`, `delete_task`, `delete_chat_message`, `delete_vehicle_document`, `delete_vehicle_expense`, `reassign_task`, `create_document_type`, `rename_document_type`, `set_document_type_active`, `swap_document_type_sort_order`, `create_vehicle_state`, `add_vehicle_state_transition`, `remove_vehicle_state_transition`, `update_visited_ttl` | `assert_authenticated()` (la primera línea del cuerpo); detrás hay `assert_not_blocked()` y `has_permission(…)` o `get_my_role()` | `42501 No autenticado.` — el testigo no cambia en ninguna    |
| **5 helpers con dato**      | `can_see_quote_directly`, `can_see_vehicle_directly`, `can_see_event_directly`, `is_standalone_task`, `reply_target_in_conversation`                                                                                                                                                                                                                     | **ninguna**                                                                                                                       | devuelven `true` a `anon`                                    |
| **6 helpers sin dato**      | `can_access_event`, `can_access_task`, `can_see_task_directly`, `is_chat_conversation_creator`, `is_chat_member`, `can_see_lead_directly`                                                                                                                                                                                                                | ninguna explícita; comparan con `auth.uid()` (NULL)                                                                               | `false` (`NULL` la de leads)                                 |
| **11 funciones de trigger** | `chat_touch_ficha_messages`, `enforce_final_quote_edit`, `lead_origins_guard`, `log_quote_revision`, `rbac_*` (5), `web_advisor_queue_sync`, `web_contact_confirm_on_follow_up`                                                                                                                                                                          | no se llaman directo                                                                                                              | `0A000` («trigger functions can only be called as triggers») |

**Lo peor que había**: ninguna función sin barrera **modifica** datos. Las cinco
sin barrera que **devuelven** datos dan un bit de existencia sobre un uuid
(¿existe esta cotización/este vehículo fuera de la papelera?, ¿es público este
evento?, ¿nació esta tarea en el chat?, ¿pertenece este mensaje a esta
conversación?): no listan ni escriben nada y exigen conocer el uuid. Y las 14
mutadoras dependían de **una sola línea**: un `CREATE OR REPLACE` que perdiera
`assert_authenticated()` habría dejado `delete_event` o `create_vehicle_state`
abiertas a cualquiera con la clave `anon` del bundle público. Nada de eso es un
incidente, pero es el patrón exacto del 2026-08-03.

**La migración** `20261002170000_anon_revoke_definer_public_execute.sql` cierra
**las 36**, haya barrera o no: `REVOKE ALL … FROM PUBLIC` y `FROM anon`
estáticos y con firma completa, más un `GRANT` explícito a `authenticated` y
`service_role`. Esos grants ya estaban en cada una (`proacl` local); se repiten
para que el hotfix no dependa de que producción los tenga. Se verificó antes
que revocar PUBLIC no rompe nada: ninguna política que aplique a `anon` ni
vista de `web` las llama (`pg_depend`; `events_agenda` usa una pero es
`security_invoker` y `anon` no la lee), y los triggers no comprueban `EXECUTE`
al dispararse. **Hotfix autónomo**: las 36 existen en `origin/main` con la firma
que usa la migración (las más tardías nacen en `20260915110000`); no toca nada
posterior. Salvedad honesta: el `origin/main` local no se pudo refrescar
(`git fetch` sin credenciales en esta sesión) y está en `015e6cab`, del
2026-09-23; la comprobación es contra ese ref.

**Fuera de la lista del sitio público**: `get_registration_open` (el login la
llama como `anon`). Las RPC del sitio —`registrar_evento`, `solicitar_asesor`,
`portal_*`— viven en el esquema `web`, no en `public`.

**Lo que falta cerrar y no se tocó** (fuera de alcance: no son `DEFINER`): 11
funciones `SECURITY INVOKER` ejecutables por `anon` por PUBLIC
(`create_chat_conversation`, `mark_visited`, `web_slugify`…) y 5 triggers
invoker. Corren con los permisos de `anon`, que no tiene grants de tabla, así
que lo que puedan tocar lo frena el ACL de las tablas; quedan listadas en la
auditoría de producción (urgencia 4 y 5).

**Las redes**:

- `verify:leaks` F10: genérico, mira el **catálogo** y no una lista — `anon` no
  ejecuta ninguna `SECURITY DEFINER` de `public` fuera de
  `v_public_site = {get_registration_open}`; `get_registration_open` sigue
  abierta; y `authenticated`/`service_role` siguen ejecutando las 25 RPC/helpers.
  Verificado en rojo antes de la migración (`113 OK · 1 FAIL`, con las 36
  nombradas) y en verde después (`114 OK · 0 FAIL`).
- `rbac-smoke` `anon_rpc`: 25 sondas nuevas (57–81), una por función no-trigger,
  todas `expect_no_grant`. Antes de la migración habrían salido `denied` las 14
  mutadoras y `executed` los 11 helpers.
- `scripts/auditoria-anon-produccion.sql`: las 36 van **arriba** (urgencia 0,
  mutadoras → helpers → triggers), cerradas o no. Correrlo en producción
  **antes** de aplicar la migración dice cuáles estuvieron abiertas.

**Regla que sale de esto**: la red estática de la entrada anterior mira lo que
se escribe de ahora en adelante; esta mira lo ya aplicado. Una función
`SECURITY DEFINER` nueva en `public` nace sin `EXECUTE` para `anon` (REVOKE de
PUBLIC **y** de `anon`, estático) o `verify:leaks` F10 falla.

## 2026-10-02 — Un fallo de la RPC de permisos o roles ya no se lee como «sin permisos»

**Problema** (causa probada en el diagnóstico previo): `getEffectivePermissions()`
y `getRoleContext()` hacían `const { data } = await supabase.rpc(...)` y
`data ?? []`. Un 502 de `my_effective_permissions` o `my_role_context` dejaba
`data` en `null` y se volvía un conjunto vacío **sin ningún registro**: el dueño
veía «Solo lectura», o un 404 en las rutas que se cierran por clave
(`/repuestos`, `/configuracion/flujos`).

**Decisión**: un helper único, `readWithRetry()` (`src/lib/supabase/read-retry.ts`):
registra cada intento fallido (`[supabase-read]`, con estado y código), reintenta
**una vez** ante 502/503/504 o error de red (`status: 0` en supabase-js) y, si
sigue fallando —o si el error no es transitorio—, lanza `SupabaseReadError`. El
error boundary (`app/error.tsx` + un `error.tsx` por route group con chrome,
`components/layout/route-error.tsx`) lo muestra con «Reintentar»
(`unstable_retry`, que vuelve a pedir al servidor).

**Qué no se hizo, a propósito**: ningún reintento global en `fetch`. Las RPC de
permisos son `STABLE` y de sólo lectura; reintentar un POST que escribe no es
seguro. El reintento va por llamada, sólo donde se pide.

**El mismo patrón, en el mismo alcance (`src/features/auth/lib/`, `src/lib/`)**:

- `getCurrentProfile()` — **corregido**: un fallo de `auth.getUser()` o de
  `profiles` devolvía `null`, y `requireProfile()` lo leía como «sin sesión» y
  redirigía a `/auth/login`; el proxy devuelve a `/dashboard` a quien ya tiene
  sesión, así que un 502 sostenido podía armar un bucle de redirecciones.
  Sigue siendo `null` lo que es de verdad `null`: un 4xx de auth y el `PGRST116`
  de `.single()` sin fila.
- `getPerspective()` — **sin cambio**: su `profile?.role ?? 'advisor'` sólo cae
  al fallback si no hay perfil, y ahora «no hay perfil» ya no incluye «falló la
  lectura» (lanza antes). Idem `getRoleSubjects()` y `getDisplayRole()`, que
  consumen las dos fuentes de arriba.
- `src/lib/supabase/session.ts` (el proxy) — **no se tocó**: `getUser()` con
  error se lee como «sin usuario» y redirige a `/auth/login`. Es el mismo
  patrón, pero es el gate: cambiar si falla abierto o cerrado, y lanzar en un
  proxy (que no tiene error boundary), es una decisión aparte.
- `src/lib/visited-queries.ts` — ya registra el error; degrada a «sin historial»,
  que no es un permiso.

**El mismo patrón, fuera de ese alcance, sin tocar** (se reporta, no se
arregla acá): `can_access_vehicle_logistics` (4 sitios en `vehiculos` y
`logistica`: un error se lee como `false` y esconde la sección de logística del
vehículo sin registro); `rbac_permission_admin_count` (`equipo.ts`, `roles.ts`:
`adminCount ?? 0` alimenta el guardián anti-bloqueo de la UI); y las lecturas de
`roles`/`role_permissions`/`permissions`/tablas puente de `flujos-roles.ts` y
`roles.ts`, que usan `?? []`.

## 2026-10-02 — B3a de repuestos-y-flujos: proyectos, ítems, historial y notas (la parte de datos de B3)

La mitad de datos de B3 (§3.4, §5.1, §6.1–§6.3, §6.7, §7, §12 de
`docs/repuestos-y-flujos.md`). **B3b** —`change_part_item_state(s)`,
`_part_item_field_is_set` y el catálogo de campos— queda para el paso siguiente.

**Qué quedó** (`20261002180000` + `20261002190000`): `part_projects`,
`part_items`, `part_item_state_history` y `part_item_notes`, **sin ninguna fila**
(producción no recibe nada por migración); su RLS por clave; las claves
`parts.project.write` y `parts.item.advance` (owner y admin, por `roles.key`, con
`ON CONFLICT DO NOTHING`); `parts_contact_options` y `parts_contact_names`;
`delete_part_project`; una guarda de trigger; `part_projects.vehicle_id` clasificada
`queda` en `TRASH_FOREIGN_KEYS`; y una sonda de comportamiento nueva
(`test/sql-parity/part-projects-probe.ts`) con su test.

### Quién ve `client_phone` (lo que pidió anotar)

**Cualquiera con `parts.project.read`.** Hoy son owner y admin; mañana, cualquier
rol aditivo —también sobre asesor— al que se le dé esa clave. Es la decisión #1
del §14 (respondida por el dueño): el cliente es un dato **propio** del proyecto
(`client_name` obligatorio, `client_phone` opcional) con un vínculo opcional a un
lead (`lead_id`, `ON DELETE SET NULL`), y **la protección de teléfono por asesor
de `leads` no se aplica a ese dato**. La descripción de la clave en la matriz de
`/configuracion/roles` lo dice con todas las letras, para que nadie la otorgue sin
saberlo. Dos consecuencias medidas, no supuestas:

- **Mostrar el lead vinculado no se salta la RLS de leads.** Ninguna función de
  repuestos lee `leads` (la sonda lista las `SECURITY DEFINER` que nombran a la vez
  repuestos y leads: ninguna) y quien no ve el lead lee, igual, el nombre y el
  celular propios del proyecto. `client_name` es obligatorio justamente para que
  ese «los datos propios» exista siempre. **Qué quedó fuera**: nada impide
  _vincular_ un `lead_id` que uno no ve (la FK no mira la RLS), así que un uuid
  conocido se puede probar por el error de FK. No filtra ningún dato —mostrarlo
  sigue pasando por la RLS— y hace falta conocer el uuid; no se cerró para no
  inventar una regla que el pedido no nombra.
- **Una lectura sin la clave sería una fuga de teléfonos**, así que `verify:leaks`
  tiene una sección nueva (F11) que lo mide: un asesor sin `parts.project.read` lee 0
  filas de las cuatro tablas y el dueño sí lee el `client_phone` sembrado.

### Decisiones

1. **`parts.item.advance` no es decorativa, aunque su RPC sea B3b.** Si
   `part_items.current_state_id` se pudiera escribir con la política de
   `parts.project.write`, quien tiene esa clave movería un repuesto de fase por la
   API sin la clave de avanzar, sin historial y sin requisitos. Dos candados:
   (a) **UPDATE por columna** (el patrón de `tasks`): `authenticated` no tiene
   `GRANT UPDATE` sobre `current_state_id`, `project_id` ni `created_by` —ni el
   owner—; (b) **el INSERT sólo entra a una fase inicial y activa** (§6.8), en la
   política. Las RPC `DEFINER` (B3b, el importador de B13) no pasan por RLS y
   pueden insertar en otra fase. `part_item_state_history` no tiene política ni
   `GRANT` de escritura. **Lo que se paga**: una columna nueva de `part_items` no
   es editable hasta que se le da su `GRANT UPDATE`; el test nombra las que
   faltan (la lista de columnas sin grant es exactamente `created_at`, `created_by`,
   `current_state_id`, `id`, `project_id`, `updated_at`).
2. **Excepción a §5.4, anotada**: `parts.item.advance` entra **antes** que su punto
   de enforcement (las RPC de B3b), porque el pedido de B3a la incluye. Su
   `enforced_at` empieza con `pendiente:` (precedente: `rbac.role.read`) y lo dice;
   B3b lo reemplaza junto con las RPC. Alternativa descartada: diferir la clave a
   B3b —contradice el pedido, y sin clave la matriz no podría conceder «avanzar»
   cuando B3b llegue—.
3. **Borrar un proyecto: `delete_part_project`, no un DELETE.** Es lo que dice §5.1
   (`rls:part_projects(insert,update)` + `fn:delete_part_project`) y lo que hace
   testeable «falla legible»: cuenta los repuestos, rechaza con 23514 y un mensaje
   que dice cuántos y qué hacer («Cerralo para archivarlo»), y audita
   (`part_project_deleted`, verbo nuevo en su propia migración: `55P04`). La FK
   `part_items.project_id` es `RESTRICT` y es el respaldo —un `DELETE` crudo da
   `23503`, medido—, y la función atrapa el `23503` de los hijos futuros (compras,
   pagos, cotizaciones: B7, B10) sin volver a tocarla. **Ninguna de las cuatro
   tablas tiene DELETE directo** (ni política ni `GRANT`, ni para el owner): los
   ítems, las notas (borrado suave) y el historial no tienen puerta de borrado
   todavía; B8 y B13 la decidirán.
4. **Un proyecto por vehículo, con mensaje legible.** El índice único parcial
   (`vehicle_id IS NOT NULL`) es la regla; un trigger `BEFORE INSERT OR UPDATE OF
vehicle_id` la anticipa con un mensaje en castellano (23505), `SECURITY
DEFINER` para que funcione aunque quien escribe no pueda leer el otro proyecto
   (medido con un rol que sólo tiene `parts.project.write`) y **sin decir cuál es**.
   Dos altas simultáneas igual chocan con el índice (23505 crudo): es el respaldo,
   también medido (con el trigger apagado dentro de la sonda).
5. **Papelera (§7): `queda`, sin tocar `trash-readers.ts`.** La FK es `SET NULL` y
   ninguna política de las cuatro tablas mira a `vehicles`, así que un vehículo en
   la papelera **no esconde su proyecto**, que conserva la foto. La sonda lo mide
   con las RPC reales de la papelera: antes (vehículo y proyecto visibles), en la
   papelera (vehículo oculto, proyecto visible con `vehicle_label` y `vin`),
   restaurado (el vínculo nunca se cortó) y purgado por el dueño (`vehicle_id` en
   `NULL`, foto intacta). **`trash-readers.ts` no cambió** y no es olvido: la Red 2
   sólo exige clasificar una función `SECURITY DEFINER` que _nombre_ una tabla de la
   papelera, y ninguna de las funciones nuevas lo hace (la guarda y
   `delete_part_project` hablan de `part_projects`/`part_items`; las de contactos,
   de `contact_*`). El texto de contexto va en la cabecera de la migración, que no
   es cuerpo de ninguna función. `trash-policies` y `trash-readers` siguen en verde
   con `part_projects.vehicle_id` ya clasificada.
6. **Las RPC de contactos devuelven sólo `id` y nombre, y piden la clave con 42501.**
   A diferencia de su hermana `vehicle_transport_contact_name` (que devuelve vacío sin
   acceso), éstas fallan: sin `parts.project.read` no hay silencio que esconda un
   permiso mal dado. `parts_contact_options` devuelve el mismo `jsonb` que
   `vehicle_transport_contact_options` (`{options, hasMarkedCategory}`, con el
   fallback de §3.3) para que el cliente reuse el tipo. `parts_contact_names` se
   acota a los ids que se le pasan **y** a empresas que algún repuesto referencia
   (en cualquiera de las cinco columnas): no sirve para volcar el directorio, y
   sigue nombrando una empresa que pasó a privada. La sonda siembra una empresa con
   teléfono, email, notas y dirección y mide que **ninguno** aparece en lo devuelto,
   ni las claves de las filas pasan de `id` y `name`. `create_parts_contact` no
   entró: no estaba en el pedido, y es de `parts.catalog.write`.
7. **`delete_part_state` suma lo que B2 dejó prometido** (el pendiente de las
   entradas de B2a y B2b): rechaza (23514) una fase con repuestos parados en ella o
   con repuestos que la tienen en su historial, **antes** del chequeo de la fase
   inicial, en el mismo orden y con el mismo SQLSTATE que `delete_vehicle_state`.
   Las FK de `part_items` y del historial hacia `part_states` son `RESTRICT`. El
   caso salió de `vehiclesOnly` y es un **gemelo más** de la sonda de B2a
   (`deleteState/inUse`). **Lo que no se hizo**: la pestaña Repuestos de
   `/configuracion/flujos` sigue sin contar ítems por fase (`vehicleCounts` y
   compañía van en `{}`); con la RPC ya frenando con un mensaje legible no hay
   daño, y los ítems no se pueden crear hasta B4.
8. **Las columnas de `part_items` siguen las claves de §2.3** (`item.supplier` →
   `supplier_company_id`, `item.workshop_arrived_at` → `workshop_arrived_at`,
   `item.price` → `price`…) para que el evaluador de B3b no renombre nada.
   `carrier_company_id` es la **naviera** (el mismo nombre que en `shipments` y
   `vehicle_transport`) y `courier_company_id` el transportista (USPS, FedEx).
   **Queda abierto** (#4): si `price` es unitario o el total de la línea, y la
   moneda. Ninguna columna habla de costo (la sonda lo comprueba por nombre).
9. **El borrado suave de una nota no filtra `deleted_at` en su política de
   lectura**: un `UPDATE … deleted_at` con `RETURNING` fallaría contra una `SELECT`
   que esconde la fila nueva (el mismo `42501` que hizo que el chat borre por RPC).
   Los lectores filtran `deleted_at IS NULL`. Medido: el borrado suave por la API
   funciona (1 fila).

### Lo que NO se hizo, a propósito

- **`deletePort` y `deleteEmpresa` no cuentan `part_items`** (las FK a puertos y
  empresas son `SET NULL`, como las de `vehicle_transport`, que A3 sí sumó). Hoy no
  puede haber ítems; es un **requisito de B4**, cuando se puedan crear, y está en
  el README de `repuestos`.
- Ningún cambio de TS más allá de lo que obliga la base: `PermissionKey`, los alias
  de tablas, la etiqueta y el tono de `part_project_deleted` en `/actividad`, y
  comentarios que decían «cuando B3 cree part_items».
- El borrado por lote de la papelera sigue ignorando los repuestos (el aviso
  `repuestos_en_curso` es B11, y su decisión #8 sigue abierta).

### Verificación

Todo contra un `supabase db reset` limpio con la CLI instalada (2.109.1), desde
el árbol principal.

- `pnpm gen:types`, `typecheck`, `lint` y `build`: 0 errores y 0 advertencias.
  `pnpm gen:sql-snapshot` y `gen:types` regenerados sobre un reset nuevo dejan el
  snapshot, la baseline y los tipos **byte a byte** iguales.
- `pnpm test`: 190 archivos / 2544 tests verdes (eran 2486; +58: 57 de
  `part-projects.sql-parity.test.ts` y 1 del gemelo nuevo `deleteState/inUse` de la
  sonda de B2a). Los que se pidieron por nombre: `trash-policies` 37,
  `trash-readers` 95, `anon-grants` 12 (alcanza las dos migraciones nuevas) y
  `snapshot-freshness` 2 (incluido el que regenera las sondas contra la base viva).
  El único omitido es el regenerador del golden de tarjetas, que se activa por
  variable de entorno, como antes.
- `rbac-smoke`: baseline regenerada con fila en `docs/rbac/README.md`; 92 líneas
  nuevas, 46 modificadas (sólo cifras), 0 eliminadas, `state_transition` y
  `state_catalog` sin una línea. Stdout: `FAIL=0 · ROLE_GATE MISMATCH=0`, 117 tablas
  con RLS, conteos antes/después idénticos; `--check` inmediato: idéntico.
- `pnpm verify:leaks`: **124 OK · 0 FAIL** (114 + los 10 de F11). F11 verificada
  también en negativo: con `GRANT`s inyectados a `authenticated` (DELETE en notas,
  INSERT en el historial, UPDATE de `current_state_id`) da `FAIL` y nombra cada uno;
  los de `anon` los corta antes el guardia de entorno.
- e2e: `pnpm test:e2e` dos veces seguidas **sin reset**, 12/12 las dos (con los
  nombres reales de las fases del Excel en `repuestos-flujo`).
- Reaplicar la siembra de las claves deja los mismos conteos (17 permisos / 32
  concesiones; eran 15 / 28).

**Sobre un «fallo» que apareció y no era de este paso**: antes de tocar nada,
`rbac-smoke --check` contra HEAD dio un diff de conteos (`visited_items` 0 → 41,
`storage.objects` 0 → 8, secuencias). **Bisección**: con mis cambios guardados y
`supabase db reset` sobre HEAD, `--check` da `baseline.csv` y `baseline-policies.sql`
idénticos (113 tablas, 3352 líneas, `FAIL=0`): era residuo de corridas e2e previas en
la base, no una regresión de HEAD. La baseline se mide y se regenera **sobre una
base recién reseteada, nunca después de un e2e**.

## 2026-10-02 — B3b de repuestos-y-flujos: el cambio de fase de un repuesto (`change_part_item_state(s)`, el evaluador de datos y el catálogo de campos)

La mitad de B3 que faltaba (§2.2, §2.3, §4.3, §6.8 y §12 de
`docs/repuestos-y-flujos.md`). **B4** (las pantallas) no entra.

**Qué quedó** (`20261002200000` + `20261002210000`): el verbo `part_item_state_changed`
de `log_action` (solo en su archivo: `55P04`); `change_part_item_state(p_item_id,
p_to_state_id, p_note, p_expected_state_id)` y `change_part_items_state(p_item_ids,
p_to_state_id, p_note, p_expected_state_ids)`; `_part_item_field_is_set`; el
catálogo de campos de repuestos **con sus 14 claves `item.*`** (`PART_FLOW_FIELDS`
deja de estar vacío y la pantalla de B2b ofrece «Dato» sin tocar la UI); y
`parts.item.advance` con `enforced_at` real. Ninguna tabla, ninguna política, ninguna
clave nueva: es una migración de funciones.

### El conflicto de fase sale por `PT409`, no por `40001`

El e2e de B3b encontró que un `40001` llamado por PostgREST cuelga 60 s (PostgREST
reintenta toda transacción que termina en `40001`). Lo que se decidió —y la lista de
RPC afectadas, con las de **producción** arriba de todo— está en la entrada
**«Conflictos de edición concurrente: SQLSTATE `PT409`»**, más abajo. Esta migración
(`20261002210000`) levantaba `40001`; `20261002220000` lo cambió a `PT409`.

### Decisiones

1. **`project.vehicle_arrived` espera a B5 (y `project.client_paid` a B7); no entran
   al catálogo.** Era la decisión que quedaba abierta para el vehículo externo
   (`vehicle_arrived_on` manual). Entrar ya con sólo esa rama dejaría una clave que
   **nunca se cumple para un proyecto vinculado**: §8 define una regla única
   (vinculado → historial de logística; ilegible o externo → fecha manual) y la
   mitad vinculada es B5. Es la clave que el dueño ofrecería en la pantalla («RUTA
   TALLER pide que llegó el vehículo») y la que frenaría ítems para siempre, y B5
   tendría que cambiarle el significado a filas ya cargadas. Además leería
   vehículos: habría que clasificar el evaluador en `trash-readers.ts` ahora y de
   nuevo en B5. Con las 14 `item.*` el evaluador sólo mira `part_items`: **ninguna de
   las tres funciones lee vehículos** y ninguna entra a `trash-readers` (lo fija un
   test).
2. **El requisito de documento es provisorio y dice que no hay dónde cumplirlo.**
   `part_item_documents` nace en B6: hasta entonces un requisito bloqueante de
   documento **falta siempre**, con la cuenta a la vista: `Faltan documentos
obligatorios para "X": Factura (0 de 1)`. Es la **única** diferencia de texto con
   `change_vehicle_state` (que sólo agrega «(n de m)» cuando m > 1): acá el «0 de m»
   es el modo de decir «no hay dónde subirlo todavía». **B6 reemplaza esa rama** (una
   CTE de la función, comentada con su nombre) por la cuenta real de archivos
   aprobados, vivos y de formato admitido, como hizo A5b. Un test lo fija, y fija
   que el código no nombra todavía `part_item_documents`.
3. **Los roles de la fase son `42501`, no `P0001`.** `change_vehicle_state` da
   `P0001 'Tu rol no tiene permiso para esta transición'` (un `raise exception` sin
   código). Acá es una falta de **permiso** como la de `parts.item.advance`, y las
   RPC de B2a/B3a devuelven `42501` para eso: quien consume el error distingue «no
   tenés permiso» de «no cumple una regla del flujo» por el código. El mensaje
   nombra la fase. **Sin exención por dueño ni admin** (§4.3): con filas en
   `part_state_allowed_roles` hace falta uno de esos roles aunque se sea dueño;
   cuentan los roles **reales** de `auth.uid()` (`user_roles`, que incluye el de
   sistema, así que una fase concedida al rol `owner` la mueve el dueño y no el
   admin: medido). El rol se mira **antes** que los requisitos, para que quien no
   puede mover no se entere de qué falta.
4. **El candado es `FOR UPDATE` antes de mirar nada** (§2.2). Dos movimientos
   simultáneos se serializan en la fila: el segundo relee el ítem ya movido y, si
   traía `p_expected_state_id`, da `PT409` (en esta migración era `40001`; ver la entrada de abajo) sin un segundo historial. **Sin fase
   esperada** (`NULL`) no hay chequeo optimista: el candado igual serializa y la
   segunda se evalúa contra la fase nueva (casi siempre `Transición no permitida`,
   `P0001`). La redacción dice «cambió en otra pestaña» a propósito (B2b).
5. **El lote lleva una fase esperada POR ÍTEM** (`p_expected_state_ids`, paralelo a
   `p_item_ids`, un elemento `NULL` = sin chequeo; otra longitud, `22023`). Los ítems
   de un lote pueden estar en fases distintas, así que una sola «fase esperada» no
   tiene sentido. Devuelve `(item_id, ok, error_code, reason)` **en el orden de
   entrada**; cada ítem corre en su propio sub-bloque llamando a la RPC de un ítem
   (**una sola implementación de la secuencia**) y es **atómico por sí mismo**: la
   sonda hace reventar la auditoría del segundo de tres a propósito y comprueba que
   se deshace su `UPDATE` y su historial y que los otros dos quedan. Los fallos de
   **llamada** (sin sesión, bloqueado, sin `parts.item.advance`, longitud) son una
   excepción; un destino inexistente o inactivo se informa **en cada ítem** (el lote
   no tiene dos formas de fallar). Bloquea todos los ítems **antes**, en orden de id
   (dos lotes con ítems en común no se traban). Un id repetido se evalúa dos veces,
   por separado (la segunda ve la fase nueva); una lista vacía no devuelve filas.
6. **El evaluador es `SECURITY INVOKER` y `authenticated` no lo ejecuta**: sólo lo
   llaman las dos RPC (`DEFINER`), así que la superficie es cero y no hace falta el
   chequeo de alcance que, si no, tendría que reimplementar la RLS de `part_items`.
   Un paso más allá de `_vehicle_field_is_set`, que necesitaba `EXECUTE` porque lo
   llaman dos lectores `INVOKER` (medido: `permission denied` como `authenticated`).
   Un texto en blanco no cuenta como dato cargado; **el cero sí** (un precio en 0);
   una FK con `ON DELETE SET NULL` (empresa o puerto borrados) lo deja sin cargar
   sola (medido borrando la empresa).
7. **La auditoría es un verbo propio**, `part_item_state_changed`
   (`target_table = 'part_items'`), con los **nombres** de las fases y la nota en el
   JSON además de los ids: `/actividad` lo rotula sin resolver uuids y sigue
   legible si la fase se renombra. La nota se recorta y una en blanco queda `NULL`
   (no una cadena vacía en el historial). **Sin notificación** (§13: fuera de
   alcance) a diferencia de vehículos.
8. **`deletePort` y la ficha de una empresa cuentan `part_items`** (lo que B3a dejó
   como requisito de B4 y esta tarea adelantó). Puertos: origen y destino. Empresas:
   las **cinco** columnas (proveedor, bodega EEUU, transportista, naviera, taller),
   en `getContactCompanyUsage`, que alimenta tanto el mensaje de borrar como «Dónde
   aparece». **Lo cuenta la RLS de `part_items`**: quien no tenga `parts.project.read`
   (un admin al que el dueño se la quitó) ve 0; el borrado nunca se frena, sólo se
   avisa. Es el mismo límite que ya tiene `vehicle_transport` con `logistics.read.all`,
   y no se construyó una RPC `DEFINER` para esquivarlo. Con sólo repuestos
   referenciándolo, `deletePort` ahora **pide confirmación** (antes borraba sin
   avisar).
9. **«Dato» aparece en la pantalla de flujos de repuestos.** Es la consecuencia
   visible de llenar el catálogo: el selector Documento/Dato (que ya estaba
   cableado por `requirementFields`) deja de esconderse. Se actualizó el texto de la
   fase sin requisitos («ningún documento ni dato») y los tests que fijaban «sólo
   documento».

### Lo que NO se hizo, a propósito

- **Ninguna pantalla ni action** de mover (B4): hoy nada de `src/` llama a estas RPC.
- **El `40001` por PostgREST**: se midió en B3b y se resolvió después con `PT409` (entrada «Conflictos de edición concurrente», más abajo).
- **`project.*`** en el catálogo (B5/B7) y **la cuenta real de documentos** (B6).
- **Fase esperada del lote como un solo valor**: descartada (decisión 5).

### Verificación

Todo contra un `supabase db reset` limpio con la CLI instalada (2.109.1), desde el
árbol principal; la baseline de `rbac-smoke` se midió **antes** de cualquier e2e.

- `pnpm gen:types`, `typecheck`, `lint` y `build`: 0 errores y 0 advertencias.
  `gen:types` y `gen:sql-snapshot` regenerados tras un **segundo** reset dejan los
  tipos y el snapshot **byte a byte** iguales.
- `pnpm test`: 194 archivos / 2622 tests verdes (eran 190 / 2544: +78 =
  `part-item-state.sql-parity` 46, `part-item-state-twins.sql-parity` 26, el conteo de
  `deletePort` 4 y el de empresas 2). Los pedidos por nombre: `trash-policies` 37,
  `trash-readers` 95 (las tres funciones nuevas **no** son lectoras), `anon-grants` 12
  (alcanza las dos migraciones nuevas) y `snapshot-freshness` 2. El único omitido es
  el regenerador del golden de tarjetas, como antes.
- `rbac-smoke`: stdout `FAIL=0 · ROLE_GATE MISMATCH=0`, 117 tablas con RLS, cero
  residuo; **+4 líneas, 0 modificadas, 0 eliminadas** (tres `anon_rpc` y un
  `internal_rpc`), `baseline-policies.sql` idéntico y `state_transition` /
  `state_catalog` sin una línea. `--check` inmediato: idéntico; y de nuevo tras el
  segundo reset.
- `pnpm verify:leaks`: **130 OK · 0 FAIL** (124 + los 6 de F12). F12 verificada también
  **en negativo** con privilegios inyectados (`anon` con `EXECUTE`, `authenticated`
  sin él en el lote o con él en el evaluador, `GRANT UPDATE (current_state_id)`):
  da `FAIL` y nombra cada uno.
- e2e: `pnpm test:e2e` dos veces seguidas **sin reset**, 16/16 las dos (12 de antes +
  4 de `repuestos-movimiento`: dos conexiones psql con el conflicto (entonces `40001`, hoy
  `PT409`) y un solo historial; dos peticiones HTTP a la vez por el lote, una mueve y la
  otra recibe el conflicto como dato; sin fase esperada el candado igual serializa; y por la API `42501` sin la
  clave y un lote con un ítem bloqueado). Sin residuo de fixtures en la base.
- Medido a mano en la base local: la secuencia completa y el helper cerrado a
  `authenticated`; el `40001`/`P0001` por PostgREST (la tabla de la entrada «Conflictos de edición concurrente»).

## 2026-10-02 — Conflictos de edición concurrente: SQLSTATE `PT409`, nunca `40001`

**⚠ PRODUCCIÓN — para que el despliegue lo priorice.** Dos de las cinco RPC afectadas
**ya están desplegadas** (sus migraciones están en `origin/main`): `update_vehicle_state`
y `reorder_vehicle_states` (A7). Con un `p_expected_updated_at` viejo —dos pestañas
sobre `/configuracion/flujos`, o un arrastre dibujado con la lista vieja— la petición
**queda colgada 60 s y termina en 504** (`The upstream server is timing out`); el
usuario nunca llega a leer «cambió en otra pestaña… Recargá» y la pantalla no ofrece
«Recargar». **Medido en el stack local** (CLI 2.109.1): 60 004 ms y 60 003 ms, estado 504. **No verificado en el PostgREST alojado** (su versión no se auditó desde acá; la
ref `origin/main` local es del 2026-09-23 porque el `git fetch` falló por falta de
credenciales, y se toma como «lo desplegado»). Las otras tres (`update_part_state`,
`reorder_part_states`, `change_part_item_state`: B2a y B3b) **no están en producción**
todavía. **`20261002220000_conflict_sqlstate_pt409.sql` es lo que lo arregla y tiene
que viajar con (o antes de) lo que ya está en producción de A7.**

**Problema** (medido en B3b, 2026-10-02). PostgREST reintenta toda transacción que
termina en `40001` (`serialization_failure`): es lo correcto ante un conflicto
transitorio. Pero estas RPC levantaban `40001` por un valor esperado **viejo**
(`p_expected_*` que ya no coincide), y eso no se resuelve reintentando: el reintento
vuelve a fallar igual, en bucle, hasta que Kong corta a los 60 s. `pg_stat_activity`
mostraba el backend en `idle in transaction (aborted)`.

| Llamada por `supabase.rpc()` con el valor esperado viejo | Con `40001` (antes)                                  | Con `PT409` (ahora)               |
| -------------------------------------------------------- | ---------------------------------------------------- | --------------------------------- |
| `change_part_item_state`                                 | **59 685 ms** (el e2e de control falla)              | 4 ms · HTTP 409 · mensaje intacto |
| `update_part_state`                                      | 60 005 ms (B3b)                                      | 6 ms · HTTP 409                   |
| `reorder_part_states`                                    | inferido                                             | 5 ms · HTTP 409                   |
| `update_vehicle_state` (**producción**)                  | **60 004 ms · 504** (medido al volver a poner 40001) | 5 ms · HTTP 409                   |
| `reorder_vehicle_states` (**producción**)                | **60 003 ms · 504** (medido al volver a poner 40001) | 5 ms · HTTP 409                   |
| un `P0001` de control                                    | 28 ms                                                | —                                 |

**Decisión.** Los conflictos **determinísticos** (un `p_expected_*` viejo, un orden ya
cambiado por otro) usan **SQLSTATE `PT409`**. PostgREST mapea `PTxyz` a HTTP `xyz` y
no lo reintenta: responde 409 con el `message` intacto. Mismo mensaje, mismo orden de
comprobaciones, mismo bloqueo de fila; sólo cambia el código.

**Inventario** (hecho contra el catálogo vivo, `prosrc ~ '40001'`, y contra las
migraciones):

| RPC                                              | Migración vigente | ¿En producción? |
| ------------------------------------------------ | ----------------- | --------------- |
| `update_vehicle_state(uuid, jsonb, timestamptz)` | `20260922110000`  | **sí**          |
| `reorder_vehicle_states(uuid[], timestamptz)`    | `20260915140000`  | **sí**          |
| `update_part_state(uuid, jsonb, timestamptz)`    | `20261002140000`  | no (B2a)        |
| `reorder_part_states(uuid[], timestamptz)`       | `20261002140000`  | no (B2a)        |
| `change_part_item_state(uuid, uuid, text, uuid)` | `20261002210000`  | no (B3b)        |

`change_part_items_state` (el lote) no se tocó: devuelve el SQLSTATE capturado como
dato y ahora dice `'PT409'`. **Ninguna** de las cinco era un conflicto de
serialización real y pasajero: todas comparan un valor esperado contra el actual. No
hay una sola función que levante `40001` por un motivo legítimo, y un `40001` que
genere Postgres por sí mismo (REPEATABLE READ/SERIALIZABLE) sigue siéndolo y sigue
reintentándose. `quote_card_template_publish`/`discard_draft` dicen «40001» sólo en un
`COMMENT` y levantan `P0001`: no se reintentan y no se tocaron.

**En `src/`: ningún lugar comparaba `error.code` con `'40001'`.** Lo que había era
`/cambió en otra pestaña/i.test(res.error)` en tres sitios de `flujos-screen.tsx`
(reordenar, toda mutación, borrar) para levantar «Recargar» — una dependencia de la
**redacción**, no del código. Cinco llamadas (`updateState`, `reorderStates`,
`setStateRoleRule` en `vehicle-state-actions.ts`; `updatePartState`, `reorderPartStates`
en `part-state-actions.ts`) devolvían sólo `{ error: error.message }`.

**En la app: un solo helper**, `src/lib/db-conflict.ts` (`CONFLICT_SQLSTATE`,
`isConflictError`, `conflictFlag`). Las cinco llamadas lo usan
(`{ error: error.message, ...conflictFlag(error) }`) y la pantalla lee `res.conflict`
en sus tres sitios en vez de la frase. El texto que ve el usuario no cambió.

**Para quien siga (B4 y después).** Una RPC nueva con bloqueo optimista levanta
`PT409`, no `40001`, y la action usa `conflictFlag`. `change_part_item_state` ya se
puede llamar por `supabase.rpc()` y el conflicto llega como 409 en ~5 ms; el lote
sigue devolviéndolo como dato (`error_code = 'PT409'`).

**Las redes.** (1) `test/sql-parity/manifest.ts` suma las sondas de texto `'40001'` y
`serialization_failure`: `src/lib/db-conflict.sql-parity.test.ts` exige que **ninguna
función de `public`** las mencione (verificado en negativo con una función que levanta
`40001`: da rojo y la nombra). (2) El mismo archivo fija las cinco en `PT409` y los
pares de vehículos/repuestos por comportamiento. (3) `state-conflict.test.ts`: cada
action marca `conflict: true` con PT409 y no con otro código (tampoco con `40001`).
(4) `flujos-screen.test.tsx`: «Recargar» aparece con la marca y **no** con sólo la frase.
(5) e2e `repuestos-movimiento`: `supabase.rpc()` con el valor esperado viejo, las cinco
RPC, HTTP 409 + `PT409` + mensaje intacto en **menos de 2 s** (4–6 ms medidos). Con la
RPC de un ítem vuelta a `40001` ese caso falla a los 60 s.

## 2026-10-02 — B4a de repuestos-y-flujos: la hoja de pedidos, el alta de proyecto, el lead que sólo se vincula si se ve y los conteos por fase

B4 de `docs/repuestos-y-flujos.md` §12 se parte en dos: **B4a** (`/repuestos` y el alta de
proyecto) y B4b (`/repuestos/proyectos/[id]`, su drawer y `returnTo`). Esta entrada es B4a.
Dos migraciones (`20261002230000`, `20261002240000`), un arnés de e2e nuevo y las pantallas;
el README de la feature (`src/features/repuestos/README.md`, «Pedidos») describe lo que
existe.

**El arnés de e2e ya no comparte servidor.** Una corrida de Playwright quedó colgada cuando
otra sesión reinició el `pnpm dev` del 3000 que la suite reaprovechaba
(`reuseExistingServer`). Ahora `webServer` levanta **su propio `next dev`** en `E2E_PORT`
(3210) con `NEXT_DIST_DIR=.next-e2e` y **sin** `reuseExistingServer`: si el puerto está
ocupado, aborta en vez de adoptar un servidor ajeno. Hace falta el `distDir` aparte porque
`next dev` toma un candado en `<distDir>/lock` (`.next/dev/lock` guarda el PID y el puerto
del otro): sin él no pueden convivir. `next.config.ts` lee `NEXT_DIST_DIR`; sin la variable
no cambia nada. `.next-e2e` entra en `.gitignore`, `.prettierignore`, el ignore de ESLint y
el `include` de `tsconfig.json` (si no, `next dev` reescribe el `tsconfig` —y le reformatea
todo— en cada primera corrida, como ya había pasado con `.next-repro-tmp`). El stack de
Supabase sí sigue siendo uno solo.

**Un lead sólo se vincula si quien escribe lo ve (`20261002230000`).** B3a dejó
`part_projects.lead_id` como una FK a `leads` con una política que sólo pedía
`parts.project.write`: la FK no mira la RLS, así que se podía apuntar un proyecto al uuid de
un lead ajeno, y además **distinguir «existe» de «no existe»** (la FK acepta uno y rechaza
el otro con `23503`: un oráculo de existencia sobre leads de otros). Ahora
`trg_part_projects_lead_visible` (BEFORE INSERT OR UPDATE OF `lead_id`) consulta `leads` con
la identidad del que llama. Decisiones:

- **`SECURITY INVOKER`, a propósito.** Es lo contrario de la guarda de «un proyecto por
  vehículo» (DEFINER, para no depender de lo que quien escribe lee): acá la gracia es
  justamente depender de lo que lee. Manda la RLS de leads (borrado suave, rol, autoría,
  acceso compartido), no una copia de ella; una DEFINER la saltearía y, además, la sonda de
  B3a (`definersReadingPartsAndLeads`) la rechazaría con razón. El test verifica que su
  cuerpo **no** nombre `deleted_at`, `created_by` ni `can_access_lead`.
- **Un solo mensaje y un solo SQLSTATE para los dos casos** (`42501`, «No podés vincular
  ese lead: no existe o no tenés acceso a él.»). Un uuid que no existe ni llega a la FK: el
  trigger corre antes. `verify:leaks` F13 lo mide **y se probó en negativo**: con el trigger
  apagado, uno «entró» y el otro dio `23503`, y la red se puso en rojo.
- **Sólo cuando el vínculo cambia.** En un UPDATE que no toca `lead_id` no mira nada: quien
  no ve el lead que otro vinculó puede igual editar el teléfono y las notas. Quitar el
  vínculo siempre se puede.
- **`vehicle_id` NO recibió lo mismo, y queda dicho.** Un `vehicle_id` ajeno por la API no
  lo rechaza ningún trigger; la acción de la app lo lee por RLS (uno en la papelera o que no
  ve no vuelve). El efecto es menor que el del lead —el proyecto no lee el vehículo, la foto
  la escribe quien crea, y el único dato que filtra es «ese vehículo ya tiene proyecto» por
  el mensaje del trigger de unicidad— pero es el mismo agujero de forma. No se cerró acá
  porque el pedido era el lead y porque mirar `vehicles` desde un trigger de `part_projects`
  toca la papelera (`trash-readers`), que merece su propia decisión.

**Los conteos por fase son una RPC de agregados, no un `count` por la RLS
(`20261002240000`).** La pestaña Repuestos de `/configuracion/flujos` pasó a mostrar cuántos
repuestos hay en cada fase y cuántos la tienen en su historial (lo que frena el borrado),
como vehículos. Un `count` por `part_items` le habría dado **ceros falsos** a quien abre la
pestaña con sólo `flows.parts.write` —un caso probado en `repuestos-flujo.spec.ts`— porque no
lee repuestos: «no hay ningún repuesto acá» sobre una fase que sí tiene es peor que no
mostrar el número. `part_flow_counts()` es `SECURITY DEFINER`, devuelve **sólo agregados**
(ningún id de repuesto, ningún dato de cliente) y se da con `flows.parts.write` **o**
`parts.project.read`. Una llamada y no una por fase. No nombra tablas de la papelera.

**Se pagina por vehículo, y la segunda consulta va acotada a la primera.** Una hoja que
pagina por repuesto parte un bloque entre dos páginas. `getPedidosData` lee una página de
proyectos (`.range()`, con un `part_items!inner` sólo si hay filtros de repuesto, para que un
proyecto recién creado y vacío aparezca) y después los repuestos de **esos** ids, con la misma
lista de condiciones (`ItemCondition`): el conteo y las filas no pueden discrepar. Es la regla
de CLAUDE.md («acotar una query de seguimiento») aplicada a algo más que `.in()`: las
condiciones del filtro viajan una sola vez, como datos, y se aplican a las dos consultas.

**Cliente y VIN son filtros de texto.** Las dos macros del Excel filtran la hoja por uno o
por el otro; con cientos de clientes y de VIN una lista de checkboxes no se recorre. El panel
compartido (`ui/filters`) ganó un tipo de campo `text` (aditivo: tipo, chip, campo y el
`switch` de `fieldParams`; los tres listados que lo usan no cambian). Todo valor de la URL se
valida antes de tocar una query: las listas sólo conservan uuids, las fechas tienen que
existir en el calendario, los textos se acotan y sus comodines se toman literales.

**«Quitar filtros» no es un enlace.** `useFilterMemory` restaura la última selección cuando
se entra a la página **sin query**; un `<Link href="/repuestos">` volvería a poner el filtro
que se quería quitar (lo encontró el e2e al encadenar dos filtros en la misma pestaña). El
botón borra los params por nuqs (`shallow: false`).

**El orden de las columnas es el de §6.2, y hay que confirmarlo.** El pedido dice «mismas
columnas en el mismo orden» que el Excel, pero **el Excel no está en el repo**: el único
orden escrito es el de la lista de campos de §6.2 (con el vehículo y el cliente como fila
separadora). Se usó ese, en una sola lista (`PEDIDOS_COLUMNS`). Si en la hoja real el orden
es otro, se corrige ahí y nada más. Tampoco hay moneda en `part_items.price`: se muestra el
número con dos decimales, sin símbolo.

**Lo que no se hizo.** El detalle del proyecto, el drawer del repuesto y `returnTo` (B4b);
cerrar/archivar un proyecto desde la hoja (`closed_at` no tiene pantalla, así que la hoja
muestra todos); ocultar los sobrantes por defecto (`surplus_at`, B8); «Actualizar datos del
vehículo» (la foto sólo se refresca por B5). La búsqueda de la hoja no cubre la etiqueta del
vehículo ni el cliente (PostgREST no permite un `.or()` que mezcle columnas del proyecto y
del repuesto): para eso están los filtros de cliente y VIN.

**Verificación.** Pegada en el cierre de la tarea: `supabase db reset` limpio, `rbac-smoke
--check` sin diferencias, `verify:leaks` en 0 FAIL (F13 nuevo, probado en negativo), `pnpm
test`, `typecheck`, `lint`, `build` y la suite e2e dos veces seguidas con su propio servidor.

## 2026-10-02 — B4b de repuestos-y-flujos: el detalle de un proyecto, la hoja que se edita como el Excel, borrar un repuesto y las notas de su autor

B4b de `docs/repuestos-y-flujos.md` §12 (pantallas en §10.2, proyecto en §6.1, bitácora en
§6.3): `/repuestos/proyectos/[id]` con su hoja editable, el drawer de un repuesto (`?item=`) y
su línea de tiempo. Dos migraciones (`20261002250000`, el verbo `part_item_deleted`;
`20261002260000`, `delete_part_item` y la guarda de autoría de las notas), la capa de datos, las
pantallas y un e2e nuevo. El README de la feature (`src/features/repuestos/README.md`, «Detalle de
un proyecto») describe lo que existe.

**El orden de las columnas es el real, y B4a se corrige.** B4a dijo que «el Excel no está en el
repo» y puso el orden de §6.2. El orden real de las columnas del repuesto es: Repuesto, Precio,
Tracking, Estado, Fecha pedido, Taller destino, Bodega EEUU, Proveedor, Vía de transporte, N°
contenedor, Fecha salida, Llegada estimada, Llegada a taller, Vencimiento AP, Orden de origen,
Observaciones; el cliente, el celular, el vehículo, el VIN y la llegada del vehículo van en la fila
separadora. `PEDIDOS_COLUMNS` pasó a ser **exactamente esa lista** —y las dos hojas, la de
`/repuestos` y la del proyecto, la recorren—. Consecuencias que se decidieron en vez de dejarlas
pasar: **(a)** el tipo de pieza, la condición, la cantidad, el transportista, la naviera, los puertos
y el país de origen **dejaron de ser columnas** (la lista del pedido no los trae); siguen en la
base y se editan en el drawer, y `getPedidosData` dejó de leerlos y de resolver sus nombres;
**(b)** el filtro por transportista de `/repuestos` se quedó aunque ya no haya columna (un filtro
no necesita su columna; sacarlo es otra decisión); **(c)** «llegada del vehículo» en la fila
separadora espera a B5: no se pone un hueco vacío. El e2e de B4a **no se ajustó a ciegas**: antes
comparaba contra `PEDIDOS_COLUMNS` (así que si alguien la reordenaba el test seguía verde) y ahora
fija la lista literal.

**Borrar un repuesto: de verdad, y sólo si no dejó rastro (`delete_part_item`).** Las dos opciones
eran un borrado **suave** (`deleted_at` en `part_items`) o un borrado **de verdad pero acotado**. El
suave obliga a tocar a **todo** lector de `part_items` para que lo esconda —la hoja, los conteos
por fase, `delete_part_state`, `part_flow_counts`, el filtro de cada query futura (B8, B10…)— y un
solo olvido muestra un fantasma; y la pantalla agrega una fila con un Enter, así que equivocarse
tiene que poder deshacerse limpio. Se eligió el segundo: **«historial» es cualquier fila de
`part_item_state_history` o de `part_item_notes`, incluidas las notas ya borradas** (retirar una
nota es un hecho que alguien escribió), y con alguna se rechaza con un 23514 y la cuenta («ya tiene
historial (1 movimiento(s) de fase, 0 nota(s)). Movelo a una fase final»): un repuesto que ya
recorrió el flujo no se borra, se mueve a una fase final (PERDIDO, ENTREGADO…) para sacarlo del
camino. Es la **única puerta** (`part_items` sigue sin DELETE directo), bloquea la fila **antes** de
contar (serializa con `change_part_item_state`, que también la bloquea: un movimiento que entra
mientras tanto no se cuela entre el conteo y el borrado), audita `part_item_deleted` en la misma
transacción y traduce el 23503 de los hijos futuros (documentos B6, compras B7) como
`delete_part_project`. «Más allá del alta»: el alta no escribe historial (un `INSERT` por la política
no crea fila en `part_item_state_history`; el historial sólo lo escribe la RPC de cambio de fase), así
que «sin historial» y «sin historial más allá del alta» coinciden hoy; si B13 (el importador) o un
trigger de alta llegaran a escribir una primera entrada, la regla tendría que contar «más de una».
La línea de tiempo muestra el alta como «Repuesto cargado» sacándola de `created_at`, no del
historial.

**Una nota la modifica quien la escribió, también en la base.** El pedido dice «borrarla
suavemente si sos el autor». La política de UPDATE de `part_item_notes` sólo pide
`parts.project.write` (lo que le sirve a cualquiera que escriba, para agregar), así que hacerlo
sólo en la acción dejaba a cualquier escritor borrar —o reescribir— la nota de otra persona
llamando a la API. `trg_part_item_notes_author` (BEFORE UPDATE, `SECURITY INVOKER`) rechaza con 42501
cambiar `body`, `happened_on` o `deleted_at` si quien escribe no es el autor. **No mira
`created_by`**, a propósito: el `ON DELETE SET NULL` de un perfil borrado actualiza esa columna con
la identidad de quien lo borra, y bloquearlo impediría borrar perfiles (la sonda lo prueba). Sin
sesión (`service_role`, migraciones) no se aplica. Una cosa que la sonda de B3a daba por buena
cambió con esto: «con `parts.project.write` se puede borrar suavemente una nota» sembraba la nota
con el **owner** de autor y la borraba un asesor; con la regla nueva eso es justo lo que se rechaza.
**Se corrigió la sonda** (`part-projects-probe.ts`: la nota de ese caso la escribe el asesor que la
borra), no el snapshot a mano: el único cambio del snapshot en la sonda de B3a fue ese caso pasando de «ok» a 42501 con
el mensaje del trigger, y regenerado sobre una base reseteada sale idéntico.

**La hoja se edita como el Excel, con las reglas dichas.** Enter, F2 o un clic abren una celda;
teclear un carácter también (texto, fecha y número); Tab pasa a la de al lado, Enter baja por la
columna, las flechas se mueven (`lib/sheet-grid.ts`, puro y con tests); Esc cancela; **se guarda al
salir de la celda y una sola vez**: el Enter y el blur que le sigue no duplican el guardado (una
guarda `settled` por celda; el test la ejerce con los dos eventos en el mismo lote de React y se
probó **mutando la guarda**: sin ella, dos tests se ponen en rojo). Las **fechas se teclean
`dd/mm/aaaa`**, no con `<input type="date">`: esa partiría la fecha en tres segmentos que Tab recorre
uno a uno y rompería el avance entre celdas. El foco se mueve **de inmediato** si el destino ya
existe: con `setTimeout` un Tab o una flecha repetidos encontraban el foco donde estaba antes (lo
encontró el e2e del teclado: tres ↑ seguidos se quedaban en el último repuesto).

**Guardar es optimista y gana la última, sin bloqueo.** El pedido: «dos personas editan la misma
celda y gana la última, pero el que pierde se entera al recargar». `updatePartItemField` es un
`UPDATE` de **esa columna** sin versión, así que dos personas que editan celdas **distintas** del
mismo repuesto no se pisan, y en la misma celda queda lo último. El valor se ve al instante
(`useOptimistic`) y, si la action falla (el repuesto ya no existe, no hay permiso), vuelve a lo que
decía **con un aviso**; un valor inválido (una fecha que no existe, una cantidad de 0) avisa y no
llega a guardarse. No hay realtime: lo que no se ve en vivo se ve al recargar, que es lo pedido. La
validación (`coerceItemFieldValue`) es **una sola función** para el cliente y la action. El
repuesto en una fase final **sigue editable en sus datos**: la fase decide qué se puede mover, no
qué se puede corregir.

**La fase no es una celda: se cambia con `change_part_item_state`, y el motivo queda a la vista.**
La celda de la fase ofrece sólo los destinos con transición desde la actual y manda la fase en que
se vio el repuesto (`p_expected_state_id`): otra persona lo movió antes → `PT409`, reconocido por el
código. Cuáles puede **de verdad** usar quien mira lo sigue decidiendo la base (roles de la fase,
requisitos). Si rechaza, el motivo es un `role="alert"` sobre la hoja (o dentro del drawer), no un
toast que se va. Mover depende **sólo** de `parts.item.advance` y editar sólo de
`parts.project.write`: quien tiene una sin la otra hace sólo eso (el pedido: «sin write, todo en
solo lectura; sin advance, no se mueve»).

**`returnTo` y el drawer.** «Volver» de la ficha es un `Link` a `returnTo ?? /repuestos`, no
`router.back()` (CLAUDE.md: el historial tiene pasos intermedios, y acá además el drawer abre y
cierra entradas). El drawer ofrece su propio «Volver» **sólo si era la entrada** (se llegó con
`?item=` desde la hoja de pedidos, que enlaza a cada repuesto con su URL como `returnTo`); si se
abrió desde dentro de la ficha no lo ofrece, cerrarlo deja la ficha y el `returnTo` sigue en la URL.
Abrirlo escribe una entrada en el historial del navegador (Atrás lo cierra); cerrarlo la
reemplaza. Esc dentro de una celda abierta cierra la celda, no el drawer.

**`XCell` ganó cinco props, todas opcionales** (`compact`, `empty`, `onClear`, `formatDisplay`,
`typeToEdit`): lo que le faltaba para ser una celda de hoja en vez de una de formulario. Los
cotizadores no las pasan y se ven y se comportan igual (los tests existentes, sin diff, y nueve
nuevos). El precio vacío se ve `—`, no `0`: un 0 es un valor (`_part_item_field_is_set` lo cuenta
como cargado), y confundirlos sería declarar un precio que nadie puso.

**Cerrar un proyecto no lo esconde de `/repuestos`.** Cerrar (`closed_at`) archiva y se puede
reabrir; la hoja de pedidos muestra todos y marca el bloque «Cerrado». Ocultarlos por defecto es una
decisión de listado (con su filtro y su estado vacío) que B4a dejó explícitamente para cuando
`closed_at` tuviera pantalla; no se tomó acá.

**Lo que no se hizo.** Los campos de sobrante (`surplus_at`, `surplus_note`) no están en el
drawer: son del stock (B8) y ahí tendrán su acción, no una celda suelta; la llegada del vehículo en la
fila separadora (B5); las secciones de
cotizaciones, compras y pagos, y documentos (B6, B7, B10: «sin marcadores vacíos»); realtime en la
hoja; cerrar el hueco de `vehicle_id` que B4a dejó anotado (la acción «Actualizar datos del
vehículo» lee el vehículo por la RLS de quien actúa, pero un `vehicle_id` ajeno por la API sigue sin
trigger).

**Verificación.** Sobre `supabase db reset` limpio con la CLI instalada (2.109.1, árbol
principal): `bash scripts/rbac-smoke.sh` con `FAIL=0 · ROLE_GATE MISMATCH=0` (117 tablas con RLS,
cero residuo) y `--check` con `baseline.csv` y `baseline-policies.sql` idénticos (el único cambio de
baseline es la sonda 88, `delete_part_item`); `pnpm verify:leaks` en `136 OK · 0 FAIL` (F11 extendido
a `delete_part_item` y a la guarda de notas); `gen:sql-snapshot` idéntico tras el reset; `pnpm
test` 2777 tests en verde; `typecheck`, `lint` y `build` en 0 errores y 0 warnings; y la suite e2e
completa —57 tests— **dos veces seguidas** sobre el código final (4,8 min cada una), cada una con
su propio servidor en el 3210. El rbac-smoke se midió **antes** de cualquier e2e sobre esa base.

## 2026-10-02 — B5 de repuestos-y-flujos: la llegada del vehículo (la marca en `vehicle_states`, `part_projects_vehicle_status`, el dato `project.vehicle_arrived` y la política aditiva de `vehicle_transport`)

B5 de `docs/repuestos-y-flujos.md` §12 (la regla en §8, el catálogo de datos en §2.3, la papelera
en §7). Una migración (`20261002270000`), la capa de datos, la casilla del inspector, la llegada en
la fila separadora de `/repuestos` y la tarjeta del proyecto, y de paso el filtro «Incluir
cerrados». El README de `repuestos` («La llegada del vehículo (B5)») describe lo que existe.

**`update_vehicle_state` está en producción: se tocó con inserciones y nada más.** La migración lo
reemplaza (`CREATE OR REPLACE`, misma firma, su `REVOKE` repetido) desde el cuerpo vigente, el de
`20261002220000` con su `PT409`, y **no se quitó ni se cambió una sola línea**: se sumaron la clave
en la allowlist, su variable, su lectura del patch, su término en la comparación de «sin cambios»,
su columna en el `UPDATE`, la desmarca de la fase anterior y la clave en los dos conjuntos de
auditoría. Lo fija `configuracion/lib/vehicle-state-arrival.test.ts`, que compara los dos
archivos línea por línea (las líneas vigentes sobreviven enteras y en orden; lo agregado es una
lista literal) y comprueba que ninguna migración posterior la redefine y que el catálogo trae el
cuerpo de este archivo. La conducta nueva la mide una sonda (`part-vehicle-arrival-probe.ts`) con
actores reales: marcar, marcar otra (la primera se desmarca), repetir (no escribe ni audita), sin
`logistics.state_config.write` (`42501`), con una versión vieja (`PT409`), el índice único como
respaldo (`23505`) y que el resto del patch —otro campo, clave desconocida `22023`, nombre vacío
`23514`— sigue igual.

**Marcar otra fase desmarca la anterior, y esa también se audita.** Un índice único parcial
(`vehicle_states_parts_arrival_uq`, sobre `(true) WHERE counts_as_parts_arrival`) no se puede
diferir, así que la RPC desmarca antes de marcar, en la misma transacción. La fase desmarcada
cambia (y su `updated_at`), así que recibe su propia fila `state_updated` con el juego completo de
claves en `old_data` y `new_data`: sin ella el «Historial de cambios» diría que una fase dejó de
contar sin que nadie lo hiciera. Costo asumido: quien edita esa otra fase en otra pestaña recibe un
`PT409` la próxima vez que guarda (su `updated_at` cambió de verdad).

**La fecha es la primera entrada del historial a esa fase exacta, en el día de Bolivia.**
`part_projects_vehicle_status` toma el `min(changed_at)` de las entradas con `to_state_id = la
marcada` y lo lleva a `America/La_Paz`: una entrada a las 02:00 UTC es del día anterior en Bolivia
(la sonda lo fija con una marca escrita a mano). Nunca «esa o una posterior por `sort_order`»:
reordenar las fases no mueve ninguna fecha (la sonda lo prueba moviendo la fase al final del
orden). **El orden sólo decide el «pasó»**: un vehículo sin entrada a la fase pero en ella o más
adelante se muestra «pasó, sin fecha registrada». Esa es la única lectura posible de «más
adelante», y tiene un costo que se deja escrito: una fase final que no es una entrega (Subasta
perdida, Cancelado) tiene `sort_order` mayor que la de llegada, así que un vehículo que terminó ahí
sin pasar por la fase marcada también se lee «pasó». **(Esto resultó ser un bug, no un costo
asumible: ver «B5, corrección» más abajo.)** Es la regla del diseño; no se inventa una
fecha, que es lo que importa. La sonda deja constancia de que mover la fase marcada al final
vuelve «pendiente» a un vehículo que antes «pasó» —lo único que depende del orden—.

**Una sola regla, y el filtro de la papelera está en el cuerpo, no en la RLS.** La regla corre en
dos contextos: como quien mira (la hoja y la tarjeta; la función es `SECURITY INVOKER`, así que no
entra en `trash-readers.ts`) y **dentro de `change_part_item_state`, que es `SECURITY DEFINER` y
corre como `postgres`**: ahí la RLS de `vehicles` no se aplica y un vehículo en la papelera se
vería. Para que los dos contextos den lo mismo, `v.deleted_at IS NULL` está escrito en el cuerpo
(la Red 2 lo ve: la función lee `vehicles` y la sonda de requisito prueba el caso). Un vehículo en
la papelera usa la fecha **manual** y **ignora su historial**, aunque tenga la entrada a la fase:
es la regla de §8 («externo o ilegible: la manual»), y la sonda tiene el caso con historial.

**La política aditiva de `vehicle_transport`.** `vehicle_transport: leer desde repuestos`
(PERMISIVA, `SELECT`, `authenticated`): `parts.project.read` **y** un proyecto que vincule ese
vehículo. Los tres casos del pedido están medidos con actores reales, más dos que se agregaron
porque son la manera en que una política así se pasa de lista: con un proyecto sí, sin proyecto no,
sin la clave no; **nunca escribe** (`UPDATE` toca 0 filas, `INSERT` da `42501`) y **nunca la
papelera** (la RESTRICTIVE sigue combinándose con `AND`: ni el dueño lee el transporte de un
vehículo en la papelera). También entró como F14 de `pnpm verify:leaks`, con la premisa medida
(antes de que exista el proyecto, quien sólo tiene la clave no lo ve). El primer intento de F14
dio dos FAIL **que no eran de la política**: las secciones anteriores de ese script le dan a
Diego roles aditivos de prueba y todo vive en una sola transacción, así que F13 le había dejado
`parts.project.read`; F14 le quita los roles `leak_probe_*` antes de medir «sin la clave». Se
probó que era eso (el mismo FAIL desaparece al quitárselos y el control positivo no cambia), no se
declaró previo.

**`project.vehicle_arrived` se cumple con «pasó».** El requisito pide que el vehículo haya
llegado, no que se sepa cuándo: `arrived` (fecha del historial o manual) y `passed` lo cumplen;
`pending` y `unconfigured` (ninguna fase marcada) no. La etiqueta «Llegó el vehículo» sale del
catálogo y el mensaje es el de siempre (`Faltan datos obligatorios para "X": Llegó el vehículo`).
La clave entró al catálogo de la base (`_part_state_requirement_fields`, 15 filas), a su espejo TS
(`PART_FLOW_FIELDS`, comparado por pares) y a la rama del evaluador. La sonda de B3b mide las
ramas `item.*` contra un ítem completo y uno vacío; `project.vehicle_arrived` no depende de la fila
del ítem sino de la llegada, así que la mide la sonda de B5 (se restringió la de B3b a `item.%`).

**La fecha manual no se guarda para un vehículo legible.** `setPartProjectArrivalDate` rechaza
guardarla si el proyecto tiene un vehículo que se puede leer: nada la leería, y un dato guardado
que no cuenta es una trampa para el día que ese vehículo vaya a la papelera y reaparezca. La
tarjeta sólo ofrece el formulario para un externo o un vehículo ilegible, a quien tiene
`parts.project.write`.

**«La hoja del proyecto» es la tarjeta, no una columna.** El pedido llamó «columna» a la llegada
en la hoja del proyecto, y B4b había dicho que iba «en la fila separadora». Se resolvió así: en
`/repuestos` va en la fila separadora (como el Excel), y en el proyecto va como la tarjeta
«Llegada del vehículo» arriba de la hoja. **No es una columna de `PEDIDOS_COLUMNS`**: la llegada
es un dato del proyecto y no de cada repuesto (se repetiría idéntica en cada fila), y esa lista es
exactamente la del Excel, fijada por un e2e y recorrida por el teclado de la hoja. Si se quiere
una columna igual, es agregarla ahí y a la grilla, y se decide aparte.

**Los proyectos cerrados se ocultan por defecto de `/repuestos`** (revierte lo que B4b dejó
dicho: «cerrar no lo esconde»). `?cerrados=1` («Incluir cerrados» en el panel) los trae, con su
marca. Es un filtro **del proyecto**, no del repuesto: no cuenta como `hasItemFilters`, y un
proyecto sin repuestos sigue apareciendo. Si sólo hay cerrados la hoja no queda en «nada
cargado» (la guía de arranque): queda en el vacío del filtro, que ahora dice que los cerrados no se
muestran. El e2e de B4b que decía «en la hoja de pedidos sigue, con su marca» **se corrigió a
propósito** (por defecto no está; con `?cerrados=1` está), no se ajustó a ciegas; el texto de la
confirmación de «Cerrar proyecto» también cambió.

**`rbac-smoke`: una sonda nueva (89) y una línea de baseline.** La función nueva es `INVOKER` y
`anon` no tiene por qué ejecutarla; sin sonda nadie notaría si naciera sin su `REVOKE`. Contra
`HEAD` la baseline cambia en dos cosas: `policies_public` 297 → 298 (la política aditiva) y la
fila `anon_rpc,anon,part_projects_vehicle_status` (`no_grant`); `baseline-policies.sql` suma esa
política. La sección `state_transition` no cambió ni una línea (`git diff` sin una sola línea
que la mencione).

**Lo que no se hizo, a propósito.** Avisar al equipo de repuestos cuando el vehículo llega
(extender `notify_vehicle_state_change`) sigue fuera de alcance (§13). `project.client_paid`
espera a B7. No hay filtro por llegada en `/repuestos` ni orden por ella: no se pidió, y la regla
ya existe para hacerlo cuando se pida. El e2e usa fases y un vehículo propios (nada del seed se
marca ni se toca) y no deja ninguna fase marcada al terminar.

**Un e2e de B4b que flakeaba, y por qué no era de B5.** La primera corrida completa dio 3
fallos: dos eran de B5 (un `check()` sobre una casilla que se confirma contra el servidor, y mi
tarjeta repetía el texto «Vehículo externo» que un e2e de B4b busca con `getByText`: se
reescribió la tarjeta, no el e2e viejo) y el tercero era «desde el drawer: con nota…», de B4b.
Ese **no se declaró previo sin probarlo**: sobre `HEAD` limpio con `supabase db reset`, el mismo
par de tests falló 1 de 2 veces. Causa: el test actuaba 60 ms después de abrir el drawer; los
`router.refresh()` de la celda y del movimiento salían antes de que terminara la navegación a
`?item=` y refrescaban la URL vieja, sin el `?item=`, así que el drawer se quedaba en «Cargando la
línea de tiempo…» (el movimiento sí se hacía: historial 1 y fase destino en la base). Ahora el test
espera la línea de tiempo (la señal de que la navegación terminó) antes de actuar: 6 de 6, contra 2
de 6 antes. No es un hueco que se vea a mano (nadie opera a 60 ms), y no se tocó el código de la
pantalla.

**Verificación.** Sobre `supabase db reset` limpio con la CLI instalada (2.109.1, árbol
principal; el contenedor de Kong se reinició después del reset porque quedó con la IP vieja de
auth): `bash scripts/rbac-smoke.sh` con `FAIL=0 · ROLE_GATE MISMATCH=0` (117 tablas con RLS, cero
residuo, 3450 líneas de CSV) y `--check` con `baseline.csv` y `baseline-policies.sql` idénticos —
medido **antes** de cualquier e2e sobre esa base—; `pnpm verify:leaks` en `143 OK · 0 FAIL` (F14
nueva, 7 chequeos); `gen:sql-snapshot` idéntico tras el reset (`snapshot-freshness` verde contra la
base viva); `pnpm test` 2836 tests en verde; `typecheck`, `lint` y `build` en 0 errores y 0
warnings; y la suite e2e completa —61 tests— **dos veces seguidas** sobre el código final (4,9 y
5,0 min), cada una con su propio servidor en el 3210, sin dejar ninguna fase marcada ni fixture
en la base.

## 2026-10-02 — B5, corrección: un vehículo que terminó sin pasar por la fase de llegada no llegó (`status = 'ended'`)

**El bug.** `part_projects_vehicle_status` (B5) leía «pasó, sin fecha registrada» cuando el
vehículo estaba en una fase con `sort_order` mayor que la marcada como llegada y no tenía entrada
del historial a ella. «Más adelante por `sort_order`» incluye a las finales que no son una entrega:
**Subasta perdida (35) y Cancelado (999)**. Y el evaluador de `project.vehicle_arrived` cumple con
`arrived` **o** `passed`. Resultado: los repuestos de un vehículo cancelado, que nunca llegó,
avanzaban de fase. La entrada de B5 había dejado esto escrito como «costo asumido» de la regla del
diseño; fue un error de juicio: el costo no era de lectura (una etiqueta equivocada) sino de
**comportamiento** (un requisito que se da por cumplido sin estarlo). Lo señaló el dueño al revisar
B5, no una red.

**La corrección** (`20261002280000`): un status más, `ended`, que se decide **por `is_final` y antes
del orden**:

| Situación                                                   | status                 |
| ----------------------------------------------------------- | ---------------------- |
| hay entrada del historial a la fase marcada                 | `arrived` (con fecha)  |
| está en la fase marcada, sin historial                      | `passed`               |
| está en una fase **final** y nunca pisó la marcada          | **`ended`** (no llegó) |
| está más adelante por `sort_order` en una fase **no** final | `passed`               |
| si no                                                       | `pending`              |

- **No cumple el requisito.** El evaluador no cambió: su lista es `arrived`/`passed`, y `ended` no
  está en ella. Un test fija que el cuerpo del evaluador no nombra `'ended'`.
- **Si llegó y después terminó en la final, llegó.** Un vehículo con entrada a la fase marcada y
  hoy en Cancelado es `arrived` con su fecha: la fecha manda sobre el estado actual.
- **No depende del orden.** Una final que queda _antes_ de la marcada por `sort_order` tampoco es
  «pendiente» (decía «Aún no llegó» de un vehículo en Subasta perdida): terminó. La sonda mueve la
  fase marcada al final del orden y las dos finales siguen `ended`.
- **Se dice, con el nombre de la fase**: `No llegó (terminó en Cancelado)` en la fila separadora
  de `/repuestos` (rojo) y en la tarjeta del proyecto (`badge-rust`, con una explicación y sin
  formulario de fecha). Para eso la función gana una columna de salida, `ended_in`; `CREATE OR
REPLACE` no puede cambiar las columnas de un `RETURNS TABLE`, así que es `DROP` + `CREATE`, con
  su `REVOKE … FROM anon` estático y los `GRANT` de antes en el mismo archivo. Nada dependía de la
  función en `pg_depend` (el evaluador es `LANGUAGE sql` con cuerpo de texto).

**Lo que sigue siendo un costo, y esta vez es de otro tipo.** `vehicle_states` no tiene una marca
que distinga una final que es entrega (**Entregado**, 130) de una que no. Un vehículo **entregado**
que llegó allí saltándose la fase de llegada (una transición lo permite, o se cargó directo en
Entregado) también se lee `ended`. Falla hacia el lado **seguro** —no deja avanzar repuestos— y se
ve, con el nombre de la fase, en la hoja y en la tarjeta; pero es un falso «no llegó» sobre un
vehículo que sí llegó. Si se da en la práctica, la salida es una marca en `vehicle_states` («esta
final no es una entrega»), no volver al orden. No se agregó ahora: es una pantalla y una columna
que nadie pidió, y el caso exige una transición que se salta la fase de llegada.

**Pruebas.** La sonda de B5 gana dos fases finales (una después de la marcada, una antes) y tres
vehículos: terminó sin llegar (después), llegó y después terminó, terminó sin llegar (antes). **Medido** corriendo la
sonda nueva contra el cuerpo viejo de la función (en una transacción que se deshace): el que
terminó en la final _posterior_ era `passed` y **su ítem avanzaba** (el bug); el de la final
_anterior_ era `pending` («Aún no llegó»: bloqueaba, pero decía otra cosa); el que llegó y
después terminó era `arrived` y avanzaba (correcto). Con la función nueva los dos «terminó sin
llegar» son `ended` y su ítem da `Faltan datos obligatorios … Llegó el vehículo`; el tercero sigue
`arrived`. El espejo TS
(`describeArrival`) y la tarjeta tienen su caso.

## 2026-10-02 — B6 de repuestos-y-flujos: los documentos de un repuesto (`part_item_documents`, las políticas de `storage.objects` por prefijo, el refcount y la cuenta real de documentos)

B6 de `docs/repuestos-y-flujos.md` §12 (diseño en §6.4, la cuenta en §2.2). La migración es
`20261002290000`; el README de `repuestos` («Documentos de un repuesto (B6)») describe lo que existe.

**Lo que más pesó: las políticas de logística están en producción.** `logistics.document.write`
sube y borra en `vehicle-files` todos los días, y B6 las acota a «no `parts/`». Tres decisiones
para no romper nada:

- **Se alteran, no se reemplazan** (`ALTER POLICY`): una sola sentencia por política, sin un
  instante sin política y sin que cambie un nombre.
- **El nulo cuenta.** `storage.objects.name` es nullable; con `NOT starts_with(NULL, …)` = NULL la
  política habría dejado de dejar pasar algo que hoy deja pasar. Se escribe
  `NOT COALESCE(starts_with(name, 'parts/'), false)`. Nadie sube un objeto sin nombre, pero «cada
  cosa que hoy se puede, se puede» no admite excepciones por inverosímiles, y la sonda lo mide.
- **El encabezado de la migración trae la consulta de solo lectura** que cuenta los objetos de
  `vehicle-files` cuyo nombre empieza con `parts/` (`starts_with(name, 'parts/')`, el mismo
  predicado de las políticas). Tiene que dar 0 en producción antes del deploy: lo único que
  logística pierde es ese prefijo, así que si hoy hubiera un objeto ahí lo perdería sin aviso. Los
  nombres de logística empiezan con un uuid o con `shipments/`, así que 0 es lo esperado. Un test
  fija que la consulta siga en el encabezado.

**«Todo lo de hoy se sigue pudiendo», medido y no leído.** La sonda `part-storage-probe.ts` ejerce
cada operación (leer, subir, modificar, borrar, y mover un objeto hacia o desde `parts/`) con cada
actor real (dueño, admin, un asesor sin claves, tres asesores con un rol aditivo temporal —sólo
logística, sólo repuestos, ambas— y `anon`) sobre siete nombres de objeto (cuatro «de afuera» que
se parecen al prefijo sin serlo: `parts-sonda/…`, `partsx.pdf`, `Parts/…` y uno anidado; uno nulo; y
el de repuestos). **Se corrió sobre las políticas VIEJAS antes de escribir la migración y otra vez
sobre las nuevas: las 105 celdas de «fuera de `parts/`» son idénticas.** Lo que cambió es sólo lo que
tenía que cambiar: logística sin repuestos ya no sube, modifica ni borra en `parts/` (ni mueve hacia
o desde ahí) y repuestos sin logística sólo toca `parts/`. Los valores de «hoy» del test
(`part-storage.sql-parity.test.ts`, tabla `TODAY`) son los de la medición vieja, no los del SQL nuevo.
El prefijo es exacto (`parts/`, con barra y en minúsculas); lo que sólo se le parece sigue siendo de
logística.

**La lectura no cambia.** `vehicle_files_select_auth` sigue abierta por bucket (los archivos se sirven
con URL firmada, que necesita ese SELECT). Pero la pantalla no firma en el navegador: pide la URL por
**id de documento** a `/api/repuestos/documento-url` (el patrón de `/api/logistica/file-url`), la RLS de
`part_item_documents` decide quién la recibe y la ruta del objeto no viaja al HTML. Sin eso, quien
conociera una ruta firmaría cualquier objeto del bucket.

**La tabla.** `part_item_documents` es el formato de `vehicle_documents` (estado, borrado suave,
revisión) con `part_document_types`, **sin** `url`, `issued_at`, `received_at` ni `is_client_visible`
(son de la logística aduanera y del portal del cliente; ningún lector de repuestos los usaría). Tres
cosas distintas a `vehicle_documents`, a propósito:

- **El cliente no escribe quién hizo qué.** GRANT por columna (el patrón de `part_items`): inserta
  item/tipo/estado/archivo/notas y modifica sólo estado y notas. `uploaded_by`, `reviewed_by` y
  `reviewed_at` los sella un trigger con `auth.uid()`; el borrado suave es la RPC. En
  `vehicle_documents` el cliente manda su propio `uploaded_by`/`reviewed_by`.
- **Sin DELETE.** Ni GRANT ni política; borrar es `delete_part_item_document` (suave, DEFINER, gate
  `parts.document.write`). Las FK hacia el repuesto y hacia el tipo son `RESTRICT`: un repuesto o un
  tipo con documentos no se borra, y `delete_part_item` y `delete_parts_catalog_entry` ya traducían
  ese caso (la segunda cuenta la referencia sola, sale de `pg_constraint`).
- **La ruta se verifica.** Un `CHECK` exige `parts/` y que el tercer segmento sea el id del propio
  ítem: un documento no puede apuntar al archivo de otro ítem ni a uno de logística.

**Las cuatro capas contra huérfanos.** (1) Commit diferido: los `File` viven en el estado del panel
y se suben al apretar «Subir». (2) Rollback si la fila falla. (3) **Refcount, y acá hay una decisión:**
el rollback no borra a ciegas, le pregunta a la base (`storage_object_refcount`) antes; si la fila SÍ
se escribió y lo que se perdió fue la respuesta, borrar el objeto dejaba un documento roto. Ante un
error al contar o una cuenta que no es un número, el objeto se queda (desconocido no es cero; es el
patrón de `cleanupOrphanOfficeObjects`). (4) La cascada no existe, porque el registro no se puede
borrar y borrar un documento no toca Storage —como `vehicle_documents`: un archivo aprobado que
habilitó una fase es evidencia—. Esto último **deja una tarea de mantenimiento pendiente igual que
la de logística** (limpiar objetos de filas borradas), que sigue sin existir. No se comprimen
documentos.

**El evaluador.** La rama de documentos que B3b dejó como «nunca se cumple» (`(0 de m)`) se
reemplaza por la cuenta real, **con el mismo bloque que `change_vehicle_state`** (A5b): aprobados,
vivos, del tipo, de un formato admitido, entre `min_files` y `max_files`; un `mime_type` NULL cuenta.
Tres redes la fijan: (a) **comportamiento**: los mismos 21 casos pasan por los dos flujos —con el
mismo nombre de fase y de tipo— y devuelven **el mismo código y el mismo mensaje, byte a byte**
(0 diferencias); (b) **texto**: el bloque de repuestos, una vez traducidos los nombres de tablas,
alias y parámetros, es igual al de vehículos; (c) **el resto de `change_part_item_state` no cambió**:
sacado el bloque de documentos, las demás líneas son idénticas a las de `20261002220000`, línea por
línea. El espejo TS (`lib/item-documents.ts`, para dibujar «PDF · 2 a 4» y el indicador) recibe los
mismos 21 casos y tiene que dar el mismo veredicto. Consecuencia en tests viejos: los seis de B3b que
fijaban la rama provisoria («0 de m», «B6 la reemplaza») se actualizaron —no porque fallaran por
accidente sino porque eran el único registro de que esa rama era temporal—, y el requisito de
documento pasó de `divergences` a `twins` en la sonda gemela: con la cuenta real, repuestos y
vehículos dicen lo mismo.

**Pantalla.** El panel de documentos va en el drawer entre la fase y los campos (son lo que destraba
la siguiente): muestra lo que pide **cada fase a la que el repuesto puede ir** —no sólo «la» próxima:
con un flujo lineal es una, y con bifurcaciones cada destino con requisitos es un grupo—, con
«PDF · 2 a 4» y «1 de 2 aprobados · 1 por revisar», los archivos de cada tipo y «Otros documentos».
**El tipo se fija antes de elegir el archivo** (desde su requisito o eligiéndolo primero; es el
criterio de `TypedUploadButton`: elegir archivo y para qué sirve en el mismo gesto es cómo un título de
propiedad termina clasificado como factura). En la hoja, un clip por repuesto con «1/2» (verde si están
todos, cobre si falta alguno): **no es una columna** (`PEDIDOS_COLUMNS` sigue siendo la lista del Excel).
La columna fija pasó de 36 a 64 px para alojarlo. El mensaje de la base conserva su detalle de vehículos
(`… (sólo application/pdf)`), que no es lo más amable pero es lo que ya dice el flujo de vehículos en
producción; la pantalla muestra el formato en claro.

**Lo que los tests encontraron (y no estaba en el pedido).** (1) Un `key={item.id}` repetido entre
hermanos del drawer —mi panel y el de campos— que React avisaba en la consola del servidor de e2e: el
spec lo mostró, los tests de unidad no. (2) El panel descartaba en silencio un archivo inválido al
subir los demás; ahora queda a la vista con su motivo. (3) `safeObjectName` tomaba el punto de `../`
como extensión. Los tres están arreglados con su test. Un cuarto, de forma: «Otros documentos» anidaba un `<div>` dentro de un `<ul>`.

**`ALTER POLICY` sobre `storage.objects` en producción.** Pide ser dueño de la tabla, lo mismo que
`CREATE POLICY`, que las migraciones `20260911180000` y `20260911190000` ya usan sobre esa tabla: si
una anda en producción, la otra también. Es la única suposición que el local no puede probar.

**Orden de despliegue.** La base va primero y es compatible con la UI de antes (que no conoce los
documentos): `change_part_item_state` cuenta archivos, no hay ninguno, y un requisito de documento
sigue bloqueando como antes; logística no se entera. La consulta del encabezado, antes.

**Lo que no se hizo, a propósito.** No hay auditoría de subir/aprobar/borrar documentos (los valores de
`log_action` van en su propia migración; vehicle_documents tampoco la tiene y el pedido no la incluye);
ningún estado `pending` se crea hoy (queda en el CHECK por fidelidad al formato); no hay «reemplazar»
un documento ni borrar objetos de Storage (sería la limpieza de huérfanos que logística también debe);
`delete_part_item` no cuenta documentos en su mensaje (lo frena la FK, con el texto genérico que B4b
previó); y la lista del proyecto se lee hasta el tope de la API (1000 archivos), sin paginar ni realtime
—se relee con `router.refresh()`—. B7 (compras y pagos) es lo que sigue; no se empezó.

**Verificación.** Sobre `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal):
`bash scripts/rbac-smoke.sh` con `FAIL=0 · ROLE_GATE MISMATCH=0` (118 tablas con RLS, cero residuo,
3473 líneas de CSV) y `--check` con `baseline.csv` y `baseline-policies.sql` idénticos y ninguna línea
con `FAIL` ni `MISMATCH` aparte del resumen —medido **antes** de cualquier e2e sobre esa base—;
`pnpm verify:leaks` en `156 OK · 0 FAIL` (F15 nueva, 13 chequeos; **probada contra una mutación**:
con las dos políticas de insertar revertidas a su forma vieja, F15 marca exactamente los dos cruces
de prefijo); `gen:sql-snapshot` idéntico en dos corridas seguidas y `snapshot-freshness` verde contra
la base viva; `pnpm test` 2983 tests en verde (los de purga y papelera incluidos); `typecheck`,
`lint` y `build` en 0 errores y 0 warnings; y la suite e2e completa —66 tests, cinco nuevos—
**dos veces seguidas** sobre el código final (5,3 y 5,4 min), cada una con su propio servidor en el
3210, sin dejar ni un documento, ni un objeto en `parts/`, ni una fase o tipo de prueba en la base.

## 2026-10-03 — B7 de repuestos-y-flujos: compras, pagos del cliente y el margen por moneda (`part_purchases`, `part_project_payments`, `parts.cost.*` y el dato `project.client_paid`)

B7 de `docs/repuestos-y-flujos.md` §12 (diseño en §6.5 y §6.7; decisiones #2 y #9 de §14, respondidas por
el dueño el 2026-10-02 y anotadas en el doc antes de empezar). La migración es `20261002300000`; el README
de `repuestos` («Compras y pagos (B7)») describe lo que existe.

**La regla que no se puede romper: sin `parts.cost.read` ninguna llamada a la API devuelve un costo.**
No se confió en que «las dos tablas tienen RLS»: se la probó por **todas las puertas de lectura**, de tres
maneras que se refuerzan.

- **Un barrido del catálogo** (`part-cost-probe.ts`): para cada tabla, vista y vista materializada de
  `public` **y `web`** (128 relaciones, no sólo las de repuestos), y con las columnas que ese actor puede
  leer, se cuentan las filas cuyo JSON contiene un valor **centinela** (montos y una descripción
  sembrados que nada más del sistema contiene). Corre como el admin, un escritor (`parts.cost.write` sin
  leer) y un asesor sin claves: cero aciertos, cero relaciones que fallen al leerse. **Control positivo**:
  como el dueño y como un lector aditivo, el mismo barrido encuentra **exactamente** `part_purchases` y
  `part_project_payments`. Sin el control, un barrido ciego pasaría por verde.
- **Cada función que nombra las tablas de costos**, del catálogo y no de un manifiesto
  (`cost_fns` en `build-snapshot.ts`): hoy son tres y están clasificadas a mano en
  `test/sql-parity/cost-readers.ts` (`part_projects_margin`: gate en el cuerpo; `parts_contact_names`: la
  rama del proveedor de una compra pregunta por la clave; `_part_item_field_is_set`: sólo un booleano y sin
  `EXECUTE` para authenticated). Una función nueva que las lea **falla el test hasta que alguien decide
  cómo se cierra** (el criterio de `trash-readers.ts`). Una **vista** o una política de **otra tabla** que
  las nombre no tiene categoría: hoy son cero y el test exige que sigan siéndolo.
- **Las funciones, una por una**, por comportamiento: el margen (`42501` para el admin, el escritor, un
  asesor sin claves **y quien tiene `parts.cost.read` pero no ve repuestos**), `part_projects_vehicle_status`
  (ninguna columna ni valor de costo), `parts_contact_names` (el proveedor que sólo referencia una compra no
  se nombra sin la clave; el de un repuesto sí, como siempre) y el join que haría un
  `select=*,part_purchases(*)`.

La sección **F16 de `pnpm verify:leaks`** repite lo esencial contra el admin del seed (Laura) con el mismo
barrido, y `rbac-smoke` ganó la sonda `anon_rpc` 91 (el margen) y la baseline de las dos tablas.

**Las claves, sólo owner.** `parts.cost.read` y `parts.cost.write` se siembran por `roles.key`, idempotente
(`ON CONFLICT DO NOTHING`), **sólo en `owner`**; el admin no recibe nada por migración. Un test lee el texto
de la migración y exige que la concesión no nombre a `admin` ni a `advisor`. Se registran con el
`enforced_at` real (las dos tablas y el margen), no un «pendiente»: el punto de `part_quotes` que §5.1 también
lista entra con B10.

**La moneda (decisión #9).** Cada monto lleva la suya: `part_items.price_currency`, `part_purchases.currency`
y `part_project_payments.currency` (`USD`|`BOB`, `CHECK`, `USD` por defecto en la base y en la UI). En
`part_items` la columna nace con `DEFAULT 'USD'` **constante**: no reescribe la tabla ni necesita `UPDATE`
(las tablas de producción están vacías; el encabezado de la migración trae la consulta de solo lectura que lo
confirma antes de desplegar: si diera más de 0, esos precios quedarían rotulados USD sin que nadie lo dijera).
**El margen se calcula por moneda**, en la base (`part_projects_margin`), una fila por (proyecto, moneda); no
hay forma de restar monedas distintas porque cada fila es de una sola. El espejo TS (`marginByCurrency`) hace
la misma cuenta y un test lo compara con la sonda.

- **`price` es el total de la línea.** El diseño lo dice en §9.2 («aceptar crea un ítem con precio = total de
  la línea»), pero la columna nunca lo había declarado, y el margen depende de eso: `Σ price − Σ
part_purchases.total`. Quedó escrito en su `COMMENT`. Una compra guarda **costo unitario y total**; el que
  cuenta es el **total** (lo pagado, con envío e impuestos) y el unitario es informativo. Editar la cantidad o
  el unitario arrastra el total **sólo mientras fuera el derivado** (vacío, o igual al producto de antes): un
  total escrito a mano no se pisa nunca.
- **El margen cuenta todos los repuestos del proyecto**, también los de una fase final como «perdido»: el
  esquema no distingue una final que cobra de una que no (la misma limitación que B5 resolvió «del lado
  seguro» para la llegada, que acá no tiene lado seguro). Se documenta; el precio de un repuesto perdido se
  vacía a mano.
- **El total convertido.** **La app sí tiene un tipo de cambio configurado** (`app_settings`: oficial y
  paralelo, en bolivianos por dólar). Se usa **el paralelo** —es la base que la app ya usa en todos los modos
  salvo «oficial» (`EXCHANGE_MODE_BASIS`), y repuestos no tiene un modo propio—, con el nombre que el dueño le
  puso y la fecha de actualización disponible. Va **aparte**, **marcado «aprox.»** y **con la tasa usada**
  («≈ USD 103,10 en total (aprox., a Bs 6,96 por USD (Paralelo))»), sólo cuando hay **las dos monedas** (con una
  sola no hay nada que convertir) y nunca reemplaza a las filas por moneda. Sin tipo de cambio utilizable no se
  convierte y no se inventa una tasa. **Si el dueño prefiere el oficial, o uno propio de repuestos, es una
  constante en `queries/exchange-rate.ts`.** La base no convierte nada.

**El requisito `project.client_paid`.** Se cumple con **al menos un pago registrado** (de cualquier monto y
moneda): una rama más en `_part_item_field_is_set` y una fila más en el catálogo, con los cuerpos de B5 y una
línea cada uno. El evaluador corre como `DEFINER` dentro de `change_part_item_state`, así que lee los pagos
aunque quien mueve el repuesto no tenga `parts.cost.read` (medido: el admin, que lee 0 pagos, mueve el
repuesto de un proyecto con pagos y no el de uno sin ellos). **Su mensaje no filtra montos**: es el formato de
siempre con la etiqueta del catálogo, `Faltan datos obligatorios para "X": El cliente pagó`; la sonda y el e2e
comprueban que el mensaje no contiene ni un decimal ni una moneda. Un pago de **otro** proyecto no lo cumple.
Cuándo: sólo al **entrar** a la fase (igual que todos): borrar el pago después no hace retroceder a nadie.

**Escribir sin poder leer.** `parts.cost.write` sin `parts.cost.read` **inserta y no ve nada**: la RLS de
lectura manda también sobre el `WHERE` de un `UPDATE`/`DELETE`, así que esa persona no edita ni borra. No se
hizo que una implique la otra: las políticas son las de §6.7 tal cual. La UI y las actions piden **las dos**
(`denyUnlessCanWriteCosts`). La RPC del margen pide `parts.cost.read` **y** `parts.project.read`: quien ve
costos pero no repuestos vería ventas en cero y un margen negativo falso.

**`parts_contact_names` se reemplazó** (`CREATE OR REPLACE`, el cuerpo de B3a más una rama): el proveedor de
una compra es un `contact_companies` como el de un repuesto (§6.6), y la función es `DEFINER` (no pasa por la
RLS de `part_purchases`), así que la rama lleva el gate **escrito en el cuerpo** (`has_permission('parts.cost.read')`).

**La UI.** La sección «Compras y pagos» del proyecto y `/repuestos/compras` comparten **el mismo
`PurchasesPanel`**: una sola hoja editable por vehículo. Para no copiar 100 líneas de teclado se extrajo
`useSheetGrid` de `ItemsSheet` (el movimiento del foco con Tab/Enter/flechas, idéntico; los e2e de la hoja de
repuestos siguen verdes), y las celdas (`ItemFieldCell` y las tres de abajo) pasaron a recibir un `FieldDef`
estructural en vez de un `ItemFieldDef` cerrado: las compras y los pagos las reutilizan, `XCell` incluido. Dos
consecuencias visibles: la hoja de repuestos tiene una columna **«Moneda»** junto a «Precio» (la moneda de
cada monto es su propia celda, y entra en el recorrido con Tab), y el campo `priceCurrency` en el drawer. Sin
`parts.cost.read` la sección **no se dibuja ni se piden sus datos** y `/repuestos/compras` es `notFound()`; el
ítem de la sidebar tampoco.

**Lo que B7 no hace, a propósito.**

- **Sin auditoría por fila.** Las altas, ediciones y bajas de compras y pagos son escrituras directas por RLS,
  como las celdas de `part_items` (que tampoco se auditan fila a fila): quedan `created_by`/`updated_by` y las
  fechas. Un `log_action` por verbo implicaría valores nuevos de enum, etiquetas en `/actividad` y sus
  tonos; es un paso aparte si el dueño lo pide.
- **El mensaje de borrar una empresa no cuenta compras.** La FK `supplier_company_id` es `SET NULL` (no frena
  nada) y contarlas exigiría `parts.cost.read` en un flujo de contactos. Si hace falta, es una RPC.
- **`/repuestos/compras` es sólo de compras**, una página de 20 vehículos con su total por moneda y el de la
  página. §10.2 dice «compras realizadas **y pagos de clientes**»; los pagos viven en la sección del proyecto
  (donde también se ve el margen). Una vista consolidada de márgenes sigue fuera de alcance (§13).
- **Abierto de §14 #4:** qué pasa por encima del último tramo del cotizador (5.000–6.000). La fórmula quedó
  confirmada; B9/B10 siguen pendientes de ese único punto.

**Un test existente que B7 dejó a la vista, y la bisección.** `repuestos-proyecto.spec.ts` «si guardar
falla, avisa y la celda vuelve a lo que había» falló en la segunda corrida completa de la suite. No se
declaró previo: se midió. **Sin B7 (árbol limpio, base reseteada con sus migraciones): 10 de 10 verde. Con
B7: 3 de 10 y 8 de 20 rojo. Con B7 y las dos claves de costos revocadas al dueño (la sección no se
dibuja): 20 de 20 verde. Con B7 y una espera a que terminen las navegaciones antes del borrado: 20 de 20
verde.** El mecanismo: abrir y cerrar el drawer son navegaciones (`?item=`, `shallow: false`) que el
servidor renderiza entera y el router encola; si la última sigue en vuelo cuando el test borra el repuesto
«desde afuera», su lectura ya no lo trae y la fila desaparece (con razón) antes de la aserción. La página
ganaba esa carrera por poco; la sección «Compras y pagos» (sólo con `parts.cost.read`, o sea el dueño que
corre el test) agrega cinco lecturas a cada render (~50 ms medidos, 340 → 400 ms en dev) y la perdió.
Se hizo lo que estaba en nuestra mano: las lecturas de costos van **en paralelo** entre sí y la sección
llega **por streaming** (`<Suspense>`), sin retrasar las del detalle. Eso no alcanzó, porque el router
espera la respuesta entera antes de pasar a la navegación siguiente; la causa real es del test, que daba por
hecho que la navegación anterior ya había terminado. Ahora la espera (`waitForLoadState('networkidle')`) con
un comentario que cuenta esto. **El comportamiento del producto es el correcto**: quien recibe el render
tardío ve que el repuesto ya no está.

**Verificación.** Sobre `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal):
`bash scripts/rbac-smoke.sh --check` con `FAIL=0 · ROLE_GATE MISMATCH=0` (120 tablas con RLS, cero residuo, 3518
líneas de CSV), `baseline.csv` y `baseline-policies.sql` idénticos y ninguna línea con `FAIL` ni `MISMATCH` aparte
del resumen —medido **antes** de cualquier e2e sobre esa base—; `pnpm verify:leaks` en `177 OK · 0 FAIL` (F16
nueva, 21 chequeos; **probada contra tres mutaciones**: con la política de lectura de `part_purchases` abierta
(`USING (true)`) F16 marca la lectura directa, el join y el barrido, para el admin y para un asesor con
`parts.project.read`; con una **vista** `SELECT * FROM part_purchases` sólo la ve el barrido —es el caso que
ninguna prueba por nombre vería—; y con un margen `SECURITY DEFINER` sin gate marca el margen del admin y el
control positivo del dueño); `gen:sql-snapshot` idéntico en dos corridas seguidas y `snapshot-freshness` verde
contra la base viva; `pnpm test` 3076 tests en verde (60 de `part-costs.sql-parity.test.ts`, más `money`,
`cost-fields` y las ampliaciones de `item-fields`/`item-format`/`parts-nav`; el de anon-grants incluido);
`typecheck`, `lint` y `build` en 0 errores y 0 warnings; y la suite e2e completa —70 tests, cuatro nuevos en
`repuestos-costos.spec.ts`— **dos veces seguidas** sobre el código final (6,4 y 6,4 min), cada una con su propio
servidor en el 3210, sin dejar ni una compra, ni un pago, ni un proyecto o fase de prueba en la base. Los cuatro
nuevos: el dueño registra una compra en USD y otra en BOB y ve **dos márgenes** (USD 100 − 60 = 40 y BOB 700 − 300
= 400, sin mezclar), con el total convertido aparte y marcado «aprox.»; el total sigue a cantidad × costo hasta
que se escribe a mano; **el admin no ve la sección ni la ruta** (404) **y la API no le devuelve un costo** (tablas
vacías, embebidos vacíos, el margen `42501`; con el mismo código el dueño sí los ve); y **«el cliente pagó»
bloquea hasta registrar un pago**, con un mensaje sin montos, y el admin —que no lee pagos— mueve el repuesto
cuando ya hay uno.

## 2026-10-03 — B8 de repuestos-y-flujos: contenedores y stock (`part_projects.kind`, `mark_part_item_surplus`, `move_part_item_to_project`, `part_container_groups` y el proveedor que ya no se borra en silencio)

B8 de `docs/repuestos-y-flujos.md` §12 (pantallas en §10.2, stock en §6.2 con `surplus_at`/`surplus_note`, decisión
#6 de §14, respondida por el dueño el 2026-10-02: **las dos salidas**). Las migraciones son `20261002310000` (los dos
verbos de `log_action`, **sola en su archivo**: un `ADD VALUE` no se puede usar en la transacción que lo agrega) y
`20261002320000`; el README de `repuestos` («Contenedores (B8)», «Stock y ventas sueltas (B8)») describe lo que existe.

**Un proyecto sin vehículo: una columna `kind`, no «vehicle opcional».** El pedido dejaba elegir la forma. `vehicle_id`
**ya es opcional** —un vehículo externo no lo tiene—, así que «no tiene vehículo vinculado» no distingue una venta
suelta de un externo, y `vehicle_label` es `NOT NULL` para los dos. Hacer opcional lo que ya lo es no decide nada; una
columna con nombre lo dice sin adivinar. `part_projects.kind` es `'vehicle' | 'loose_sale'`, con `DEFAULT 'vehicle'`
**constante** (no reescribe la tabla ni necesita `UPDATE`: las tablas de producción están vacías, y el encabezado trae la
consulta de sólo lectura que lo confirma). Un `CHECK` fija que una venta suelta no tiene `vehicle_id`, `vin` ni
`vehicle_arrived_on`, y un trigger (`BEFORE UPDATE OF kind`) que **el tipo no cambia después de crear**: pasar un vehículo
a venta suelta dejaría a medias su llegada, su VIN y su vínculo.

- **«Venta suelta» en todas las pantallas.** `VehicleDisplay` ganó el modo `loose_sale` y `resolveVehicleDisplay` recibe el
  `kind`; lo muestran igual la fila separadora de `/repuestos` (con «Sin vehículo» y **sin** llegada), la cabecera del
  proyecto (sin «Actualizar datos del vehículo» ni «Llegada del vehículo»), `/repuestos/compras`, el stock y los
  contenedores. `vehicle_label` de una venta suelta es el texto fijo «Venta suelta»: **una pantalla que no supiera del
  `kind` igual lo dice bien** (la de compras mostró «Venta suelta» en el e2e antes de que se le pasara el `kind`; se le
  pasó igual, no se deja a la suerte de un texto).
- **«Llegó el vehículo» en una venta suelta.** Una venta suelta no tiene vehículo que llegue; sin tocarlo, un repuesto
  vendido suelto quedaría trabado para siempre en una fase que pida `project.vehicle_arrived`, sin forma de cargar una
  llegada que no existe. Se reemplazó **`_part_item_field_is_set`** (el cuerpo de B7 con una condición más en esa rama: el
  proyecto es `loose_sale` **o** la regla de siempre). **No se tocó `part_projects_vehicle_status`** (ya se reescribió en B5
  y su corrección): la pantalla no la consulta para una venta suelta y el evaluador la salta.
- **Se crea sólo al vender un sobrante.** No hay un «Nueva venta suelta» suelto en `/repuestos`: el pedido la define como
  una de las dos salidas del stock. Si el dueño la quiere sin repuesto de por medio, es otro modal.

**El stock se escribe sólo por RPC.** B3a dejó `surplus_at`/`surplus_note` con `GRANT UPDATE`; con eso la API marcaría un
sobrante sin nota, sin historial y sin auditoría. Se cerró como `current_state_id`: **sin `GRANT UPDATE` de las dos
columnas** (el test de B3a que lista las columnas no escribibles las nombra ahora), la política de INSERT de `part_items`
exige `surplus_at IS NULL` (un repuesto no nace en stock) y un `CHECK` exige la nota mientras esté en stock (el
encabezado trae la consulta de sólo lectura que tiene que dar 0 en producción). La nota obligatoria vive en **la base**,
no sólo en el formulario.

- **El rastro de «pasó a stock» y «salió del stock» va al historial de fases, no a una nota.** Una fila de
  `part_item_state_history` con la misma fase de origen y de destino («Pasó a stock: …», «Salió del stock: reasignado al
  proyecto «…» (cliente …). <nota>»); la línea de tiempo la dice «sin cambio de fase» (`isStockEvent`). El pedido dice
  «deja la nota en su historial», y el historial **no se borra nunca**, a diferencia de una nota suelta, que su autor puede
  borrar: un rastro del sistema no debería poder desaparecer. Costos que se aceptan: `delete_part_item` cuenta estas filas
  entre los «movimientos de fase» (un repuesto que pasó por el stock no se borra: se mueve a una fase final, como cualquiera
  con historial) y `part_flow_counts` las suma al «historial» de una fase.
- **Los repuestos en stock se esconden de `/repuestos` por defecto** (`?stock=1` = «Incluir stock»), con una condición
  **aparte** de las de ítem: esconder el stock no hace que un proyecto necesite repuestos para aparecer (uno con todos sus
  repuestos en stock sigue apareciendo, con «N en stock», que sale de una lectura más acotada a los ids de la página). En el
  proyecto el repuesto sigue en la hoja, marcado, pero **no cuenta en el estado derivado ni en «Completo»** (un sobrante en
  una fase intermedia lo tendría incompleto para siempre).
- **El margen de un proyecto sigue contando el precio y las compras de un repuesto en stock** hasta que se mueva o se
  vacíe el precio: es el precedente de B7 para un repuesto «perdido» (el esquema no distingue una fase que cobra de una que
  no), y no se cambió `part_projects_margin` para que no dependa del stock. El drawer lo dice al pasar a stock.

**Las dos salidas son _una_ operación: mover el repuesto a otro proyecto** (`move_part_item_to_project`, una RPC
`SECURITY DEFINER`, `parts.project.write`). El destino es **uno de dos**: un proyecto existente o el cliente de una venta
suelta **nueva** (se crea en la misma transacción: si el movimiento falla no queda un proyecto vacío huérfano). Una venta
suelta —nueva o ya existente— **exige el precio y la moneda de la venta** (sin precio no hay venta); hacia un proyecto de
vehículo el precio es opcional y vacío conserva el que tenía. Limpia `surplus_at`/`surplus_note`, deja el historial
(`Salió del stock: …`), audita `part_item_project_moved` (con la cuenta de compras movidas, nunca un monto) y todo corre con
el repuesto bloqueado. `p_expected_project_id` es el bloqueo optimista: si otra persona ya lo movió, **`PT409`** (no
`40001`, que PostgREST reintenta: CLAUDE.md). Un proyecto **cerrado** no recibe (salvo el de origen).

- **«Devolver»** (sacar del stock sin moverlo, por si se pasó por error) es la misma RPC con el proyecto de origen como
  destino: no mueve compras. No se hizo una RPC aparte; hubiera sido una segunda puerta para lo mismo.
- **LAS COMPRAS LIGADAS AL REPUESTO SE MUEVEN CON ÉL; los pagos del cliente no.** Una compra ligada (`item_id`) es lo que
  costó **ese** repuesto, y el margen de cada proyecto es precios menos compras: sin moverla, el proyecto de origen
  cargaría con un costo de algo que ya no es suyo y el destino ganaría un repuesto «gratis». Un pago, en cambio, es del
  cliente del proyecto, no del repuesto. El repuesto se mueve **antes** que sus compras porque el trigger de B7 exige que el
  ítem de una compra sea del mismo proyecto que la compra. Una compra **sin** repuesto se queda donde está.
- **El test de margen antes y después** (`part-stock.sql-parity.test.ts`, sobre `part-stock-probe.ts`): A tiene tres
  repuestos (100, 50 y 10 USD) y compras de 15 USD (ligada al primero), 30 USD y 70 BOB (ligadas al segundo) y 20 USD
  (suelta), más un pago de 25 USD; B tiene uno de 40 USD y una compra de 10. **Antes**: A = 160 − 65 = 95 USD y −70 BOB; B =
  40 − 10 = 30 USD. **Reasignar el segundo a B** (50 USD, con sus compras): A = 110 − 35 = 75; B = 90 − 40 = 50 USD y −70
  BOB. **Vender suelto el primero a una venta suelta C por 70 BOB** (su compra de 15 USD viaja): A = 10 − 20 = −10; C = +70
  BOB y −15 USD. Los mismos números los comprueba el e2e por la pantalla (los dos márgenes de A y de la venta suelta, y de A
  y B al reasignar). **Probado por mutación**: sacando el `UPDATE` de las compras de la RPC, la sonda da A = 110 − 65 = 45 y
  B = 90 − 10 = 80 (esperados 75 y 50) y **los dos e2e de margen fallan**; con la RPC restaurada, pasan.
- **Permisos.** Mover a stock, reasignar y vender piden `parts.project.write`; **ninguna pide `parts.item.advance`** (la
  fase no se toca; lo prueba un asesor con sólo `project.read` + `project.write` en la sonda, y un test de texto que exige
  que la RPC no nombre la clave). Lo que toca costos respeta `parts.cost.*`: las compras viajan **aunque quien mueve no tenga
  `parts.cost.*`** (si no, el margen quedaría mal, y el pedido dice que la reasignación funciona igual), pero la respuesta de
  la RPC cuenta cuántas se movieron **sólo con `parts.cost.read`** (`NULL` sin ella) y la pantalla de stock no pide ni dibuja
  el costo ligado sin la clave. El precio al cliente es de `part_items` y lo escribe quien tiene `parts.project.write`, como
  la celda de la hoja (no es un costo). Medido con el admin del seed (que no tiene las claves): reasigna, la compra viaja, y
  ni la tabla ni el modal ni el proyecto muestran un solo monto.
- **Sección nueva F17 de `pnpm verify:leaks`** (siete chequeos): `anon` sin `EXECUTE` sobre las seis funciones; sin escritura de
  `surplus_*`/`project_id` por la API; el admin mueve un repuesto con una compra de monto centinela y la respuesta no cuenta
  compras ni trae un monto, y la compra viajó igual; la cuenta del proveedor y el mensaje de borrado no traen un monto; el
  dueño sí recibe la cuenta. **Probada contra dos mutaciones**: con `GRANT UPDATE (surplus_at)` a `authenticated` marca la
  columna; con la respuesta de la RPC contando compras sin la clave marca el admin.

**Contenedores: no hay una marca «el contenedor llegó».** «Llegó» es el hecho de haber movido sus repuestos (queda en el
historial de cada uno); agregar una columna y un estado más habría sido un segundo lugar donde guardar lo mismo. La hoja
muestra los contenedores con algún repuesto en una fase **que no es final**, y un contenedor cuyos repuestos terminaron sale
solo; `?terminados=1` los devuelve y `?fase=` mira una fase puntual. Se agrupan **sin distinguir mayúsculas ni espacios**
(la hoja del Excel mezcla `msku1234567` y `MSKU1234567 `) y la RPC devuelve las escrituras reales para pedir los repuestos.

- **`part_container_groups` es una RPC `SECURITY INVOKER`**: paginar _por contenedor_ (uno nunca queda partido entre dos
  páginas) no se puede con PostgREST sin traer la tabla entera, y una lista de ids de repuestos para la segunda lectura
  repetiría el `414` de logística; así la segunda lectura va acotada a los contenedores de la página y trae el proyecto
  **embebido** (un join). Manda la RLS de `part_items`; el gate está además en el cuerpo (`42501`, no una página vacía).
- **El resultado de confirmar es el del lote de B4a, ítem por ítem** (`change_part_items_state`, **la misma RPC**: no hay una
  implementación nueva de la secuencia ni de los requisitos), con `PT409` por el código. Una transición que no existe
  rechaza **a ese repuesto** y los demás se mueven.
- **La nota de un repuesto que no llegó es una nota de su bitácora (`part_item_notes`), no una fila de historial.** Es texto
  de una persona sobre algo que **no** pasó (no hay cambio de fase que registrar) y es lo que esa tabla es. Pide
  `parts.project.write`; si falta, cada nota informa su motivo y **no deshace lo movido**.
- **El nombre del vehículo en esta pantalla es el de la foto del proyecto**, no el vivo: sólo tiene que dejar reconocer a
  qué vehículo va cada repuesto, y resolver el vivo exigiría una lectura más por página.

**De paso: borrar una empresa que es proveedor de compras.** La FK `part_purchases.supplier_company_id` era `SET NULL`
(B7): borrar la empresa dejaba cada compra sin saber a quién se le compró, **en silencio**. Con el mensaje de impacto
contando compras habría dejado de ser silencioso, pero seguiría siendo una pérdida: el historial de compras es plata gastada
y «a quién» es parte de ella. Se eligió **`RESTRICT`**: la empresa no se borra mientras sea proveedor de compras. El 23503
crudo de la FK («update or delete on table … violates foreign key constraint …») no le sirve a nadie, así que un trigger
`BEFORE DELETE` de `contact_companies` da el mensaje legible con la cuenta (23503: «No se puede eliminar «X»: es el proveedor
de 2 compra(s) de repuestos. Cambiá el proveedor de esas compras antes…»); la FK queda de respaldo. El mensaje de impacto de
`/configuracion/contactos` lo dice **antes de confirmar** (no ofrece un «Eliminar» que no puede cumplir) y la ficha muestra
«Compras de repuestos» en «Dónde aparece».

- **La cuenta sale de una RPC sin montos** (`part_company_purchase_count`, `DEFINER`, devuelve un entero, gate
  `can_access_contact_company`): quien borra empresas es admin/owner y **el admin no tiene `parts.cost.read`**, así que
  leer `part_purchases` desde ahí daba 0 (la limitación que B7 anotó). Una cuenta no es un costo, pero entró a
  `cost-readers.ts` con una categoría nueva, **`count-only`**, para que el test la fuerce a seguir siendo sólo una cuenta
  (devuelve `integer`, es `DEFINER`, no nombra una columna de monto). Las otras dos funciones nuevas que nombran
  `part_purchases` quedaron clasificadas: el trigger, `trigger`; `move_part_item_to_project`, `gated-branch`.
- **Quien resuelve el bloqueo es quien administra costos.** Hay que cambiar el proveedor de esas compras en la hoja de
  compras (`parts.cost.write`, hoy sólo el dueño), y el admin que intenta borrar la empresa **no puede ver esas compras**: el
  mensaje se lo dice («lo hace quien administra los costos de repuestos»). Se acepta: la alternativa era dejar al admin
  borrar el historial.
- **Una consecuencia que se acepta: `contact_companies.owner_id` es `ON DELETE CASCADE` desde `profiles`**, así que
  borrar a una persona cuyas empresas sean proveedor de compras queda frenado por el mismo trigger. Hoy las personas se
  bloquean, no se borran; si algún día se borran, ese borrado dirá por qué.

**Lo que se vio en pantalla.** El e2e de 390 px encontró que el `sr-only` de la última columna de la hoja de stock (y de la
de «llegó» de un contenedor) es `absolute` y, sin un ancestro posicionado dentro del scroll, ensanchaba el documento 528 px:
la misma trampa de B7, arreglada con `relative` en esas `<th>`. La primera columna de la hoja del proyecto pasó de `w-16` a
`w-24` (caben tres indicadores: abrir, stock y documentos) y la segunda fija se corrió con ella.

**Lo que B8 no hace, a propósito.**

- **No hay un filtro ni un buscador en `/repuestos/stock`** (25 por página, el más reciente primero): el pedido no los pide y
  un sobrante es poco frecuente. **No se crea una venta suelta sin un repuesto**; no hay notificación al pasar a stock (§13).
- **No se cambia `part_projects_margin`** (un repuesto en stock sigue contando hasta que se mueva), ni se cambia la ruta de
  los documentos de un repuesto que cambia de proyecto: `parts/{proyecto}/{ítem}/…` conserva el proyecto de origen, el `CHECK`
  sólo exige el prefijo y el id del propio ítem, y el refcount cuenta por ruta (se documenta en el README).
- **No hay auditoría de las notas de «no venía»** (son notas de la bitácora, con autor y fecha como todas) ni una marca de
  «contenedor llegado». **Sigue abierto de §14:** #4 (qué pasa por encima del último tramo del cotizador) y #7 («Vencimiento
  AP»).

**Verificación.** Sobre `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal, nunca un worktree):
`bash scripts/rbac-smoke.sh --check` con `FAIL=0 · ROLE_GATE MISMATCH=0` (120 tablas con RLS, cero residuo, 3524 líneas de
CSV; baseline regenerada con 6 líneas nuevas y 1 política modificada, fila nueva en `docs/rbac/README.md`),
`baseline.csv` y `baseline-policies.sql` idénticos y ninguna línea con `FAIL` ni `MISMATCH` aparte del resumen —medido
**antes** de cualquier e2e sobre esa base, y otra vez sobre un segundo reset—; `pnpm verify:leaks` en `184 OK · 0 FAIL` (F16
sigue en sus 21 chequeos verdes con las pantallas nuevas; F17 nueva, 7 chequeos, **probada contra dos mutaciones**);
`gen:sql-snapshot` idéntico en dos corridas seguidas y `snapshot-freshness` verde contra la base viva; `pnpm test` 3162
tests en verde (el único salteado es la regeneración intencional del golden de la tarjeta de cotización); `typecheck`,
`lint` y `build` en 0 errores y 0 warnings. **La suite e2e completa** —82 tests, 13 nuevos en
`repuestos-contenedores-stock.spec.ts`—:

- **Corrida 1: 81 de 82.** Falló `repuestos-proyecto.spec.ts` «borrar un repuesto: sólo si no dejó historial»: después de
  agregar una nota al segundo repuesto, el drawer siguió en «Cargando la línea de tiempo…» (el `?item=` no llegó a
  renderizar con su timeline). **No se declara previo ni propio**: no se pudo probar ninguna de las dos cosas. Pasó
  **10 de 10** repitiendo ese test solo, **8 de 8** corriendo el archivo entero (29 tests cada vez) con el árbol de B8 sobre
  un `db reset`, y la corrida completa siguiente dio 82 de 82. Es la misma familia que la de B7 (abrir y cerrar el drawer son
  navegaciones `shallow: false` que el servidor renderiza entera y el router encola; el test escribe la nota apenas abre el
  drawer, después de borrar otro repuesto, sin esperar a que la navegación anterior termine), pero B8 no toca esa secuencia
  ni su render (la hoja del proyecto ganó una marca y una sección en el drawer) y el test no se modificó. Queda a la vista
  con su frecuencia (1 rojo en 4 suites completas); si vuelve, el siguiente paso es bisecar contra `HEAD~` con `db reset`
  como en B7.
- **Corridas 2, 3 y 4: 82 de 82 las tres** (7,0, 7,0 y 6,8 min), cada una con su servidor en el 3210 y contra una base
  reseteada antes de la 2 y de la 3; las 3 y 4 son **dos seguidas** sobre el código final. Al terminar la base queda sin un
  proyecto, un repuesto, una compra, una fase, una empresa ni un rol de prueba, ni auditoría de los verbos nuevos.
- Los trece nuevos: **marcar un contenedor con un repuesto desmarcado** (los marcados se mueven con la nota editada en cada
  historial, el desmarcado queda donde estaba con su nota, y la transición que no existe se informa ítem por ítem); el
  **`PT409`** de un repuesto que otra persona movió mientras tanto; los filtros en la URL; **sin `parts.item.advance` no hay
  «Marcar llegó»**; **pasar un ítem a stock (nota obligatoria) y verlo salir de `/repuestos`**, volver con `?stock=1` y
  aparecer en `/repuestos/stock`; **venderlo suelto y ver los márgenes de los dos proyectos** (A: 150 − 50 = 100 → 50 − 20
  = 30 USD; la venta suelta: 70 − 30 = 40 USD); reasignar a un proyecto existente (B: 140 − 40 = 100); devolver a su proyecto;
  **el admin reasigna sin ver un solo costo**; sin `parts.project.write` la hoja es de sólo lectura; borrar un proveedor de
  compras; y 390 px.

## 2026-10-03 — e2e: abrir y cerrar el drawer de un repuesto se espera por un estado observable, no por `networkidle`

La suite e2e falló tres veces (B4b, B7, B8) por el mismo patrón: un spec actúa sobre el drawer de un repuesto antes de que
termine la navegación a `?item=` o la carga de su línea de tiempo. Abrir y cerrar el drawer son navegaciones (`nuqs` con
`shallow: false`): el servidor renderiza la página entera y el router las encola una detrás de la otra. Cada vez se arregló
un spec (un `networkidle` aquí, una espera de la línea de tiempo allá) y el patrón siguió siendo posible en los demás.
Este commit lo arregla de fondo y no toca lo que ve el usuario.

**Qué expone la pantalla.** La raíz de `ProjectWorkspace` lleva dos atributos de datos, sin efecto visual:

- `data-item-state`: `open` (el servidor ya mandó la línea de tiempo **del repuesto abierto**), `opening` / `closing` (la
  navegación va en camino) o `closed` (no hay drawer y el servidor ya renderizó sin `?item=`). Sale de los mismos props que
  ya usaba el drawer (`itemParam`, el repuesto abierto, `timeline`): no hay estado nuevo.
- `data-saving`: hay una edición de celda en vuelo (el `isPending` de la transición de `saveField`, que cubre la action **y**
  el `router.refresh()` que le sigue).

**Qué usan los specs.** `e2e/fixtures/drawer.ts`: `openItemDrawer(page, opener)`, `gotoItemDrawer(page, url)` y
`waitForItemDrawer(page)` esperan a `open` (más drawer visible y `?item=` en la URL); `closeItemDrawer(page, 'escape' |
'button')` espera drawer oculto, URL sin `?item=` y `closed`; `waitForItemDrawerClosed(page)` es lo mismo sin mirar la URL,
para cuando lo cierra la propia pantalla. (`openItemDrawer` esperaba además a `data-saving`; ver la entrada de abajo, que lo quitó.) Los usan todos los
specs que abren el drawer: `repuestos-proyecto` (9 sitios), `repuestos-documentos` (3) y `repuestos-contenedores-stock` (2). Se
quitó el `waitForLoadState('networkidle')` de «si guardar falla…» (con su comentario de 8 líneas explicando la carrera) y la
espera a mano de la línea de tiempo en «desde el drawer: con nota…». No había ningún `waitForTimeout`.

**Los `networkidle` que quedan no son por esto** y se dejaron: `flujos-requisitos` (4), `flujos-roles-ui` (2),
`roles-adicionales` (3) y `repuestos-llegada` (1) esperan páginas de vehículo (`/vehiculos/usa/…`,
`/logistica/vehiculo/…`) y la confirmación del cambio de estado; es otro patrón, de otros specs, sin fallos registrados.

**Lo que el helper destapó** (no se corrigió: el encargo era no cambiar lo que ve el usuario). La primera versión del helper no
esperaba `data-saving` y dos tests dieron rojo **10 de 10**:

1. **Abrir el drawer justo después de editar una celda lo deja en «Cargando la línea de tiempo…» para siempre.** `saveField`
   hace la action y **después** `router.refresh()`; el spec esperaba a que la base tuviera el valor, no al refresh. Si el
   `?item=` se abre en esa ventana, la URL ya lo tiene pero la respuesta del refresh es la vieja, sin línea de tiempo (el
   estado quedaba en `opening` indefinidamente). Es el mismo síntoma que el rojo de B8, y es **un defecto de producto real**
   con una ventana corta (lo que tarda ese refresh). Arreglo posible, aparte: que `ProjectWorkspace` pida un `router.refresh()`
   cuando hay `?item=` y la línea de tiempo no es la suya pasado un segundo, o que `saveField` espere el refresh antes de
   soltar la transición.
2. **Borrar el repuesto abierto deja su `?item=` muerto en la URL** (el drawer se cierra y no abre nada, pero la URL conserva
   el parámetro). Inofensivo; por eso `waitForItemDrawerClosed` no mira la URL y `closeItemDrawer` (Esc, ×) sí.

**El entorno.** En esta máquina Chromium headless **no dispara `requestAnimationFrame`**, ni siquiera en `about:blank`: el
`click()` de Playwright espera un frame para dar la celda por «estable» y se colgaba 60 s en cada login. No es del repo (la
sonda lo reproduce fuera de la suite). Medido: sólo `--disable-software-rasterizer` lo arregla; `--disable-gpu-compositing`
solo no alcanza. Quedó en `use.launchOptions` de `playwright.config.ts` (global, no sólo del proyecto `chromium`, porque el
login de `setup` también lo necesita): `--disable-gpu --disable-gpu-compositing --disable-software-rasterizer`. La suite no
mira píxeles. Y un `timeout` del shell sobre `pnpm test:e2e` mata a Playwright pero **deja vivo su `next dev`** en el 3210:
el siguiente arranque aborta con «already used». Se baja por PID.

**Verificación.** `repuestos-proyecto.spec.ts` con `--repeat-each=10`: **281 de 281** (28 tests × 10 + el setup, 21,6 min),
ningún fallo, con los cuatro rojos reproducibles de la versión anterior del helper explicados arriba. `typecheck` y `lint` en
0 errores y 0 warnings.

## 2026-10-03 — B9 de repuestos-y-flujos: la configuración del cotizador (`part_quote_settings`, `part_logistics_brackets`, `part_type_box_rates` y `parts.quote_config.write`)

B9 de `docs/repuestos-y-flujos.md` §12 (diseño en §9.1; gate en §5.3; monedas, decisión #9 de §14). Migración
`20261002330000`. Lo que el cotizador de repuestos (B10) va a leer: el factor de los importados (el ×1,15 del Excel), el
recargo de los locales (el +4 %), la logística por tramo de costo (0–100 → 30 … 5001–6000 → 600) y la caja por tipo de
pieza. **La migración no trae ningún valor**: se cargan desde la sección «Repuestos» de `/configuracion/cotizacion`, y la
base nace con las tres tablas vacías (lo fija un test sobre el texto de la migración y la sonda lo mide).

### La moneda: una por fila, no una por configuración

El dueño decidió que cada monto lleve su moneda. Había dos formas de cumplirlo para los tramos y las cajas:

- **Una moneda por configuración** (una columna `currency` en `part_quote_settings`, que todos los tramos y cajas
  heredarían). Es lo más corto de escribir y deja un solo `EXCLUDE`.
- **Una moneda por fila** (`currency` en cada tramo y en cada caja, `DEFAULT 'USD'`). **Es la que quedó**, por tres razones;
  la tercera es la que decide:
  1. Es lo que ya hacen `part_items.price_currency`, `part_purchases.currency` y `part_project_payments.currency` (B7): el
     monto y su moneda en la misma fila. Una tabla de repuestos que guarda plata sin su moneda al lado sería la excepción.
  2. Una moneda «de la configuración» vive en OTRA tabla que las filas que califica. Cambiarla re-rotularía de golpe todos
     los tramos y cajas ya cargados sin que nadie toque ninguno de ellos: es el mismo riesgo que B7 evitó con el `DEFAULT`
     constante (que un precio quede rotulado USD sin que nadie lo haya dicho), pero en el sentido contrario y sin la consulta
     de verificación. Con la moneda en la propia fila, nada cambia de significado sin una edición de esa fila.
  3. B10 copia filas al `config_snapshot` de cada cotización. Una fila que ya dice «USD» o «BOB» se explica sola; con la
     moneda en la configuración, el snapshot tendría que guardar además cuál estaba vigente, y la relectura de una
     cotización vieja dependería de dos fuentes.

El precio de tenerla por fila: **el `EXCLUDE` no puede ser uno solo**. Mezclar `currency WITH =` con el rango en un mismo
`EXCLUDE` pide `btree_gist`, que no está instalado (y no se instala por esto). Hay **un `EXCLUDE` por moneda**
(`part_logistics_brackets_no_overlap_usd` y `_bob`, cada uno con `WHERE is_active AND currency = '…'`), y el `CHECK` de
moneda admite exactamente USD y BOB. Una moneda nueva exige las dos cosas —su valor en el `CHECK` y su `EXCLUDE`— y
`part-quote-config.sql-parity.test.ts` falla si una de las dos falta (lee los códigos del `CHECK` del catálogo y los de los
`EXCLUDE` del texto de la migración y exige que sean los mismos). Los dos límites de un tramo y su monto están en **la
misma** moneda: «0–100 USD → 30 USD»; un tramo de USD y uno de BOB no se comparan ni se solapan entre sí (lo prueba la
sonda: el mismo rango en las dos monedas convive). El factor y el recargo son razones, no plata: **no llevan moneda**.
Las cajas son una por (tipo, moneda): un tipo puede tener su caja en USD y en BOB.

### Qué le toca resolver a B10 al combinar esto con líneas en BOB

Nada de esto lo decide B9 (la fórmula de §9.3 no habla de monedas) y no hay que adivinarlo en el motor: son decisiones del
dueño, y cada una tiene que quedar escrita antes de que el cotizador acepte una línea en BOB.

1. **Qué tramo aplica a una línea en BOB.** El tramo se busca por el costo de la línea, en la moneda del tramo. Con la
   moneda por fila hay dos caminos: (a) buscar entre los tramos **de la misma moneda que la línea** (y si no hay ninguno en
   esa moneda, tratarlo como «por encima del último tramo»: la celda pide el monto), o (b) convertir el costo a la moneda
   del tramo con el tipo de cambio de la app (lo que B7 hace para el total aproximado) y buscar ahí. Recomendación: (a); (b)
   mete un tipo de cambio dentro de un precio que se le va a decir al cliente.
2. **Sumar exige la misma moneda.** `costo × factor + logística + caja` (importado) y `(costo + logística + caja) × (1 +
recargo)` (local) suman tres montos. Si el tramo o la caja del tipo no están en la moneda de la línea, o se convierte
   (aproximado, con la tasa a la vista) o la celda pide el monto. **La base nunca convierte** (decisión #9), así que la
   conversión, si se elige, es del motor puro y de una tasa que viaje en el snapshot.
3. **El `config_snapshot` tiene que guardar la moneda de cada fila** que copia, y por línea cuál fila usó. Si hubo
   conversión, también la tasa.
4. **La moneda del total de la línea** es la de la línea: al aceptar la cotización, `part_items.price_currency` (B7) recibe
   esa moneda. Una cotización con líneas en monedas distintas es válida (el margen de B7 ya es por moneda); hay que decidir
   si el cotizador deja mezclarlas o fija una por cotización.
5. **Un costo exactamente 0 no cae en ningún tramo.** Los tramos son `(min, max]`: el primero, `(0, 100]`, no incluye el 0.
   B10 decide si 0 es «sin logística» o cae en el primer tramo.
6. **La lectura.** Las cuatro tablas y `part_types` se leen hoy con `parts.quote_config.write`. B10 le suma a esas
   políticas `parts.quote.write` (la clave de quien cotiza) en la migración que crea esa clave —una clave nace con su punto
   de enforcement—; si no, el cotizador vería «Falta configurar…» para quien cotiza aunque esté todo cargado.
7. **Sigue abierto de §14 #4:** qué pasa por encima del último tramo (5.000–6.000). Hasta que se decida no hay valor por
   defecto y la celda pide el monto.

### El tramo: el límite superior es del tramo

`numrange(min_cost, max_cost, '(]')`: «más de `min_cost` y hasta `max_cost` inclusive». 100 cae en el primer tramo, 100,01 en
el siguiente. Consecuencia que importa al cargar: **el `min_cost` que se guarda es el `max_cost` del tramo anterior** (100), no
el 100,01 del Excel; si se guardara 100,01 quedaría un hueco en (100; 100,01]. La fila de alta de la pantalla propone ese valor
(el límite superior más alto de los tramos activos de la moneda) y se puede cambiar. La sonda lo mide con tres tramos
consecutivos que conviven y el e2e mide el dato guardado (`100 → 30`, `100,01 → 45`, `6000,01 → ninguno`).

### El solape se rechaza diciendo con cuál choca

El `EXCLUDE` solo responde `conflicting key value violates exclusion constraint "part_logistics_brackets_no_overlap_usd"`, que
no le sirve a nadie. Un trigger `BEFORE INSERT OR UPDATE OF min_cost, max_cost, currency, is_active`
(`enforce_part_logistics_bracket_overlap`, INVOKER) corre antes de los chequeos de restricciones y responde, con `23P01` y
`HINT 'tramo_solapado'`: «El tramo de 99 a 200 USD se solapa con el tramo activo de 0 a 100 USD (logística 30). Un tramo
incluye su límite superior y empieza después del límite superior del anterior: ajustá un límite o desactivá uno de los dos.»
Cubre el alta, editar un límite (subir el «hasta» de un tramo hasta pisar al siguiente) y **reactivar** uno desactivado que
ahora estorba. El `EXCLUDE` queda de red para dos altas simultáneas, que el trigger no ve; la action
(`describeDbError`) reconoce ese caso por el `HINT` (el del trigger lo trae, el crudo no) y lo reemplaza por un aviso de
«recargá la tabla». La sonda apaga el trigger dentro de su transacción y comprueba que cada `EXCLUDE` rechaza igual, así que la
garantía no depende de que el trigger exista.

### `part_quote_settings` sólo se agrega

Sin `GRANT UPDATE` ni `GRANT DELETE`, sin política para ellos, y `created_by` con `DEFAULT auth.uid()` y sin `GRANT` de
`INSERT` (lo pone la base): la vigente es la fila de id más alto (`identity`, que ordena sin empates, a diferencia de un
`timestamp`). Es la historia de quién cambió qué sin sembrar una fila singleton. La pantalla edita un **borrador** de los dos
valores y «Guardar nueva versión» agrega **una** fila: si cada celda guardara por separado, cambiar el factor y el recargo
dejaría dos versiones, la primera con un par que nadie quiso. Sin ninguna fila, el cotizador dice «Falta configurar el
cotizador de repuestos» (`PartQuoteConfigGate`, con su test; la ruta llega en B10).

No se usa `app_settings`: su `UPDATE` es sólo del owner por rol y `update_quote_constants` está fijado por tests a
`QUOTE_SETTING_TYPES` (ver 2026-09-20).

### Quién entra, quién lee, quién escribe

- **`parts.quote_config.write`**, sembrada por `roles.key` en `owner` **y** `admin` (decisión #2 de §14: las claves que no
  son de costos van a los dos), `ON CONFLICT DO NOTHING`, con el guardián de `role_permissions` apagado alrededor del
  `INSERT` como en `20260912110000`.
- **Leer y escribir son la misma clave** en las tres tablas: el factor es el margen del negocio y no se abre a todo el que
  lee repuestos. Toda política es `TO authenticated`; `part_quote_settings` tiene exactamente dos (leer e insertar) y las otras
  dos, cuatro (el test fija el conteo, así que una `FOR ALL` con otro nombre no pasa).
- **`part_types: leer` suma la clave** (`ALTER POLICY`: `parts.project.read` **o** `parts.quote_config.write`). Una caja es «este
  tipo → este monto»; quien sólo configura el cotizador y no lee repuestos no vería a quién ponerle caja. Es lo único que se
  abrió fuera de las tres tablas, y el test lo fija (conserva la de leer repuestos).
- **`part_type_box_rates.part_type_id` es `RESTRICT`**: un tipo con cajas no se borra. `delete_parts_catalog_entry` cuenta las FK
  hacia el catálogo por `pg_constraint`, así que esta ya cuenta como «en uso» y el mensaje sale solo, sin tocar esa RPC.
- **`/configuracion/cotizacion`** (§5.3): `requireRole('admin','owner')` pasa a «admin/owner **o** `parts.quote_config.write`».
  Quien tiene sólo la clave ve **sólo** la sección de repuestos, con su propio encabezado («Cotizador de repuestos») y su
  enlace de vuelta; no se le calcula nada de vehículos (ni siquiera `getCotizacionConfigData`). Para admin/owner las secciones de
  vehículos siguen **idénticas**. La sección de repuestos se dibuja sólo a quien tiene la clave: un admin/owner sin ella (se la
  sacaron en la matriz) no la ve, porque lo que leería son tablas vacías que dirían «falta configurar» sin ser verdad.
- **El sidebar de `(repuestos)`** gana «Cotizador» (con la clave), como el «Flujo de fases» de B2b.

### Edición celda por celda

La tabla de tramos y la de cajas usan el núcleo de `XCell` (`src/components/ui/x-cell.tsx`): cada número es una celda y cada
cambio es UNA escritura (`updatePartBracket` / `updatePartBoxRate`, un parche de esa celda). No hay un «Guardar» de tabla. Si la
base lo rechaza, la pantalla avisa con el texto de la base y la celda sigue mostrando lo guardado (no hay valor optimista que
retirar). Las escrituras son directas por RLS —no hay RPC—: el candado de afuera es `denyUnlessCanConfigPartQuote()` y el de
adentro son las políticas; los CHECK de forma se repiten en `lib/part-quote-config.ts` sólo para avisar antes de ir a la base.

### Lo que B9 no hace, a propósito

- **No hay motor de cálculo ni ruta de cotizador** (B10), ni valor por defecto por encima del último tramo (§14 #4).
- **No se versionan los tramos ni las cajas** (se editan en el lugar; lo que congela una cotización es su `config_snapshot`, B10).
- **No hay auditoría por fila** de la configuración (como las celdas de `part_items` y las compras de B7): quedan
  `created_by/updated_by/created_at/updated_at`, y en los factores, la historia completa.
- **No se toca `rbac_guard_permission_admin_exists`**: la clave no entra al arreglo de claves protegidas (nadie lo pidió; la
  extensión de §5.4 sigue preparada).

### Verificación

Sobre `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal, nunca un worktree), **antes** de cualquier e2e
sobre esa base: `bash scripts/rbac-smoke.sh` con `FAIL=0 · ROLE_GATE MISMATCH=0` (123 tablas con RLS, cero residuo, 3592
líneas de CSV; baseline regenerada: 68 líneas nuevas, 46 modificadas —contadores—, 0 eliminadas; fila y sección nuevas en
`docs/rbac/README.md`) y `--check` inmediatamente después con `baseline.csv` y `baseline-policies.sql` idénticos y ninguna línea
con `FAIL` ni `MISMATCH` aparte del resumen. `pnpm verify:leaks` en **`191 OK · 0 FAIL`** (F18 nueva, 7 chequeos, **probada contra
dos mutaciones**: un `GRANT UPDATE` sobre `part_quote_settings` y una política de lectura abierta sobre los tramos dieron 2 FAIL;
revertidas, 0). `gen:sql-snapshot` regenerado sobre esa base (sonda nueva `partQuoteConfigProbe`); `pnpm test` en verde (3208
tests; el único salteado es la regeneración intencional del golden de la tarjeta de cotización); `typecheck`, `lint` y `build`
en 0 errores y 0 warnings.

**La suite e2e completa**, dos veces seguidas: **89 de 89 y 89 de 89** (7,5 min cada una; 8 tests nuevos en
`repuestos-cotizador-config.spec.ts`). Al terminar, la base queda sin tramos, cajas, versiones de factores, tipos, roles ni
proyectos de prueba. Los ocho: **cargar desde la UI los tramos del Excel** (el extremo 0–100 → 30 y el 5001–6000 → 600, con ocho
tramos consecutivos y en medio datos de prueba de la misma forma, no los del negocio, que el diseño no lista), **tres cajas** y
los factores, y que lo guardado sea exactamente lo escrito (`100 → 30`, `100,01 → 45`, `6000,01 → ninguno`); cambiar los
factores agrega una versión y deja la anterior en el historial; **un solape (editando un límite o dando de alta) se rechaza con el
tramo en conflicto nombrado, sin el texto crudo de Postgres, y no se guarda**; el mismo rango en BOB convive con el de USD;
**con sólo `parts.quote_config.write` entra, ve sólo Repuestos (ninguna sección de vehículos) y puede ponerle caja a los tipos**;
sin la clave y sin ser admin no entra; el admin y el dueño ven lo de siempre más Repuestos.

## 2026-10-03 — Drawer de un repuesto: abrirlo entre la action de una celda y su refresh, y borrar el repuesto abierto

Los dos defectos que el helper e2e del drawer destapó (entrada anterior, «Lo que el helper destapó») y que se esquivaban en el
spec en vez de arreglarse. `e2e/repuestos-drawer-carrera.spec.ts` los reproduce (fallaba antes del arreglo) y pasa.

**1. «Cargando la línea de tiempo…» para siempre.** La causa no era sólo el `router.refresh()` de `saveField`: la propia
respuesta de la **server action** (que revalida con `revalidatePath`) hace que Next pida la página con la URL que había cuando
salió la action —sin `?item=`—. Medido con el registro de peticiones: POST de la action → GET `?item=` (la navegación del
clic) → GET sin `?item=` (la respuesta de la action) → la navegación termina, pero su árbol quedó pisado: `itemParam` (nuqs)
dice «abierto» y el servidor no mandó la línea de tiempo. Arreglo en `ProjectWorkspace`: la navegación de nuqs va en una
transición (`startTransition` de las opciones de nuqs) para saber cuándo sigue en vuelo; el `refresh()` de la pantalla espera a que
termine; y si al terminar el drawer sigue sin la línea de tiempo de SU repuesto, la vuelve a pedir (hasta 2 veces por
repuesto abierto, en el mismo efecto que el refresh en espera para no pedir la página dos veces). El spec retrasa la
navegación 400 ms para que la carrera ocurra siempre; 10 secuencias por test, `--repeat-each=5`: 50 de 50.

**2. Borrar el repuesto abierto dejaba su `?item=`.** `deleteItem` cerraba el drawer y **después** llamaba a `router.refresh()`,
que salía con la URL de antes y la devolvía a `?item=<repuesto borrado>`. El cierre ya es una navegación que vuelve a leer la
hoja, así que el refresh sobraba y se quitó. `waitForItemDrawerClosed` ahora también exige la URL sin `?item=`.

El atributo `data-saving` y la espera de `openItemDrawer` sobre él se quitaron: ya no hace falta esquivar nada.

## 2026-10-03 — B10 (base) de repuestos-y-flujos: las cotizaciones de repuestos (`part_quotes`, `part_quote_lines`, el motor puro y `accept_part_quote`)

B10 de `docs/repuestos-y-flujos.md` §12, **sin pantalla** (`/cotizaciones-repuestos/nuevo` y `/[id]` son B10b). Diseño en §9.2 y §9.3;
las planillas reales corrigieron cuatro cosas que el diseño no tenía (abajo). Migraciones `20261002340000` (el valor de `log_action`
`part_quote_accepted`, solo en su archivo por el `ADD VALUE`), `20261002350000` (ampliación de B9: el redondeo y los tamaños de caja)
y `20261002360000` (las tablas, la clave y las dos RPC). **Ninguna trae un valor**: se cargan desde la pantalla de configuración.

### Lo que dicen las planillas y el diseño no tenía

1. **Los tramos reales** (el spec de B9 los usa en lugar de los de prueba): 0–100 → 30, 101–300 → 40, 301–500 → 70, 501–700 → 80,
   701–1000 → 100, 1001–2000 → 200, 2001–3000 → 300, 3001–4000 → 400, 4001–5000 → 500, 5001–6000 → 600. Se guardan con el «más de» igual
   al «hasta» del anterior (el 101 de la planilla es el `100` de la base; el límite superior es del tramo).
2. **La caja sale de `part_type_box_rates` si el tipo tiene monto en la moneda de la cotización; si no, de una lista de tamaños estándar**
   (`part_box_sizes`, nueva: en la planilla 20, 40, 50, 60, 100, 150, 200). Cada tamaño lleva su moneda (decisión #9), uno por
   (monto, moneda), activo/inactivo, y se carga desde la sección «Repuestos» de `/configuracion/cotizacion` con la misma clave
   (`parts.quote_config.write`): la migración no siembra ninguno. Un tipo sin monto **no tiene caja sugerida**: se elige un tamaño o se
   escribe el monto.
3. **Logística y caja se pisan a mano a menudo** (un Fender de 240 lleva logística 80 aunque la tabla da 40). Cada línea guarda lo
   **sugerido** y lo **usado** (`logistics_suggested/used`, `box_suggested/used`); el motor marca «modificado» cuando difieren.
4. **El local se redondea a entero** (`(50 + 30 + 30) × 1,04 = 114,4 → 114`; `(200 + 40 + 30) × 1,04 = 280,8 → 281`) y el importado conserva sus
   centavos (`25 × 1,15 + 30 + 20 = 78,75`). El redondeo es **configurable**: `part_quote_settings.local_rounding` (`none` | `integer`),
   versionado con el factor y el recargo (esa tabla sólo se agrega). `DEFAULT 'none'` y `NOT NULL`: una versión que alguien ya hubiera
   cargado sigue calculando exactamente igual; elegir `integer` es una decisión de quien configura. El redondeo sólo toca a los locales y
   la mitad va hacia arriba.
5. **Por encima del último tramo no hay valor sugerido**: la logística queda vacía y pide el monto (cierra, para la cotización, lo que el
   punto 7 de B9 dejó abierto en §14 #4). El total de la línea es `NULL` mientras falte un monto, y **una cotización con una línea sin total
   no se acepta**.

### La moneda (los siete puntos que B9 dejó escritos), resueltos con una regla

> Una cotización tiene **una sola moneda** (USD por defecto). Usa sólo los tramos, cajas y tamaños **de esa moneda**. Si no hay
> configuración en esa moneda: «Falta configurar en BOB».

| # (B9) | Pregunta                                  | Resolución                                                                                                                                                                                                                                                         |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1      | Qué tramo aplica a una línea en BOB       | El de **su cotización**: el `config_snapshot` sólo trae los tramos de esa moneda. Opción (a) de B9 (misma moneda); nunca se convierte. Sin tramo que cubra el costo, la logística se pide.                                                                         |
| 2      | Sumar exige la misma moneda               | Por construcción: costo, logística, caja y total son de la moneda de la cotización. **El motor no convierte y no recibe una tasa**.                                                                                                                                |
| 3      | El snapshot guarda la moneda de cada fila | Guarda la moneda **una vez** (`currency`) porque toda la foto es de una moneda; las filas ya no la repiten. Sin conversión no hay tasa que guardar.                                                                                                                |
| 4      | Moneda del total / mezclar monedas        | La del total es la de la cotización (`part_items.price_currency` al aceptar). **Una cotización no mezcla monedas**; para cotizar en BOB y en USD se hacen dos.                                                                                                     |
| 5      | Un costo exactamente 0                    | No cae en ningún tramo `(min, max]`: **no tiene logística sugerida y se pide el monto**. Es lo que menos inventa (ni «sin logística» ni «el primer tramo»).                                                                                                        |
| 6      | La lectura                                | `parts.quote.write` se suma a las políticas de lectura de `part_quote_settings`, `part_logistics_brackets`, `part_type_box_rates`, `part_box_sizes` y `part_types`, **en la misma migración que crea la clave**. Escribir sigue siendo `parts.quote_config.write`. |
| 7      | Por encima del último tramo               | Sin sugerencia; la celda pide el monto (punto 5 de arriba).                                                                                                                                                                                                        |

**«Falta configurar»** se distingue por el `HINT` de un `55000`, no por el texto: `cotizador_sin_configurar` (no hay ninguna versión del
factor y el recargo: «Falta configurar el cotizador de repuestos») y `moneda_sin_configurar` («Falta configurar en BOB…»). Sin configuración
**en esa moneda** quiere decir: ni un tramo activo, ni una caja por tipo, ni un tamaño activo en ella. Si hay alguno, se cotiza, y lo que falte
se pide como monto (como por encima del último tramo).

### `config_snapshot`: la foto de lo que usa el cálculo

La arma `create_part_quote` (SECURITY DEFINER) leyendo la configuración **vigente en ese momento**; el cliente no la escribe (`part_quotes`
no tiene política ni `GRANT` de INSERT) ni la cambia después (el `GRANT UPDATE` de `part_quotes` es sólo `notes`). Copia: la versión vigente de
`part_quote_settings` (`id`, factor, recargo, redondeo), los tramos **activos** de la moneda, **todas** las cajas por tipo de la moneda (con el
nombre del tipo) y los tamaños **activos** de la moneda. Cambiar el factor, un monto, borrar un tramo o una caja, desactivar un tamaño: la
cotización guardada conserva exactamente su foto. **Lo prueba la sonda** (`frozen`: la foto se relee igual después de cambiar el factor y el
redondeo, el monto de un tramo, de borrar un tramo y la caja del tipo, de desactivar un tamaño y agregar otro, y una cotización nueva ya toma lo
nuevo) y el contrato con el motor (`part-quotes.sql-parity.test.ts`: la foto que guarda la base se lee con `parseQuoteSnapshot` y `resolveLine`
da el mismo resultado antes y después del cambio, y otro con la foto nueva).

### El motor (`src/features/repuestos/quote/lib/`)

`quote-engine.ts` (puro: sin I/O, sin React, sin tocar la configuración viva) y `quote-snapshot.ts` (lee y valida la foto; falla diciendo qué
campo si no es la que arma la base). **La cuenta es en centavos enteros** y el factor en diezmilésimas (la precisión de `numeric(8,4)`): ni 1,15
ni 0,04 viajan por coma flotante, y un total que cae justo en la mitad de un centavo (`10,10 × 1,15 = 11,615`) sale siempre `11,62`. Tests con las
filas reales como números (sin clientes): importado `600/80/150 → 920`, `420/70/150 → 703`, `25/30/20 → 78,75`; con la logística pisada `240`
(sugerida 40, usada 80) y caja 100 → `456`; local con 4 % y entero `(50+30+30) → 114`, `(200+40+30) → 281`, y los mismos sin redondeo (`114,4`,
`280,8`); los bordes `100 → 30`, `100,01 → 40`, `6000 → 600`, `6000,01 → sin sugerencia`, costo `0` sin sugerencia.

### Aceptar (`accept_part_quote`)

Crea un `part_items` por línea **en la fase inicial**, con `price = total` de la línea, `price_currency` = la de la cotización y la cantidad, el
tipo y la condición de la línea; guarda en cada línea el ítem que creó (`part_item_id`); marca la cotización `accepted`; audita
`part_quote_accepted` (cuántos ítems y el total al cliente, **no los costos**). Todo en una transacción. Pide `parts.quote.write` **y**
`parts.project.write` (42501 con una sola). Con más de una fase inicial activa pide cuál (`p_state_id`, 22023), como `createPartItem`.

**Es idempotente.** El `FOR UPDATE` de la cotización serializa dos aceptaciones; la segunda ve `accepted` y levanta **`PT409`** («La cotización
ya fue aceptada: sus repuestos ya están en el proyecto») sin crear nada (PT409 y no 40001: PostgREST reintenta el 40001 y la petición colgaba
60 s). La sonda lo mide (`second`, `itemsAfterSecond`, `auditRowsAfterSecond`) y F19 de `verify:leaks` también, desde la API.
Rechaza (23514): sin líneas, una línea sin total (nombra una), descartada, o un proyecto cerrado. Lo aceptado no se edita ni se borra, ni se le
agregan líneas (la RLS pide `status = 'draft'`).

La `quantity` de la línea es **informativa**: el costo, la logística, la caja y el total son los de la línea entera, y al aceptar pasan tal cual
(`price` del ítem es el total de la línea, como dice el encargo; no se multiplica por la cantidad).

### La clave, la lectura y los costos

`parts.quote.write` se siembra por `roles.key` en `owner` **y** `admin` (decisión #2 de §14: las claves que no son de costos van a los dos),
`ON CONFLICT DO NOTHING`, con el guardián apagado alrededor del `INSERT`. `part_quotes` y `part_quote_lines` **llevan costos** (costo,
logística, caja) y se leen con **`parts.quote.write` O `parts.cost.read`** (§5.1 y §6.7, tal como estaba diseñado); nunca con sólo
`parts.project.read` ni `parts.project.write`. Se escriben con `parts.quote.write` y sólo mientras la cotización es un borrador.

**Cómo se leyó «los costos de la cotización respetan `parts.cost.read`».** Se tomó como: los costos de una cotización se abren con una de dos
claves (la de quien cotiza o la de los costos) y con **ninguna otra**, y `verify:leaks` lo mide (F19). Quien cotiza tiene que ver el costo de lo
que cotiza (lo escribe, y el cotizador lo recalcula con él): si `parts.quote.write` no pudiera leerlo, el admin —que no tiene `parts.cost.*`—
no podría usar el cotizador. Lo que el admin **no** gana es ninguna compra ni pago ni el margen del proyecto (F16 sigue en verde: ese barrido
busca los valores de las compras). **Si la intención era más estricta** (que sólo `parts.cost.read` vea los montos de costo, y que quien
cotiza vea el precio y no el desglose), es otro diseño: las columnas de costo pasarían a una tabla aparte con la política de `parts.cost.read`
y las líneas mostrarían sólo el total. No se hizo sin preguntar porque rompe el cotizador de §9.3 para quien no es dueño.

### Qué no hace

- Ninguna pantalla, ninguna action ni query de cotizaciones (B10b): la base y el motor están probados por tests, la sonda y `verify:leaks`.
- No convierte monedas, no versiona los tramos ni las cajas (la foto de cada cotización es lo que los congela) y no audita la creación ni la edición
  de una cotización o sus líneas (sólo aceptar), como las celdas de `part_items`.
- `part_quote_lines.total` lo escribe el cliente (la acción de B10b lo calcula con el motor y la foto); la base no lo recalcula. Quien puede
  escribir una línea ya puede fijar un precio, así que no hay escalada de privilegio; lo que la base garantiza es que sea ≥ 0, que no haya
  `NULL` al aceptar y que la cotización aceptada no se toque.

### Verificación (B10, base)

Sobre `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal, nunca un worktree), **antes** de cualquier e2e sobre esa base:
`bash scripts/rbac-smoke.sh` con `FAIL=0 · ROLE_GATE MISMATCH=0` (126 tablas con RLS, cero residuo, 3658 líneas de CSV; baseline regenerada: 66
líneas nuevas, 46 modificadas —contadores—, 0 eliminadas; fila y sección nuevas en `docs/rbac/README.md`) y `--check` inmediatamente después
con `baseline.csv` y `baseline-policies.sql` idénticos y ninguna línea con `FAIL` ni `MISMATCH` aparte del resumen. `pnpm verify:leaks` en
**`208 OK · 0 FAIL`** (F19 nueva, 15 chequeos, **probada contra tres mutaciones**: una política de lectura abierta a `parts.project.read` sobre
las líneas dio 2 FAIL, un `GRANT UPDATE (status)` sobre `part_quotes` dio 1, y un `EXECUTE` de `anon` sobre `accept_part_quote` dio 2 —F10 y F19—;
revertidas, 0; F18 ahora cubre también `part_box_sizes`). `gen:sql-snapshot` regenerado sobre esa base (sonda nueva `partQuotesProbe`);
`pnpm test` en verde (3272 tests, 1 salteado: la regeneración intencional del golden de la tarjeta de cotización); `typecheck`, `lint` y
`build` en 0 errores y 0 warnings.

**Un solo test se puso rojo y era por este cambio, no previo:** `part-costs.sql-parity.test.ts` fijaba el `enforced_at` de `parts.cost.read`
con las dos tablas de B7; B10 declara además `part_quotes` y `part_quote_lines` (ahora las abre también), así que se actualizó el texto
esperado. No hubo ningún otro rojo, de modo que no hizo falta ninguna bisección.

**La suite e2e completa**, dos veces seguidas: **92 de 92 y 92 de 92** (8,3 y 8,4 min; 3 tests nuevos: los dos de
`repuestos-drawer-carrera.spec.ts`, del commit anterior, y el de los tamaños de caja de `repuestos-cotizador-config.spec.ts`, que además carga
los diez tramos reales y el redondeo). La base queda sin cotizaciones, tramos, cajas, tamaños ni versiones de factores.

## 2026-10-03 — B10b de repuestos-y-flujos: la pantalla del cotizador (`/cotizaciones-repuestos/nuevo` y `/[id]`)

B10b de `docs/repuestos-y-flujos.md` §12 (diseño en §9.2, §9.3 y §10.2), sobre el motor y las RPC de la base de B10. Una migración
chica, `20261002370000` (abajo). La pantalla tiene que verse y usarse como la planilla «REPUESTO &lt;vehículo&gt;.xlsx», para que nadie
tenga que volver a aprender: ver `src/features/repuestos/README.md`, «El cotizador (B10b, la pantalla)».

### Lo que dijo el dueño, anotado

- **Quien cotiza (`parts.quote.write`) ve los costos de sus cotizaciones; las compras y el margen siguen siendo sólo de
  `parts.cost.read`** (§14 #2, «Precisada… B10»). Es exactamente lo que la base de B10 ya hacía: «Cómo se leyó "los costos de la
  cotización respetan `parts.cost.read`"» (arriba, B10 base) dejó escrita la lectura estricta como un diseño aparte que no se hizo sin
  preguntar; la respuesta es que **no** hace falta. Las dos tablas se leen con una de las dos claves (F19), ninguna da una compra, un pago ni
  el margen (F16).
- **El costo 0 cae en el primer tramo.** El «0 – 100» de la planilla incluye el 0, y una pieza que trae el cliente («Prov. Cliente») cuesta
  0 y paga logística y caja: costo 0 → 30. **Reemplaza el punto 5 de la tabla de monedas de B10 («un costo exactamente 0… se pide el monto»)
  y la frase de §14 #4.** Regla: _el tramo más bajo de la foto incluye su límite inferior_ (`suggestLogistics`: `min < costo ≤ max`, o
  `costo = min` si ese `min` es el menor de todos los tramos). Sólo el más bajo: el 100 sigue siendo del primero y el 300 del segundo; un costo
  negativo o que no es un número sigue sin tramo (se pide el monto); si el primer tramo no arrancara en 0, un costo por debajo de su límite
  inferior tampoco tiene tramo. Se aplica **en el motor** (el único que calcula) y se prueba también **sobre la foto leída**
  (`quote-snapshot.test.ts`: tramos desordenados) y **sobre la foto que guarda la base** (`part-quotes.sql-parity.test.ts`). La tabla de
  tramos no cambia: el «Más de» que se guarda sigue siendo el «Hasta» del anterior y el primero sigue en 0. En `configuracion`, el texto
  del tramo más bajo («Desde 0 hasta 100», con `describeBracket(…, { lowest })`) y la ayuda de la tabla dicen lo mismo.
  **Los dos `COMMENT` de columnas** (`part_quote_lines.cost` y `logistics_suggested`) decían lo contrario: se corrigen en la migración.

### Sin ninguna de las dos claves, una cotización abierta por enlace no muestra nada (decisión)

El encargo pedía decidir si «ve sólo los totales o nada». **Nada: 404.** Razones: (1) la base ya no devuelve ni la cotización ni sus líneas
a quien no tiene `parts.quote.write` ni `parts.cost.read` (RLS de las dos tablas), así que «sólo los totales» exigiría una función
`SECURITY DEFINER` nueva que los exponga —otra superficie con costos detrás, para un caso que no existe en el uso real—; (2) los totales
son los precios al cliente, y esos ya están a la vista de quien lee repuestos **una vez aceptada** (`part_items.price`); antes de aceptar
es un borrador de trabajo de quien cotiza; (3) es el mismo criterio que `/repuestos/compras` (sin la clave, la ruta no existe). La
pantalla de `/[id]` se abre con una de las dos claves; `/nuevo`, sólo con `parts.quote.write`. Probado por e2e (404 sin las dos; sólo
lectura con `parts.cost.read`; sin `parts.project.write` se arma y se guarda, pero no se acepta).

### Cómo está hecha

1. **La pantalla manda lo tecleado; la acción calcula lo que se guarda.** Cada línea viaja como descripción, tipo, costo y —sólo si se
   pisan— logística y caja (`LineSaveInput`), nunca un total. `createPartQuoteWithLines` llama a `create_part_quote` (la única puerta de
   alta: la foto la arma la base), **lee esa foto y calcula cada línea con el motor sobre ella** (`resolveForSave`). El total que se ve en
   pantalla es una vista previa del mismo motor; si la configuración cambiara entre abrir y guardar, lo guardado es coherente con la foto
   de la cotización, no con lo que se veía. Si las líneas no entran, la cotización recién creada se borra (es un borrador).
2. **Una cotización nueva no existe hasta guardar.** No se crea un borrador al abrir `/nuevo` (quedarían huérfanos): se arma en el estado
   de la pantalla contra la configuración vigente de cada moneda (`queries/quote-config.ts`, `buildLiveSnapshot`: la misma regla que
   `create_part_quote`, activos de la moneda; «sin configuración en esa moneda» = ni tramo, ni caja, ni tamaño). Cambiar la moneda no
   convierte nada: se descartan los montos pisados (con un aviso) y se recalcula con la foto de la otra moneda.
3. **Las cuatro paradas de la grilla de teclado y la quinta.** Tab recorre descripción → costo → logística → tipo → caja, y —sólo si el tipo
   no tiene caja— el tamaño estándar. **El tipo de pieza vive en la celda «Tamaño de caja»** (el encargo fija las columnas de la planilla y
   ahí no hay una de tipo): elegirlo sugiere su caja y suelta una caja pisada para el tipo anterior. Es `useSheetGrid` con un parámetro
   nuevo, `focusSelector` (`'button, select, input'`; cada alternativa se acota a la celda: una coma sin acotar habría dejado pasar
   cualquier `select` de la hoja). **La fila de «agregar»** crea la línea con Enter o Tab y deja el foco en su costo (`flushSync`: un
   `setTimeout` dejaba la primera cifra llegar antes que el foco y la perdía, visto en el e2e).
4. **`XCell`, dos props nuevas en el núcleo** (`emptyLabel`: «pide el monto» en vez de `—`; `revertTitle`: «Volver al sugerido» en vez de
   «Revertir a los valores por defecto»); los demás usos no cambian. Borrar el número de una celda con sugerencia vuelve a lo sugerido;
   escribir el mismo valor que sugiere la tabla no cuenta como «modificado».
5. **La referencia lateral sale de la foto**, no de la configuración viva: lo que se ve es exactamente lo que usa cada celda. Dos copias del
   contenido (al costado en `lg`+, abajo y plegada en el teléfono) y CSS decide cuál se ve; sin JavaScript y sin parpadeo al hidratar.
6. **Aceptar muestra antes qué se va a crear** (descripción, precio, moneda, fase) y después lleva a
   `/repuestos/proyectos/[id]?resaltar=id,id` con los repuestos nuevos resaltados (la hoja los trae a la vista). Con cambios sin guardar,
   «Aceptar» guarda primero (`savePartQuoteLines` devuelve el id de cada línea nueva, para que guardar de nuevo no la duplique). Aceptar
   dos veces da el **PT409** legible dentro del diálogo y deja la pantalla en sólo lectura. Con más de una fase inicial activa pide cuál.
7. **El encabezado.** Año, marca y modelo salen de las columnas del vehículo; **la versión no tiene columna** y sale del nombre quitándole
   lo anterior (`deriveVersion`: «2022 TOYOTA RAV4 XLE» → «XLE»). Un vehículo que no se puede leer (externo, en la papelera) muestra su
   nombre tal cual, sin inventar las partes. **El origen es «Bodega EEUU»**, fijo: el proyecto no guarda dónde está la pieza y el bloque
   importado de la planilla es el de la bodega.
8. **Desde el proyecto y desde el menú.** «Cotizar repuestos» (sólo con `parts.quote.write`) abre `/nuevo` con el proyecto y `returnTo` (la
   URL de la pantalla); la sección «Cotizaciones» del proyecto (en un `<Suspense>`, sólo con una de las dos claves) lista las suyas con
   estado y el total **guardado** de cada bloque. Sin proyecto, el primer paso es elegirlo (`PartProjectCombobox`, sólo proyectos de un
   vehículo) o crearlo (`NewProjectModal` con `onCreated`). Un proyecto cerrado no se cotiza (el botón lo dice; la base lo rechaza).
   El ítem «Cotizar repuestos» entra a `PARTS_NAV` con `parts.quote.write`, y `'parts.quote.write'` a `PermissionKey`.

### La migración `20261002370000_part_quote_accept_order`

`accept_part_quote` insertaba todos los repuestos con el mismo `created_at` (`now()` es el instante de la transacción) y la hoja del
proyecto ordena por `created_at, id`: **los tres repuestos de una cotización salían en el orden de un uuid al azar** (lo mostró el e2e:
retrovisor antes que parachoque). Ahora cada `INSERT` lleva `created_at = clock_timestamp()` y nacen en el orden de las líneas. El resto
del cuerpo es idéntico; `CREATE OR REPLACE` repite el `REVOKE … FROM anon` con firma completa (regla de `anon-grants`). Además corrige los
dos `COMMENT` del costo 0. Sin datos. La sonda `part-quotes-probe` suma `itemsInLineOrder` (con dos líneas sólo atrapa la mitad de las
veces; el e2e, con tres, casi siempre).

### Qué no hace

- **No muestra cantidad ni condición** en la hoja: la planilla no las tiene. La línea guarda cantidad 1 y sin condición; se corrigen en el
  repuesto una vez aceptada. (La columna y el CHECK existen: agregarlas es una celda más, no un cambio de base.)
- **No hay «descartar»**: una cotización `cancelled` no la crea nadie hoy (no hay RPC ni `GRANT` de `status`). Se borra el borrador.
- **Guardar un borrador no es atómico** ni detecta una edición concurrente: son escrituras por la RLS (insertar, actualizar, borrar, en
  ese orden); gana la última. Si hiciera falta un `p_expected_updated_at`, es una RPC (con `PT409`, nunca `40001`) y otra migración.
- **No hay proyectos de «venta suelta» en el selector** del primer paso: se cotizan repuestos de un vehículo.

### Verificación (B10b)

Con la CLI instalada (2.109.1), en el árbol principal. **`supabase db reset` limpio, antes de cualquier e2e:** `bash scripts/rbac-smoke.sh` →
`3658 líneas de CSV · asserts en FAIL=0 · ROLE_GATE MISMATCH=0` (la única línea del stdout con «FAIL» o «MISMATCH» es ese resumen), baseline sin
cambios (la migración sólo reemplaza el cuerpo de una función y dos `COMMENT`), y `--check` enseguida: `baseline.csv` y `baseline-policies.sql`
idénticos, mismo resumen. `pnpm verify:leaks` → **`208 OK · 0 FAIL`**. `pnpm gen:types` sin cambios en `database.generated.ts`;
`pnpm gen:sql-snapshot` regenerado sobre esa base (la migración nueva, el cuerpo de `accept_part_quote` y la sonda `itemsInLineOrder`).
`pnpm test` **3327 pasan, 1 salteado** (la regeneración intencional del golden de la tarjeta de cotización, como en B10); `typecheck`, `lint`
(0 warnings), `prettier --check` y `build` (con las dos rutas nuevas) en verde. Ningún sql-parity se puso rojo, así que no hizo falta ninguna
bisección. **La suite e2e completa, dos veces seguidas: 108 de 108 y 108 de 108** (9,3 y 9,4 min; 17 tests nuevos en
`e2e/repuestos-cotizador.spec.ts`).

El e2e cubre lo pedido: el RAV4 armado **sólo con el teclado** (importado 600 Parachoque → 920 y 240 Fender con la logística pisada a 80 → 456,
total del bloque 1.376,00; local 200 + 40 + 30 → 270 y 281), guardar y volver al proyecto de origen, aceptar y ver los tres repuestos con su
precio (920, 456, 281, en el orden de las líneas) y el PT409 de la segunda aceptación, y cambiar un tramo en la configuración sin que la
cotización guardada cambie (una nueva ya toma el cambio); además el costo 0 → 30, lo pisado y «Volver al sugerido», el tipo sin caja con los
tamaños estándar, «Falta configurar…» (general y por moneda), los permisos (404 sin las dos claves, sólo lectura con `parts.cost.read`, sin
aceptar sin `parts.project.write`), la referencia lateral, y 390 px (la página no se desplaza; cada bloque, sí, dentro de su contenedor; la
referencia, abajo y plegada). **Honestidad sobre un flaco:** dos corridas del primer borrador del spec fallaron una vez cada una por la carrera
del foco de la fila de «agregar» (punto 3 de arriba); con `flushSync` pasó 3 veces seguidas el archivo entero y las dos pasadas completas.

## 2026-10-03 — B12: la tarjeta «Repuestos» en la ficha del vehículo

Paso B12 de `docs/repuestos-y-flujos.md` §12, **sin migración**. Detalle en el README de `repuestos`.

- **Sin la clave no hay tarjeta, y no hay nada en su lugar.** `getVehiclePartsCard` devuelve `null` sin
  `parts.project.read` (efectiva, con la perspectiva); la página no monta ni acordeón vacío ni aviso.
- **Nunca un costo.** La tarjeta sólo lee `part_projects`, `part_items` (fase y stock), `part_states` y la llegada
  (B5). Ni `parts.cost.read` la hace mostrar costos: viven en el proyecto.
- **Un fallo de lectura no se convierte en «sin repuestos».** Regla de `f264a38b` aplicada a la tarjeta, y a
  `getPartStates` y `getVehicleArrivals`, que hacían `data ?? []`: ahora registran, reintentan una vez y lanzan al
  `error.tsx`. Consecuencia buscada: un 502 sostenido en `part_states` deja de mostrar proyectos «sin fases» y muestra el
  error con su botón de reintentar.
- **Slot en vez de import.** `VehicleLogisticsDetail` recibe `partsCard: ReactNode`; así `vehiculos` no depende de
  `repuestos`.
- **Plegada en USA**, como «Transporte»: es referencia, no el trabajo de esa pantalla.
- **Hallazgo colateral, corregido en lo mínimo:** la columna principal de `/vehiculos/usa/[id]` sin `min-w-0` ensanchaba
  la grilla en teléfono y cortaba las tarjetas laterales. Queda **sin tocar** el desborde de página a 390 px de esa ficha
  (la tira de pestañas «Resumen / Cotizaciones / Seguimientos», previa a B12): el e2e de teléfono afirma que la
  tarjeta cabe, y el scroll de página sólo en logística.

## 2026-10-03 — B11 de repuestos-y-flujos: el aviso «repuestos en curso» en la papelera (`_trash_preview`, `trash_vehicles` y un golden de lo que no cambió)

Paso B11 de `docs/repuestos-y-flujos.md` §12, con las respuestas del dueño a #8 y #3 de su §14 (B13, el importador del
Excel, **se descartó**: los proyectos se cargan a mano). La regla completa está en `docs/papelera-vehiculos.md` §7,
«Repuestos en curso». Migración `20261002380000`, sin tablas, claves ni datos.

- **Dos funciones en producción, reemplazadas desde su cuerpo vigente.** `_trash_preview` y `trash_vehicles` se reescriben con
  `CREATE OR REPLACE` partiendo del cuerpo de `20260918140000`, que antes de escribir nada se comprobó **byte a byte** contra
  `pg_get_functiondef` de la base local (nadie lo había redefinido). El diff contra el cuerpo anterior es **sólo aditivo** (una
  línea cambia: el `return` de `trash_vehicles`), y la migración repite el `REVOKE … FROM anon` con firma completa.
- **«En curso» es derivado, sin bandera.** Un proyecto del vehículo con un ítem en una fase no final (`part_states.is_final`) y
  fuera de stock (`surplus_at` nulo). **No mira `closed_at`**: la definición del dueño no lo pide, y cerrar archiva sin exigir
  terminar. Un proyecto cerrado con un ítem en una fase no final sigue contando; la sonda lo fija para que un cambio de criterio
  sea una decisión y no un accidente.
- **Por rol, no por clave.** Es lo que ya hace toda la papelera (§10: mandar, confirmar, lotes, restaurar y extender salen de
  `get_my_role()`, justificado con «sembrar claves sólo para esto dejaría dos escrituras vecinas bajo dos mecanismos»). Una clave
  para esta única regla rompería esa uniformidad, y un rol aditivo con `parts.project.read` no debería cambiar quién borra un
  vehículo. Migra con las demás si la papelera pasa a claves (Fase 4 del RBAC).
- **El asesor ya estaba bloqueado por cualquier advertencia; B11 le cambia el texto, no la regla.** El mensaje nombra hasta tres
  repuestos con su fase y «y N más». Los demás motivos del asesor conservan su mensaje exacto (pagos, final, reserva, cliente,
  logística, cotizaciones ajenas). Owner y admin pueden, confirmando.
- **El lote lo excluye para todos los roles que pueden hacer lotes** —owner y admin; el asesor no puede (`Un asesor no puede
hacer borrado por lotes`)—, porque un lote no tiene confirmación por vehículo, que es lo que una advertencia pide. **Se informa**:
  `trash_vehicles` devuelve `excluded` = `[{origin, id, code, label, message}]` ordenado por nombre, y si el lote se queda sin
  raíces el error nombra a los excluidos. **Sólo los repuestos se informan**; las demás exclusiones (bloqueos, el resto de las
  advertencias) siguen en silencio como en §9 — ampliarlo es tocar el mismo `continue`. `trash_vehicles` devuelve ahora **siempre**
  la clave `excluded` (vacía fuera de un lote): es la única diferencia de forma. `trash_bulk_candidates` **no se tocó**: ya filtra
  con `_trash_preview`, así que no propone un vehículo con repuestos en curso; la exclusión de `trash_vehicles` cubre la carrera
  (alguien carga un repuesto entre que se armó la lista y se confirmó), y el e2e la reproduce.
- **Los nombres salen por encima de `parts.project.read`.** Las dos funciones son `SECURITY DEFINER` y el asesor no tiene esa clave
  por defecto: su mensaje trae la descripción y la fase de los repuestos de un vehículo que él mismo cargó, y nada más (ni cliente,
  ni precio, ni costo). Es lo que pidió el dueño («el mensaje nombra los repuestos»); queda dicho para que no se descubra después.
  `verify:leaks` no lo marca: no hay una fuga de columnas, sino un mensaje acotado a lo que el asesor ya conoce de su vehículo.

### Por qué hay un golden de lo que NO cambió

Hasta B11 **ninguna prueba miraba las advertencias de `_trash_preview`** (pagos, reserva, embarque, DUI, venta, final activa,
comprobante, vínculos) ni los mensajes de `trash_vehicles`: la red de la papelera medía las vistas de `web`, los hijos, la purga y los
candidatos, no el cálculo que ahora se reescribió. Con dos funciones en producción reemplazadas enteras, «los tests siguen en verde»
no decía nada. Entonces:

1. se escribió la sonda (`test/sql-parity/trash-parts-probe.ts`) cubriendo **cada advertencia vieja** con su texto exacto, el
   mensaje del asesor para los otros motivos, el del admin sin confirmar, la huella, el lote que excluye en silencio y el «ningún
   vehículo cumplía»;
2. se **corrió contra los cuerpos viejos, antes de aplicar la migración**, y esa salida es `test/sql-parity/trash-parts.pre-b11.json`
   (un golden, como `state-transition-matrix.pre-a7.json`: no se regenera);
3. con la migración aplicada, `trash-parts.sql-parity.test.ts` exige que la vista previa de cada vehículo, **sin la advertencia
   nueva**, sea la de antes, y que todo lo demás sea igual salvo la clave `hasExcludedKey`.

`trash-policies`, `trash-readers`, los de purga y las otras sondas de la papelera **no se modificaron**, y el snapshot que regeneran
con la migración puesta es **byte a byte** el anterior en todo menos `trashPartsProbe` (nueva), `migrationFiles` y `migrationsDigest`.
**La prueba muerde:** con los cuerpos viejos puestos de nuevo, el e2e falla en exactamente sus tres tests de lo nuevo (el aviso del
owner, el mensaje del asesor y el lote) y pasa en los dos de «sin aviso».

### Cosas que quedan, dichas

- **El modal de confirmación sigue invitando al asesor a confirmar** una advertencia que la base le va a rechazar (hoy vale para
  cualquier advertencia, no sólo repuestos): ve el aviso, tilda, confirma y recibe el error con los repuestos nombrados. La UI no
  conoce el rol; cambiarlo es otro paso. **Resuelto el 2026-10-03** (migración `20261003110000`, entrada «Cierre de repuestos»): la
  vista previa del asesor trae el bloqueo y el modal no ofrece confirmar.
- **«¿Por qué no me propone éste?»** (§9): un vehículo excluido de la lista de candidatos por repuestos en curso no se explica en la
  pantalla de lotes; sólo el texto de los márgenes menciona «repuestos en curso». Informarlo es tocar `trash_bulk_candidates`.
- **`docs/PLAN.md`** tenía todavía la cabecera vieja de «hechos y pendientes» de repuestos (de mucho antes de B11); no es de este paso. **Resuelto el 2026-10-03:** dice «terminado», con una tabla de pasos y una sección de deuda.

### Verificación (B11)

Con la CLI instalada (2.109.1), en el árbol principal, en este orden y sobre **una** base recién reseteada (`supabase db reset`, antes de
cualquier e2e): `bash scripts/rbac-smoke.sh` → `3658 líneas de CSV · asserts en FAIL=0 · ROLE_GATE MISMATCH=0` (la única línea del stdout
con «FAIL» o «MISMATCH» es ese resumen), baseline sin cambios en `git` (la migración no toca políticas ni catálogo) y `--check`
enseguida: `baseline.csv` y `baseline-policies.sql` idénticos, cero residuo (126 tablas con RLS). `pnpm verify:leaks` →
**`208 OK · 0 FAIL`**. `pnpm gen:types` sin cambios; `pnpm gen:sql-snapshot` regenerado dos veces con el mismo resultado (la segunda,
byte a byte). `pnpm test` **3360 pasan, 1 salteado** (3327 antes; los 33 nuevos son `trash-parts.sql-parity.test.ts`), con
`anon-grants`, `trash-policies`, `trash-readers` y los tests de purga **sin modificar**; `typecheck`, `lint` (0 warnings), `prettier
--check` y `build` en verde. Ningún sql-parity se puso rojo, así que no hizo falta ninguna bisección. **La suite e2e completa, dos
veces seguidas: 118 de 118 y 118 de 118** (9,8 min cada una, 0 reintentos; 5 tests nuevos en `e2e/repuestos-papelera.spec.ts`: el
asesor bloqueado con el mensaje que nombra los repuestos, el owner con el aviso y confirmándolo —el proyecto sigue vinculado, con
sus 4 ítems—, el owner sin aviso con todo entregado, el asesor que sí puede con todo entregado, y un lote en el que un vehículo gana un
repuesto entre que se armó la lista y se confirmó: el lote manda al otro y el toast dice cuál quedó afuera y por qué).

## 2026-10-03 — Cierre de repuestos: la bodega de origen de la cotización, el bloqueo de rol en la vista previa de la papelera y el desborde de la ficha de USA

Tres ajustes de pantalla que quedaban al cerrar B1–B13 (`docs/PLAN.md`). Dos migraciones, `20261003100000` y `20261003110000`, sin
datos y sin backfill.

### La cotización guarda la bodega (`20261003100000`)

- **Antes** el encabezado decía «Origen: Bodega EEUU» como una constante del código (`QUOTE_ORIGIN_LABEL`); la planilla dice de dónde
  vienen las piezas («MIAMI»). **Ahora** `part_quotes.warehouse_company_id` guarda una empresa de Contactos con propósito
  `bodega_eeuu` (§3.3), y el encabezado la muestra **en mayúsculas, como la planilla**: un selector mientras se edita, texto cuando
  es de sólo lectura. La función pura es `quoteOriginLabel` (`quote/lib/quote-vehicle.ts`).
- **Opcional.** Una cotización se arma sin saber todavía de qué bodega sale, y las que ya existían no tienen ninguna: el encabezado
  dice «Sin bodega elegida» en vez de inventar una. Con **una sola** bodega posible una cotización nueva ya la trae elegida; con varias
  se elige. Sin categoría marcada caen todas las empresas compartidas y la pantalla avisa qué marcar en Contactos (la misma regla de §3.3
  que el resto de los selectores).
- **`ON DELETE SET NULL`**, como las cinco columnas de empresa de `part_items`. Borrar la empresa no se frena, pero **se avisa**:
  `getContactCompanyUsage` suma `partQuotes` («Dónde aparece» y el mensaje de borrado). La alternativa, `RESTRICT` como en las compras, se
  descartó: una cotización guarda la bodega como dato de la planilla, no plata gastada.
- **No cambia la firma de `create_part_quote`.** La acción guarda la bodega con un `UPDATE` justo después de crear (y la cotización se
  borra si falla, como ya hacía con las líneas): evita un `DROP + CREATE` de una función `SECURITY DEFINER` para un dato opcional. La
  columna se puede editar en un borrador (`GRANT UPDATE` por columna; la política «part_quotes: editar» ya exige `parts.quote.write` y
  `status = 'draft'`); en una aceptada la RLS esconde la fila.
- **El trigger `enforce_part_quote_warehouse`** (`SECURITY DEFINER`, sin `EXECUTE` para nadie salvo `service_role`) exige que la empresa
  exista y sea **compartida** (23514). Sin él, quien cotiza podía apuntar la columna a cualquier uuid que conociera —una empresa privada
  de otra persona— y leer su nombre. **Sólo mira cuando la columna cambia**: una bodega que pasó a privada después no impide guardar la
  cotización.
- **`parts_contact_names` gana una rama** (cuerpo de `20261002300000` más una rama, `CREATE OR REPLACE` con el `REVOKE` repetido): nombra a
  la bodega de una cotización **sólo para quien puede leer cotizaciones** (`parts.quote.write` o `parts.cost.read`; la función es
  `DEFINER` y no pasa por la RLS de `part_quotes`, así que el gate está escrito en el cuerpo). Es lo que permite mostrar el nombre de una
  bodega que ya no figura entre las opciones sin dejar un uuid en pantalla.
- **La red.** `enforce_part_quote_warehouse` y `trg_part_quotes_warehouse` entran a `MANIFEST_FUNCTIONS` y `MANIFEST_TRIGGERS`;
  `columnUpdateGrants('part_quotes')` pasa de `['notes']` a `['notes', 'warehouse_company_id']`; la sonda de cotizaciones mide el
  comportamiento (compartida entra, privada y fantasma se rechazan con 23514, `NULL` siempre se puede, una aceptada y quien no cotiza no
  cambian nada, el nombre llega a quien cotiza —también después de pasar a privada— y no a quien sólo lee repuestos, borrar la empresa
  deja `NULL`). e2e: el selector sin la privada, elegir y guardar, cambiar en el borrador, la aceptada en sólo lectura, la empresa que pasa
  a privada o se borra, y el aviso sin categoría marcada.

### El modal de la papelera muestra el bloqueo del rol (`20261003110000`)

- **Lo que había.** B11 dejó dicho: «el modal de confirmación sigue invitando al asesor a confirmar una advertencia que la base le va a
  rechazar». La vista previa era igual para todos los roles; el asesor veía una advertencia, tildaba «Entiendo…», apretaba «Mandar a la
  papelera» y recibía el rechazo como un toast. **El modal ya mostraba un bloqueo sin botón cuando la vista previa lo traía** —el hueco
  estaba en que para el asesor la vista previa no lo traía—, así que el arreglo está en la vista previa y no en el modal.
- **Dónde.** `trash_preview` (el envoltorio público que llama la UI) aplica al asesor lo que `trash_vehicles` le rechazaría **y se puede
  decidir mirando la propia vista previa**: una raíz que no es de USA (`solo_usa`) y cualquier advertencia, incluida «repuestos en curso»
  (`solo_admin`, con el mismo mensaje que el escritor, el que nombra los repuestos). La raíz pasa a `allowed = false`, las advertencias se
  conservan y la huella no cambia. Owner y admin: la vista previa **tal cual** (una prueba lo compara). El modal sólo cambia en el botón
  («Entendido» en vez de «Cancelar» cuando hay bloqueo) y en dos `data-testid`.
- **Por qué no en la UI.** El modal no conoce el rol, y duplicar la regla en TypeScript sería una réplica que se desfasa; la regla vive
  en SQL (CLAUDE.md: la UI nunca es la fuente de verdad de los permisos). El escritor sigue recalculando y rechazando por su cuenta: el
  bloqueo de la vista previa es información, no el control.
- **Límite que se deja dicho.** El envoltorio no lee tablas (no entra en la red `trash-readers`), así que no ve que el vehículo sea del
  asesor (`created_by`) ni que tenga cotizaciones de otro asesor: eso lo sigue rechazando `trash_vehicles` al confirmar, con su mensaje.
  Leerlo desde el envoltorio lo haría un lector de vehículos y de cotizaciones, y su clasificación sería otra decisión.
- **Los dos mensajes están duplicados a propósito** (cada función escribe los suyos) y `trash-parts.sql-parity.test.ts` compara el de la
  vista previa con el que levanta el escritor: si se separan, se pone rojo.

### El desborde de `/vehiculos/usa/[id]` a 390 px: no se reproduce, y ya estaba cerrado

- Se pidió que la tira «Resumen / Cotizaciones / Seguimientos» scrolleara dentro de su contenedor porque la página desbordaba 117 px a
  390 px. **No se pudo reproducir:** con 8 vehículos del seed y los 3 de la fixture de B12, en todas las pestañas, `scrollWidth −
clientWidth` de la página da **0**; la tira ya es `overflow-x-auto` y mide 471 px de contenido dentro de un contenedor de 318.
- **El 117 coincide con otra medida:** el borde derecho de la última pestaña («Vitrina» termina en 507 px) menos los 390 del teléfono,
  que es lo que scrollea **dentro** de la tira y no mueve la página. Lo que protege a la página es el `min-w-0` de la columna principal
  que B12 agregó (lo que su entrada llamó «corregido en lo mínimo»): esa entrada decía que el desborde de página de esa ficha seguía sin
  tocar, y **con ese cambio puesto no es cierto**. **Prueba de que la aserción muerde:** sacando sólo ese `min-w-0`, el e2e de teléfono
  falla (la grilla se ensancha y la tarjeta termina en 449 px); con él puesto, pasa.
- **Qué cambió entonces:** sólo el e2e de B12. `cardFits` ya no exceptúa `/vehiculos/usa/[id]`: exige que la página entera no scrollee de
  lado en las dos fichas. **El componente no se tocó** (`DetailTabs` ya hacía lo pedido; agregarle clases sin un desborde que corregir
  habría sido ruido en un componente de 14 pantallas).

### Verificación (cierre)

Con la CLI instalada (2.109.1), en el árbol principal, en este orden y sobre **una** base recién reseteada (`supabase db reset`, antes de cualquier
e2e; las 40 migraciones nuevas y el seed aplican limpios): `bash scripts/rbac-smoke.sh` → `3658 líneas de CSV · asserts en FAIL=0 · ROLE_GATE
MISMATCH=0` (la única línea del stdout con «FAIL» o «MISMATCH» es ese resumen; 126 tablas con RLS, cero residuo), `baseline.csv` y
`baseline-policies.sql` **sin cambios en `git`** (las dos migraciones no tocan políticas ni el catálogo de claves) y `--check` enseguida:
ambos idénticos. `pnpm verify:leaks` → **`208 OK · 0 FAIL`**. `pnpm gen:types` sin más diferencia que las dos columnas de `part_quotes`;
`pnpm gen:sql-snapshot` regenerado dos veces, **byte a byte igual** entre sí y contra el generado antes del reset. `pnpm test` **3385
pasan, 1 salteado** (3360 antes; los 25 nuevos: `quoteOriginLabel`, el conteo de cotizaciones por empresa, la sonda de la bodega y la de la
vista previa del asesor) con `anon-grants`, `trash-policies`, `trash-readers` y los de purga **sin modificar**; `typecheck`, `lint` (0 warnings),
`prettier --check` y `build` (0 warnings) en verde. Ningún `sql-parity` se puso rojo, así que no hizo falta ninguna bisección. **La suite e2e
completa, dos veces seguidas: 123 de 123 y 123 de 123** (10,8 min cada una, 0 reintentos; cinco tests nuevos en
`e2e/repuestos-cotizador.spec.ts` —el selector sin la privada, la aceptada en sólo lectura, la empresa que pasa a privada o se borra, el borrador
que sigue guardándose y el aviso sin categoría marcada—, el del asesor de `e2e/repuestos-papelera.spec.ts` reescrito para que sea un bloqueo, y
`e2e/repuestos-ficha-vehiculo.spec.ts` exigiendo que la página no scrollee de lado en las dos fichas).

## 2026-10-03 — La vitrina de un vehículo se publica con una clave (`vehicles.showcase.write`), no con un rol

Cualquier asesor ve y edita la pestaña «Vitrina» (`?vtab=vitrina`) de `/vehiculos/usa|china|oficina/[id]`: publicar/despublicar,
destacado, precio público y nota. Migración `20261003120000`. Antes la cerraban tres capas que miraban el rol —la pantalla
(`isAdminOrOwner` en USA, `canManage` en China/Oficina), las actions (`checkAdminOrOwner()`) y la RLS (`"vehicles: editar"` sólo deja al
asesor que creó el vehículo; `catalog_vehicles` y `office_vehicles` son `FOR ALL` de admin/owner)— y un asesor recibía cero filas.

### Qué quedó

- **La clave `vehicles.showcase.write`** (módulo nuevo `vehicles`, «Vehículos» en la matriz de `/configuracion/roles`), sembrada por
  `roles.key` en `owner`, `admin` **y** `advisor`, `ON CONFLICT DO NOTHING`, con el guardián de `role_permissions` apagado alrededor del
  `INSERT` (como B1/B9/B10). Nace con su punto de enforcement: las dos RPC de abajo.
- **`set_vehicle_showcase(p_origin, p_id, p_patch jsonb)`** — `SECURITY DEFINER`, escribe **sólo** `is_public`, `public_highlight`,
  `public_price_usd` y `public_price_note` (Oficina: las dos primeras; no tiene override ni nota: su precio público es `price_usd`) de
  `vehicles` / `catalog_vehicles` / `office_vehicles`. Valida sesión, cuenta no bloqueada, la **clave real** (la perspectiva no entra: es
  simulación de UI), la lista cerrada de claves del parche con su tipo, el precio no negativo y que la fila **no esté en la papelera**.
  Una clave presente con `null` es una escritura (borrar el override); una ausente no toca la columna.
- **`apply_vehicle_public_price(…)`** — la otra mitad (abajo, «El recálculo»). Escribe sólo las seis columnas `public_price_*` derivadas.
- **Ni una política ni un `GRANT` de tabla cambió.** «El asesor gana sólo las columnas de vitrina»: una política de `UPDATE` no acota
  columnas, así que abrirla para quien tenga la clave habría dejado a cualquier asesor con sesión escribir la fila entera (estado, precios de
  compra, creador) llamando a la API. Una función con lista cerrada sí. Lo mide la sonda (`directRows`: el `UPDATE` directo de un asesor que no
  creó la ficha sigue en 0 filas en los tres orígenes) y la F20 de `verify:leaks`.
- **Pantalla**: `canPublish` (= `getEffectivePermissions().has('vehicles.showcase.write')`, perspectiva ya aplicada) aparte de `canManage`.
  USA: la pestaña y el `PublishedBadge` van por `canPublish`. China/Oficina: viaja por `ChinaCatalogClient`/`OfficeCatalogClient` →
  `*QuickDrawer` → `*QuickDrawerBody` y por `*VehicleTabs`; **no se reutilizó `canManage`**, que sigue habilitando editar la ficha, la compra
  China, el FOB y la ficha técnica (un asesor publica y no edita; el e2e lo mide con el botón «Editar precio»). Los contextos que no pasan el
  flag (el cotizador monta `OfficeQuickDrawerBody` y el drawer de China) no muestran la pestaña. Con la perspectiva «asesor» el dueño ve lo
  mismo que un asesor real, también cuando la clave se le quita al rol.
- **Actions**: `setVehiclePublishing`, `setCatalogVehiclePublishing` y `setOfficeVehiclePublishing` llaman a la RPC. Dejaron de hacer
  `checkAdminOrOwner()` y de adivinar el motivo de las cero filas: el único punto de enforcement es la RPC y su mensaje llega tal cual
  («No tenés permiso…», «El vehículo está en la papelera: restauralo para poder publicarlo en el sitio.», «la ficha ya no existe»). Se
  descartó un pre-chequeo de la clave en TypeScript: duplicaría la regla y costaría un viaje más.

### El recálculo del precio público

`recalculate{Usa,China,Office}VehiclePublicPrice` escribían `public_price_*` con el cliente del usuario: con un asesor que no creó la ficha la
RLS devuelve **cero filas, sin error**, y el precio quedaba viejo. Ahora (`writePublicPrice` en `public-price-actions.ts`) el `UPDATE`
directo lleva `.select('id')`; si encuentra la fila (admin/owner, o el asesor que creó el vehículo USA) todo sigue como estaba —y sin depender de
que conserven la clave—; si no, cae a `apply_vehicle_public_price`. **Sólo las funciones de una fila**: `recalculateAll*` (publicar una
fórmula, mover un tipo de cambio) las corre admin/owner y no cambian. Los cinco valores de la RPC tienen `DEFAULT NULL`, así que «sin precio»
es llamarla sólo con el origen y el id (el cliente tipado no deja pasar un `null`). Probado: con el respaldo apagado, el e2e falla con
`public_price_from_usd = null`.

**Lo que `apply_vehicle_public_price` no puede hacer es recalcular**: el motor vive en TypeScript, así que la RPC confía en los números que
recibe (con los `CHECK` de par y de orden de la tabla y «no negativo»). No es una capacidad nueva —quien tiene la clave ya fija el override de la
BASE, y de él sale el rango—, pero queda dicho: la clave permite acotar el rango público de un vehículo, no sólo publicarlo.

### Lo que no cambia

`web_settings.show_*` (los interruptores del sitio por origen) y la marca «vitrina» de las fases (`vehicle_states.is_public_listing`) siguen
siendo de configuración; ninguna de las dos RPC los toca. Tampoco `/configuracion/flujos` ni nada de logística. El drawer rápido de USA sigue sin
panel de publicación (lo monta también el cotizador); los `PublishedBadge` de China/Oficina ya se mostraban a todos y no se tocaron.

### Verificación

- `supabase db reset` con la CLI instalada (2.109.1, árbol principal), `pnpm gen:types` (alias `vehicles.showcase.write` en `PermissionKey`) y
  `pnpm gen:sql-snapshot` regenerado (sonda nueva `vehicleShowcaseProbe`: asesor que no creó el vehículo publica los tres orígenes, ninguna otra
  columna se mueve, lista cerrada, sin clave y bloqueado → 42501, papelera → `en_papelera`, precio derivado, ACL; las dos RPC clasificadas
  `filtra` en `trash-readers.ts`).
- `src/features/vehiculos/lib/vehicle-showcase.sql-parity.test.ts` (42 asserts). `pnpm verify:leaks`: **214 OK · 0 FAIL** (F20 nueva, 6
  chequeos, **probada contra una mutación**: una política de `UPDATE` abierta sobre `vehicles` da FAIL; revertida, 0).
- `./scripts/rbac-smoke.sh` sobre `db reset` limpio: `FAIL=0 · ROLE_GATE MISMATCH=0`, 126 tablas con RLS, cero residuo; baseline regenerada
  (sólo los contadores de `permissions` y `role_permissions`: 43 líneas modificadas, 0 nuevas; `baseline-policies.sql` idéntico) y `--check`
  inmediatamente después idéntico (`docs/rbac/README.md`).
- `e2e/vitrina-asesor.spec.ts` (9 tests): **`asesor1`, que no creó los vehículos, publica uno USA y uno China desde la pestaña y el precio
  público se recalcula** (se mide en la base: el piso del rango sigue al override y cambia cuando el override cambia; `updated_by` es el
  asesor); Oficina publica y destaca; el asesor no ve «Editar» ni el editor de precios; sin la clave no ve la pestaña en ninguno de los tres
  orígenes; el dueño en perspectiva «asesor» ve lo mismo que un asesor, con y sin la clave; un vehículo en la papelera abierto en otra pestaña
  se rechaza con el mensaje claro y no se escribe.
- `pnpm test` (3435 tests), `typecheck`, `lint` y `build` en 0 errores y 0 warnings. **La suite e2e completa, una vez: 131 de 131** (11,7 min,
  con los 9 tests nuevos); no se repitió una segunda vez seguida.

## 2026-10-03 — F1 de flujos-por-origen: las reglas de un flujo como dato, y el umbral de demora decidido en un solo lugar

Primer paso de `docs/flujos-por-origen.md` (§4, §12). Migraciones `20261003130000` (el valor de `log_action`) y `20261003140000`.
Las cuatro reglas de un flujo —participación en logística, alerta por demora, vitrina del sitio y portal del cliente— dejan de estar fijas en
`FLOW_CAPABILITIES` y se encienden y apagan desde `/configuracion/flujos` → «Ajustes del flujo» → Reglas. Con `flow_settings` vacía todo es lo
de hoy.

### Lo que el documento decía y el código no: la demora tiene seis lectores, no uno

§0.1, §4.2, §8 y §9 decían que la alerta por demora tenía **un** lector, el cron `notify_stalled_logistics_vehicles`, y que apagarla sólo
cambiaba al cron. Contado el 2026-10-03 son seis puntos que calculaban el umbral, cada uno con su copia de `stale_after_days ?? valor por
defecto ?? 15`: el cron; el KPI «Trabados» del dashboard (`dashboard/queries/admin-operations.ts`); «Vehículos trabados» y el umbral de Medición
(`logistica/queries/logistics-metrics.ts`); el cuello de botella de La cadena y de Medición (`logistica/lib/phase-bottleneck.ts`, con
`chain-page.ts` y `medicion/page.tsx`); el explicador de flujo (`flow-explainer.client.ts`); y la pantalla de configuración, que sólo muestra el
umbral configurado. Ninguno vive en una vista de `web` ni en el portal (`portal_snapshot` no mira la demora), así que nada de lo consumido por
`elimportador-web` cambia. No son lectores: `vehiculo/[id]/page.tsx`, `chain-groups.ts` y `phase-duration-card.tsx` (sólo lo reciben o lo
mencionan en un comentario). El tablero `operations-board.ts` que `admin-operations.ts` nombraba como espejo ya no existe.

Con sólo el cron modificado, apagar la demora dejaba al dashboard y a Medición marcando «trabados» mientras la campanita callaba: exactamente la
contradicción que el código prohíbe en su propio comentario («los tres tienen que dar el mismo número o el dashboard contradice a las
notificaciones»). Se pidió elegir antes de escribir; la decisión del dueño fue la opción B.

### Decisión

- **Un solo lugar**: `flow_stale_threshold(flow, own)` en SQL y su espejo `effectiveStaleThreshold(policy, own)` en
  `configuracion/lib/stale-policy.ts` devuelven **0 —«sin alerta»— si la regla del flujo está apagada**, y si no el umbral propio, o el de
  `app_settings`, o 15. Cero ya significaba «sin alerta» en todos los lectores (opt-out de `stale_after_days = 0`), así que **ningún lector
  necesita una rama propia**: cambian el `?? valor por defecto` por la función. El cuello de botella, sin umbral, cae a la magnitud (como ya hacía
  con un umbral 0); las tarjetas de Medición y el explicador dicen que la alerta está apagada en vez de «0 días».
- La política (`{ enabled, defaultDays }`) la lee `getStalePolicy()` (servidor) o `fetchStalePolicy()` (navegador). El fallback de 15 días vivía
  en dos constantes y un literal; ahora es `STALE_DAYS_FALLBACK`.
- `set_flow_rule(flow, rule, enabled, expected_updated_at)`: la única puerta de escritura; gate por la clave de **configurar ese flujo**
  (`logistics.state_config.write` / `flows.parts.write` / `flows.china.write`, que todavía no existe: sin ella nadie pasa); regla no soportada
  `22023`; **apagar una regla de marca con fases marcadas `23514` nombrándolas** (por eso la vitrina, el portal y la cadena no cambian: un
  flujo con la regla apagada no tiene fases marcadas); `PT409` con un `updated_at` viejo; idempotente; audita `flow_settings_updated` con las cuatro
  reglas planas antes y después (el diff de `/actividad` nombra la que cambió). Serializa contra quien marca fases con un
  `LOCK TABLE vehicle_states IN SHARE ROW EXCLUSIVE MODE` (la tabla tiene ~25 filas; el trigger lee la regla con el escritor ya adentro).
- Un trigger `BEFORE INSERT OR UPDATE` en `vehicle_states` rechaza **marcar** (falso → verdadero) una fase con la regla apagada, porque la política
  de la tabla es `FOR ALL` por clave y deja escribir directo por la API. No frena una edición cualquiera de una fase ya marcada.
- `_flow_supports` y `_flow_rule_default` (IMMUTABLE) y sus espejos `FLOW_SUPPORT` / `FLOW_RULE_DEFAULTS`: hoy sólo USA soporta las cuatro; la
  demora de China (D1) y de Repuestos (D2) suman su fila con su lector. Una regla que nadie lee no se puede encender, y el panel la muestra apagada,
  sin interruptor y con su motivo.
- **El cron cambia líneas** y no sólo gana inserciones (§10.3 pedía inserciones): sus dos `coalesce(vs.stale_after_days, v_default_days)` pasan a
  `flow_stale_threshold` y desaparecen las líneas que sólo los alimentaban. Es la única forma de que el umbral salga de un solo lugar. Lo
  compensan `stale-threshold.sql-parity.test.ts` (lista exactamente qué líneas se quitan y cuáles se agregan, y que el filtro, la ventana de 72 h,
  los destinatarios y el texto siguen idénticos) y la sonda, que corre el cron contra el cálculo viejo —reescrito— sobre la semilla envejecida y
  exige los mismos vehículos con tres configuraciones (valor por defecto de la semilla, uno de 1 día, y umbrales propios de 0 y 1000).
- **Descartado: sólo el cron (opción A)** — deja la contradicción de arriba. **Descartado: sacar `stale_alert` de USA en F1 (opción C)** — el
  criterio de terminado exige poder apagarla.

### TypeScript

- `FlowKind = 'usa' | 'china' | 'parts'` (era `'vehicles' | 'parts'`); `?flujo=usa|china|repuestos` y **`?flujo=vehiculos` sigue funcionando como
  `usa`**. Las pestañas dicen **USA · Repuestos** (el rótulo era «Vehículos»); **China no tiene pestaña todavía** (`FLOW_TABS`; no tiene fases hasta
  C1) y `FLOW_WRITE_KEY` es parcial hasta que exista `flows.china.write`. Encabezado: «El camino del vehículo USA».
- `FLOW_CAPABILITIES` se parte en `FLOW_STRUCTURE` (el cableado: cómo se mueve, qué datos evalúa, dónde vive el catálogo de documentos, el
  sustantivo) y las reglas (`lib/flow-rules.ts`, desde `flow_settings`). `arrivalMarker` se queda en `FLOW_STRUCTURE` hasta que llegue el bloque
  «Conexiones» (E): el inspector todavía lo usa.
- `FlujosScreen` recibe `settings` (las reglas vigentes y el `updated_at`) y `actions.onSetFlowRule`; **sin `settings` no hay panel** y la pantalla
  es la de siempre (los tests de pantalla existentes no cambiaron salvo el renombre). Las acciones de la página usan `setFlowRule.bind(null, flujo)`:
  una flecha no cruza a un Client Component (lo cazó el e2e).
- `FlowSettingsPanel` es presentacional: una regla de marca **encendida con fases marcadas** no se apaga desde acá —dice cuáles desmarcar— (la base
  lo rechaza igual); la demora pide confirmar y cuenta qué cambia mañana, encendida o apagada. La vitrina de USA sigue avisando si
  `web_settings.show_usa` está apagado (el aviso del inspector no cambió).

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), `pnpm gen:types`, `pnpm gen:sql-snapshot` (sonda nueva
  `flowRulesProbe`; regenerarlo sobre una base con residuo de e2e da el mismo archivo), `typecheck`, `lint` y `build` en 0 errores y 0 warnings.
- `pnpm test`: 3523 tests (nuevos: `flow-rules.sql-parity`, `stale-threshold.sql-parity` —la tabla de casos SQL↔TypeScript, el cron contra el
  cálculo viejo, el diff línea por línea y la lista cerrada de quién puede calcular el umbral—, `flow-rules`, `stale-policy`, `flow-settings-actions`,
  `flujos-screen-reglas`).
- `pnpm verify:leaks`: **220 OK · 0 FAIL** (F21 nueva, 6 chequeos; **probada contra una mutación**: un `GRANT UPDATE` sobre `flow_settings` a
  `authenticated` da FAIL; revertida, 0). `rbac-smoke` sobre `db reset` limpio: `FAIL=0 · ROLE_GATE MISMATCH=0`, **`state_transition` y
  `state_catalog` idénticas** (0 líneas movidas), baseline regenerada (22 líneas nuevas —el barrido de `flow_settings`—, 3 contadores) y fila en
  el historial de `docs/rbac/README.md`.
- e2e: `e2e/demora-lectores.spec.ts` (4 tests) —**el cron, el dashboard y Medición dan el mismo número, 6 y 6 y 6, con la alerta encendida, 0 y 0 y 0
  apagada desde la pantalla y 6 de nuevo al encenderla**; con `flow_settings` vacía la pantalla es la de siempre y `?flujo=vehiculos` anda como
  `usa`; la vitrina con fases marcadas no se ofrece—. `repuestos-flujo.spec.ts` cambió dos cosas por F1: el rótulo de la pestaña (USA) y que los
  encabezados del inspector —no el texto— no nombran las cuatro reglas (el panel sí, como «no disponible»). Corridos también
  `flujos-requisitos`, `flujos-roles-ui`, `roles-adicionales` y `repuestos-llegada`: verdes. La suite completa no se corrió.

### Lo que no se hizo (a propósito)

La pestaña China, las claves por flujo (R), el transporte por flujo (T), las esperas (E) y el bloque «Conexiones» son de pasos posteriores. No se
tocó ninguna de las 41 migraciones de la tanda de repuestos sin desplegar: todo va en migraciones nuevas.

## 2026-10-03 — R1 de flujos-por-origen: el bloque «Flujos» en `/configuracion/roles` describe, no decide

R1 de `docs/flujos-por-origen.md` §12 (diseño en §6.1, §6.4 y §6.6). Sin migración. El README de
`configuracion` («El bloque «Flujos» (R1)») describe lo que existe.

- **Sólo lo que existe.** No hay fila China (sus claves llegan con C1), «Siempre» de USA sale únicamente de
  ser dueño o admin (la clave `logistics.state.transition.any` es R2) y el conteo de la matriz es sobre las
  claves de hoy (`permissions.length`), no sobre las 30 del final. Ni se muestra ni se simula lo que todavía
  no tiene punto de enforcement.
- **Reúsa `passesRoleGate`, no lo copia.** El gate de rol de USA ya tiene un espejo probado contra la baseline;
  el bloque lo llama entrada por entrada (con las concesiones indexadas por **id de rol**: la función sólo
  compara cadenas) y sólo se le ensanchó el tipo de `dest` a `Pick<VehicleState, 'id' | 'allowed_roles'>`. Un
  rol aditivo se evalúa **sin rol de sistema** (`baseRole = ''`): el bloque dice sólo lo que ese rol aporta.
- **«Fase alcanzable» = alguna entrada que pasa el gate.** El denominador son las fases activas; una fase a la
  que ninguna transición llega se dice («Ninguna transición llega a esta fase») también para el dueño:
  «Siempre» es de la regla de rol, no del grafo. Repuestos mira sólo la regla de rol (clave + lista de la fase,
  sin exención); su grafo no es de este bloque.
- **El bloque refleja lo guardado**, no los interruptores sin guardar (lo avisa cuando hay cambios pendientes).
- **El guardián, espejado con una constante fijada al catálogo.** `PROTECTED_PERMISSION_KEYS` repite el
  arreglo `v_protected_keys`; `role-guards.sql-parity.test.ts` lo compara con el cuerpo de las dos funciones
  del guardián en el snapshot. **Al sumar una clave protegida (C1: `flows.china.write`) se cambia en los dos
  lugares de la base y en esa constante, o ese test falla.**
- **Deuda 3c (y la parte de `roles.ts` de la 3b).** Roles, permisos, `role_permissions`, `user_roles`, las
  tablas puente, las fases y `rbac_permission_admin_count` se leen con `readWithRetry` en `queries/roles.ts`,
  `queries/flujos-roles.ts` y `queries/role-flows.ts`: un fallo lanza (error boundary) en vez de pintarse como
  «sin roles» o «nadie puede administrar permisos». Quedan los `?? []` de `flujos-repuestos.ts`
  (`getPartFlowRoleGrants`) y `equipo.ts`.
- **El test del lector de la baseline se compartió** (`test/rbac-baseline.ts`), en vez de copiar el parser de
  CSV a un segundo test.

## 2026-10-03 — T1 de flujos-por-origen: la oferta de transporte de cada flujo

T1 de `docs/flujos-por-origen.md` (§5, §12). Migraciones `20261003150000` (el valor de `log_action`) y `20261003160000`.
Cada flujo tiene una **oferta**: qué puertos de origen, qué puertos de destino y qué navieras ofrecen sus selectores, propia o
compartida con otro flujo. Se configura en `/configuracion/flujos` → «Ajustes del flujo» → **Transporte** (USA y Repuestos; **China no
se muestra ni se simula**: llega con C). La tarjeta «Transporte» de las dos fichas de vehículo USA (`/vehiculos/usa/[id]` y
`/logistica/vehiculo/[id]`) y el drawer del repuesto leen la oferta. Con las tablas vacías todo es lo de hoy **menos los puertos no
disponibles**, que hoy sí se ofrecían.

### Lo que el documento no decía: una tercera RPC

§5.2 define `flow_transport_options` (lo que se ofrece **hoy**, filtrado por la oferta) y §5.3 pide un modal que elija «las navieras de la
categoría marcada». Son dos cosas distintas: las candidatas no salen de la RPC de lectura (con una oferta de una sola naviera, devolvería esa
sola), y `contact_companies` es de admin y dueño por RLS mientras que quien configura Repuestos puede ser un rol aditivo con
`flows.parts.write` que no lo es (el comentario de `flujos/page.tsx` lo prevé). Se agregó
**`flow_transport_carrier_candidates(p_flow)`**: sólo lee, devuelve `{ options, hasMarkedCategory }`, `DEFINER`, y su gate es la clave de
**configurar** el flujo **o** ser dueño o admin (la misma gente que ve la pestaña). No era una contradicción con el código sino una laguna del
diseño; el documento (§5.2) la dice ahora. `verify:leaks` F22 fija que quien sólo **edita** el transporte no la lee.

### Decisiones

- **`PT409` sobre `flow_settings.updated_at`**, la misma columna que las reglas de F1: cambiar una regla mientras alguien edita la oferta
  hace chocar a uno de los dos. Es conservador (recargar alcanza) y evita una columna más. La primera fila de un flujo nace con los valores
  vigentes de sus reglas (`_flow_rule_default`), como en `set_flow_rule`, así que no cambia ninguna.
- **Al compartir, las listas propias quedan guardadas y no se leen.** La RPC reemplaza la oferta entera: lo que la pantalla manda es lo que
  queda, y manda las listas propias tal cual. Dejar de compartir las recupera. Es un solo nivel: la RPC lo rechaza con un mensaje que nombra el
  flujo y un trigger `BEFORE INSERT OR UPDATE OF transport_offer_from` lo hace cumplir escribiendo directo (las dos mitades: compartir con un flujo
  que ya comparte, y compartir mientras otro comparte con éste). Serializa con `LOCK TABLE flow_settings` (tres filas).
- **Una lista de navieras se evalúa además de la categoría**: con una categoría «Naviera» marcada, una empresa de la lista que salió de ella
  ya no se ofrece (el modal sólo manda las candidatas, así que una que dejó la categoría se descarta al guardar). Una empresa privada no se ofrece
  nunca ni se puede guardar en la oferta (`22023`).
- **Borrar lo único de una lista la deja vacía, y vacía no restringe.** Borrar el único puerto de una lista (o la única naviera) es `CASCADE` y ese
  selector vuelve a ofrecer todo. No se cambió (el documento fija «vacía no restringe» y que no haya backfill); se **avisa**: `deletePort` y la
  ficha de una empresa dicen en cuántos flujos se ofrece (los que la tienen en su lista más los que comparten con alguno), y piden confirmar
  aunque no la use nada más (`getOfferingFlows`).
- **La auditoría va por nombre**, no por uuid: `flow_transport_offer_updated` con `flow`, `share_from` y las tres listas como arreglos de
  nombres, antes y después. Se lee años después y un nombre dice más.
- **Quien sólo lee no tiene selectores que alimentar.** `flow_transport_options` pide la clave de **editar** el transporte
  (`logistics.transport.write`, `parts.project.write`). La tarjeta de USA sólo la pide con `canWriteTransport`, y el drawer de Repuestos sólo con
  `parts.project.write`; lo guardado se nombra igual: los puertos con `ports` (lectura abierta, **todos**, sólo para nombrar) y la naviera con
  `vehicle_transport_contact_name` / `parts_contact_names`. **Un error de la RPC lanza**: un selector vacío porque la lectura falló se leería
  como «el flujo no ofrece ninguno».
- **Lo ya guardado se respeta**: `withSavedOption` (puro, `configuracion/lib/flow-transport.ts`) re-agrega al selector el puerto o la naviera
  guardados que salieron de la oferta, y el e2e mide que guardar sin tocar nada conserva los tres valores. En Repuestos
  `ItemOptionsSource` pasa de `'ports'` a `'originPorts'` y `'destinationPorts'` (`portSelectOptions`, `repuestos/lib/port-options.ts`).
- **`vehicle_transport_contact_options` queda sin llamadores y no se borra** (quitar una función de producción es un paso aparte);
  `parts_contact_options` sigue sirviendo a los demás propósitos.
- **La tarjeta de la ficha USA abre desplegada si tiene datos** (`hasTransportData`: una fila de `vehicle_transport` con todo vacío no cuenta,
  es lo mismo que no tener fila). La de `/logistica/vehiculo/[id]` es una `card` sin acordeón, no cambia.
- **China** está en el dominio de las tablas (`CHECK ('usa','china','parts')`) y de las RPC, que gatean por claves que todavía no existen
  (`china.unit.write`, `flows.china.write`: sin la clave nadie pasa, el mismo patrón que `set_flow_rule` en F1), pero no está en
  `SHARE_CANDIDATES` ni en ninguna pantalla.
- **`groupPortsByCountry` se hizo genérico** sobre filas chicas (`PortCountryRow`): el modal agrupa `id, name, country, is_available`, sin traer
  el polígono del área de cada puerto. Los tests de la pantalla de puertos no cambiaron.
- **Un hallazgo del propio test de fugas**: F22 falló al principio porque un bloque anterior de `leak-guardrails-smoke.sql` le deja a Diego un
  rol aditivo con `parts.project.write` dentro de la misma transacción. No era una fuga (aislado da `42501`): F22 parte borrando los roles
  aditivos de Diego, con el motivo en un comentario.

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), `pnpm gen:types`, `pnpm gen:sql-snapshot` (sonda nueva
  `flowTransportProbe`: lo que ofrecen los selectores sin oferta y con ella, la compartida, el límite de un solo nivel, la puerta, `PT409`,
  idempotencia, el cascade y el ACL), `typecheck`, `lint` y `build` en 0 errores y 0 warnings.
- `pnpm test`: **3681 tests** (nuevos: `flow-transport.sql-parity`, `flow-transport`, `flow-transport-actions`, `flujos-screen-transporte`,
  `vehicle-transport-form-modal`, `port-options`, `transport-data`, y los de `port-actions`, `empresas` e `item-fields` ampliados).
- `pnpm verify:leaks`: **230 OK · 0 FAIL** (F22 nueva, 10 chequeos). `rbac-smoke --check` sobre `db reset` limpio: `FAIL=0 · ROLE_GATE
MISMATCH=0`, **`state_transition` y `state_catalog` idénticas** (0 líneas movidas); baseline regenerada (44 líneas nuevas —el barrido de las
  dos tablas, 2 × 22—, 3 contadores, 16 líneas nuevas en `baseline-policies.sql`) y fila en el historial de `docs/rbac/README.md`.
- e2e: `e2e/transporte-oferta.spec.ts` (6 tests): sin oferta dice «Sin restricción» y los selectores de la ficha USA ofrecen todo menos el
  puerto no disponible; con oferta, sólo ella, y el puerto y la naviera guardados fuera de ella se ven, quedan seleccionados y guardar sin tocar
  nada los conserva; la tarjeta abre desplegada sólo con datos; **«Repuestos usa la oferta de USA» se cumple en el drawer del repuesto y sigue a USA
  cuando cambia**, sin tocar la de Repuestos. **La suite e2e completa, una vez: 145 de 145** (12,9 min; desde F1 sólo se habían corrido partes, y T1 toca la tarjeta de las dos fichas y el drawer del repuesto); no se repitió una segunda vez seguida.

### Lo que no se hizo (a propósito)

R2, T2 (viajar juntos), las esperas, China y la regla de compartir con China. Ninguna pantalla nueva lee, nombra ni enlaza lo que la política
del 2026-09-23 deja fuera (`grep` en lo nuevo no encuentra `shipment` ni `embarque`).

## 2026-10-04 — T2 de flujos-por-origen: un repuesto viaja con su vehículo

T2 de `docs/flujos-por-origen.md` (§5.4, §12). Migración `20261003170000`. Un repuesto de un proyecto con vehículo USA puede **viajar
con él**: usa el transporte del vehículo —naviera, puerto de origen, puerto de destino, contenedor, salida y llegada estimada— y **lo lee, no
lo copia**; se separa cuando deja de viajar con él. Los repuestos que no viajan juntos no cambian.

### Lo que el documento pedía y no se podía cumplir a la letra

§10.2 pide que las funciones de la tanda de repuestos que este diseño cambia se redefinan «desde su cuerpo vigente» con un test donde **«las
líneas vigentes sobreviven enteras y en orden, y lo agregado es una lista literal»**. Es posible para una de las tres. Leer el transporte
efectivo es cambiar de **dónde** se lee, no agregar una rama: `part_container_groups` pasa de `from public.part_items i` a `from
public.part_item_transport i` (una línea, mismo alias) y `_part_item_field_is_set` cambia siete (el `FROM` y las seis claves `item.*` de
transporte). Se evaluó insertar `WHEN` antes de los vigentes para no tocar ninguna línea, y se descartó: el `CASE` del evaluador es de
forma simple (`CASE p_field_key WHEN 'x' THEN …`, no admite una condición por rama) y dejaría las seis líneas viejas como código muerto e
inalcanzable. Se hizo lo mismo que F1 con el cron: `part-item-transport-bodies.test.ts` lista **exactamente** qué sale y qué entra en cada una
(probado con una mutación: tocar el `limit` de `part_container_groups` lo pone en rojo). `parts_contact_names` sí es sólo inserciones. No se
edita ninguna migración de la tanda sin desplegar.

### Decisiones

- **La vista escribe el filtro de la papelera.** §5.4 dice que «mientras el vehículo está en la papelera su transporte no se ve (la política
  restrictiva de `vehicle_transport` manda)». Eso vale para quien lee por la API, no para el evaluador: lo llama `change_part_item_state`
  (`DEFINER`), corre como postgres, y una vista `security_invoker` evaluada como postgres **no pasa por la RLS**. Sin el filtro en el cuerpo,
  un requisito `item.container_number` se habría cumplido con el contenedor de un vehículo en la papelera. Lo miden la sonda
  (`trashedVehicle`: el evaluador da falso en las seis claves) y `verify:leaks` F23, **probado contra una mutación**: quitar el
  `NOT EXISTS` de la vista da `FAIL|F23|la papelera filtró el transporte` (con la RLS de quien lee, la vista ya daba `missing`: lo que se
  filtraba era el camino del evaluador).
- **Cada vehículo tiene un solo proyecto de repuestos** (`enforce_part_project_vehicle_unique`, `23505`). El documento no lo tuvo en
  cuenta y resuelve un caso que no existe («mover a otro proyecto del mismo vehículo») y omite el que sí: **cambiar de proyecto un repuesto
  que viaja** es siempre pasar a otro vehículo o a ninguno (la venta suelta del stock de B8, `move_part_item_to_project`). El trigger lo
  **separa** llevándose el transporte que tenía; sin eso quedaría un `vehicle` sin vehículo, que el propio trigger prohíbe.
- **El trabajo de las transiciones lo hace un trigger, no la pantalla** (`enforce_part_item_transport_follows`, `DEFINER`, `BEFORE INSERT
OR UPDATE OF transport_follows, project_id`): pasar a `vehicle` exige proyecto con vehículo (`23514`, «Este proyecto no tiene vehículo
  con el que viajar.») y **vacía** las seis columnas en la misma escritura; separarlo **copia** el transporte vigente del vehículo, salvo que
  quien escribe mande transporte propio (entonces no se lo pisa). Así una escritura directa por la API no puede dejar el estado
  inconsistente. Un CHECK impone «con `vehicle`, las seis propias vacías»: hay una sola fuente. `DEFINER` para no depender de que quien
  escribe lea el proyecto o el vehículo; no nombra `vehicles` (lee por la vista), así que no entra a `trash-readers.ts`.
- **El interruptor, sin cambio optimista.** Al encender, las seis columnas pasan a ser las del vehículo y eso sólo lo sabe quien las lee. La
  celda editada de un repuesto que viaja se rechaza con un mensaje propio (`23514` del CHECK → «Este repuesto viaja con su vehículo… separalo»),
  pero la pantalla ni la ofrece: las seis son de sólo lectura en el drawer y en la hoja.
- **Una relación computada `part_items → part_item_transport`.** PostgREST sólo sigue la vista desde `part_projects` (por `project_id`), no
  desde `part_items`, y la hoja de pedidos tiene que filtrar, del MISMO repuesto, sus datos y su transporte efectivo (si no, un proyecto
  entra a la página por un repuesto y el bloque muestra otro, o ninguno). La función `part_item_transport(part_items)` (`INVOKER`,
  `STABLE ROWS 1`) lo da; se probó con datos reales que embebe, filtra anidado y se combina con los filtros del repuesto.
- **La hoja de pedidos y sus filtros leen el efectivo de las TRES columnas de transporte** (contenedor, salida, llegada estimada), no sólo el
  contenedor que nombra §9: una fila que dice «viaja con el vehículo» con la salida vacía sería peor que no cambiar nada. `buildItemConditions`
  devuelve esas tres con el prefijo `part_item_transport.`; los tests de `pedidos-filters` cambiaron sólo por eso.
- **`parts_contact_names` nombra la naviera heredada** (rama sobre `part_item_transport` con `source = 'usa'`): un repuesto que viaja tiene su
  `carrier_company_id` nulo, y sin esa rama la pantalla mostraría un id sin nombre. No es un volcado del directorio: sólo la naviera de un
  vehículo que algún repuesto hereda (F23 lo fija).
- **`missing` y quién lee.** `source` es `own | usa | missing` (`china` llega con C6). `missing` junta el vínculo purgado, la papelera, el
  vehículo sin transporte y quien no puede leerlo; el drawer lo dice en vez de mostrar seis campos vacíos sin explicación. Leer el transporte
  del vehículo exige la política aditiva de B5: sin `parts.project.read` no se lee ni un repuesto.
- **Sin migración de datos, sin clave nueva, sin tabla nueva**: la columna es constante (`DEFAULT 'own'`), el GRANT `UPDATE (transport_follows)`
  se suma a los de `part_items` por columna, y `rbac-smoke --check` da **el baseline idéntico** (la vista no tiene RLS propia y no hay
  tablas ni políticas nuevas; `state_transition` y `state_catalog` no se mueven).

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), `pnpm gen:types`, `pnpm gen:sql-snapshot` (sonda nueva
  `partItemTransportProbe`; **regenerado dos veces da el mismo archivo**: sus nombres de fase son fijos), `typecheck`, `lint` y `build` en 0
  errores y 0 warnings.
- `pnpm test`: **3750 tests** (nuevos: `part-item-transport.sql-parity` —la sonda: lo que no viaja no cambia, `part_container_groups` da lo mismo
  que antes para repuestos propios, pasar a `vehicle`, el evaluador y la RPC de mover con el contenedor heredado, la hoja de contenedores, la
  llegada que sigue al vehículo, separar con copia, lo que no se puede, papelera/purga/sin transporte, cambiar de proyecto, quién lee, ACL—,
  `part-item-transport-bodies`, `item-transport`, `travels-with-vehicle`, `item-transport-actions`, y `pedidos-filters` ampliado).
- `pnpm verify:leaks`: **238 OK · 0 FAIL** (F23 nueva, 8 chequeos; la mutación de la vista da FAIL, revertida da 0).
- e2e: `e2e/repuestos-viaja-con-vehiculo.spec.ts` (5 tests): el interruptor trae el transporte del vehículo, de sólo lectura, y deja la base con
  las seis propias vacías; un proyecto externo no puede marcarlo; **el repuesto aparece en el contenedor del vehículo junto al propio que lo
  escribió con otra grafía y cambia de llegada cuando cambia la del vehículo**; **un requisito de contenedor se cumple con el heredado** (y se
  rechaza sin él); **separarlo copia el transporte vigente y ya no sigue al vehículo**. **La suite e2e completa, una vez: 150 de 150** (13,1 min; incluye los de B8 —contenedores, stock, proyecto, movimiento, pedidos— **sin tocarlos**: de `e2e/` sólo cambió `fixtures/db.ts`, con líneas agregadas y 0 quitadas); no se repitió una segunda vez seguida.

### Lo que no se hizo (a propósito)

China (`source = 'china'`, `china_unit_transport`: llega con C6), las esperas (E) y R2. Ninguna pantalla nueva lee, nombra ni enlaza lo que la política
del 2026-09-23 deja fuera.

## 2026-10-03 — R2 de flujos-por-origen: `logistics.state.transition.any`, una rama aditiva en `change_vehicle_state`

R2 de `docs/flujos-por-origen.md` §12 (diseño en §6.2, §10.3 y §6.6). Migración `20261003180000`. Decisión #5 de §14,
respondida por el dueño el 2026-10-03 (sólo dueño y admin; a qué rol aditivo dársela lo decide él después, desde la pantalla).

- **La clave nace con su punto de enforcement.** `logistics.state.transition.any` («Mover vehículos USA en cualquier
  fase», módulo `logistics`, `enforced_at = fn:change_vehicle_state`), sembrada por `roles.key` **sólo en `owner` y
  `admin`**, con el guardián de `role_permissions` apagado alrededor del `INSERT`. No es de las claves protegidas por el
  guardián (quitársela a dueño y admin no deja a nadie sin poder administrar permisos, y ellos siguen exentos por rol).
- **`change_vehicle_state` recibe dos líneas de código y siete de comentario, y ninguna cambia.** La función ya corre en
  producción y mueve todos los vehículos, así que el cuerpo vigente (el de A7, `20261002110000`) se tomó **por script** y
  se le insertó `if not public.has_permission('logistics.state.transition.any') then` justo antes del chequeo de listas y
  su `end if;` justo después: un `if` anidado dentro del de dueño y admin, **sin re-indentar** lo de adentro, para que el
  diff del archivo sea sólo `+`. `vehicle-transition-any.sql-parity.test.ts` lo fija línea por línea: cada línea vigente
  sobrevive entera y en orden (subsecuencia común más larga), lo agregado es exactamente la lista literal de ese archivo,
  la rama queda dentro del `if` de dueño y admin y envuelve el chequeo de listas (los requisitos de más abajo quedan
  fuera), la función no agrega ningún `errcode`, y el catálogo trae el cuerpo del archivo. No hizo falta cambiar ninguna
  línea existente.
- **Qué salta la clave y qué no.** Salta **la lista de la fase y la de la transición** (y las concesiones de A7: ya no
  hacen falta). **No** salta el grafo (sin transición configurada: «Transición no permitida…»), ni el destino inactivo,
  ni los requisitos bloqueantes (un documento o un dato que falta frena con el mismo mensaje), ni la cuenta bloqueada
  (`assert_not_blocked()` va antes). La sonda `vehicle-transition-any-probe.ts` mide cada uno con la RPC real; que A7
  sigue igual (una concesión por fase mueve sin la clave) y que dueño y admin siguen exentos aunque se les quite la clave.
- **Roles reales, no perspectiva.** `has_permission()` resuelve `my_permissions()`, que son los roles reales de
  `auth.uid()`: la perspectiva sigue siendo simulación de UI. El espejo lo respeta: `RoleSubject.canTransitionAny`
  (opcional, ausente = no) sale, para el sujeto real, de `getRealPermissions()` (nueva, en `auth/lib/permissions.ts`: sin
  simular reusa `getEffectivePermissions()` y no agrega una llamada; simulando pide `my_effective_permissions()` sin
  perspectiva), y para la perspectiva de la intersección. `resolveStateTargets` exige que pasen los dos, así que la
  perspectiva sólo esconde.
- **El bloque de roles.** Un rol aditivo con la clave dice **«Siempre (por la clave)»** con la clave nombrada, y cada
  fase alcanzable dice «Por la clave «…»»; una fase a la que ninguna transición llega sigue sin alcanzarse. Un rol de
  sistema dueño o admin que además la tiene sigue diciendo «Siempre / Por ser dueño»: es lo que vale si un día se le
  quita la clave. `canAdvance` de la cadena y de la bandeja **no** cambia (la sección `(logistica)` sigue cerrada por
  rol; es la decisión abierta #7, que el dueño dejó cerrada).
- **`state_transition` idéntica, con tres pruebas independientes.** `rbac-smoke --check` antes de regenerar: sólo 43
  líneas distintas, todas conteos de `permissions` (23 → 24) y `role_permissions` (43 → 45) en `rls_sweep` y `residue`;
  ninguna de `state_transition`, `state_catalog` ni `baseline-policies.sql`. La foto congelada anterior a A7
  (`state-transition-matrix.pre-a7.json`) sigue intacta y su test pasa. Y los dos espejos (`state-targets.baseline`,
  `role-flows.baseline`) siguen verdes contra la baseline regenerada.
- **`verify:leaks` F24 (siete chequeos), probada contra una mutación.** ACL de la función; quién trae la clave (sólo
  `owner,admin`); un asesor sin la clave no entra a una fase restringida y no escribe nada; con la clave, el requisito
  bloqueante y la falta de camino frenan igual; cuenta bloqueada con la clave no mueve; control positivo (con la clave
  entra); y un asesor no puede darse la clave modificando un rol (`42501`). Con la clave concedida también al asesor del
  seed da **cinco FAIL**; revertida, 0.

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), `pnpm gen:types` (sin cambios: la firma no
  cambió), `pnpm gen:sql-snapshot` (sonda nueva `vehicleTransitionAnyProbe`, sin marcas de tiempo ni uuids: sus nombres de
  fase y de tipo de documento son fijos), `typecheck`, `lint` y `build` en 0 errores y 0 warnings.
- `pnpm test`: **3776 tests** (nuevos: `vehicle-transition-any.sql-parity` —el texto línea por línea y la conducta—,
  `state-targets` ampliado —la clave, el grafo, el estado inicial y la perspectiva— y `role-flows` ampliado).
- `pnpm verify:leaks`: **245 OK · 0 FAIL** (F24 nueva).
- `rbac-smoke`: baseline regenerada sobre el `db reset` limpio, antes de cualquier e2e, con su fila y su sección en
  `docs/rbac/README.md`; `--check` inmediatamente después, idéntico.
- e2e: `e2e/roles-transicion-cualquier-fase.spec.ts` (3 tests): un asesor con un rol aditivo **sin** la clave no ve el
  destino ni «Cambiar estado»; con la clave (dada por `rbac_set_role_permissions`, como el dueño) lo mueve desde
  `/vehiculos/usa/[id]` a una fase y por una transición «sólo dueño y admin»; con un requisito bloqueante de Naviera la
  base lo rechaza diciendo qué falta y el vehículo no se mueve; y el bloque de `/configuracion/roles` pasa de «Ninguna» a
  «Siempre (por la clave)». **La suite e2e completa, una vez: 153 de 153** (13,5 min; los 150 de antes —incluido `e2e/roles-adicionales.spec.ts` (A7) y `e2e/roles-flujos-bloque.spec.ts` (R1)— más los 3 nuevos).

### Lo que se vio y no se tocó

- **El destino con un requisito de dato bloqueante se ofrece habilitado**: la UI sólo atenúa por documentos
  (`blockedReasons`), y para un dato la base rechaza al confirmar. Es lo de siempre, no es de R2; el e2e lo mide como
  está.
- **Una corrida de `verify:leaks` dio un FAIL en F23** («control positivo roto: source=missing», el bloque de T2, que corre
  antes que F24) y no se repitió en ninguna de las corridas siguientes (245 OK · 0 FAIL varias veces; 238 antes de F24). No se
  reprodujo ni se investigó: R2 no toca nada que F23 lea (`vehicle_transport`, `part_item_transport`). Queda anotado por si
  reaparece.

### Lo que no se hizo (a propósito)

Dar la clave a un rol aditivo (lo decide el dueño desde la pantalla), E1 y todo lo que sigue, y ajustar C2 por las ventas
China de varias unidades (paso aparte).

## 2026-10-04 — E1 de flujos-por-origen: las esperas existen y los lectores las toleran

`docs/flujos-por-origen.md` §3.2, §9, §12 (E1). Una **espera** es un requisito más para entrar a una fase
(`kind = 'wait'`) que nombra una fase del **otro** flujo. E1 sólo la hace **existir**; nadie la evalúa (E2) ni la muestra
(E3). Una espera insertada a mano no cambia ningún número ni frena a nadie. Migración `20261003190000_flow_waits.sql`.

- **La forma.** `vehicle_state_requirements.wait_part_state_id` y `part_state_requirements.wait_vehicle_state_id`
  (nacen `NULL`, sin `DEFAULT`; FK **`RESTRICT`**: la espera es configuración del otro flujo, y quien borra la fase
  esperada puede no tener la clave para tocarla). `kind` amplía su `CHECK` a `document | field | wait` —la única
  relajación del diseño— y un `CHECK` nuevo ata `wait` a su columna (`(kind = 'wait') = (col IS NOT NULL)`; una columna
  por tabla hasta que C6 agregue `wait_china_state_id`). Una fase no espera dos veces a la misma: **índice único
  parcial**, no `UNIQUE`. Las dos equivalencias de A5a (`document` ⇔ `document_type_id`, `field` ⇔ `field_key`) aceptan una
  fila `wait` sin tocarlas.
- **Sólo inserciones, en las ocho funciones.** `set_state_requirement_blocking`, `remove_state_requirement` y
  `delete_vehicle_state` ya corren en producción; las otras cinco son de la tanda sin desplegar. Todas se redefinen
  desde su cuerpo vigente en `main` con **líneas agregadas y ninguna cambiada ni movida** (§10.3):
  `flow-waits-bodies.test.ts` lo fija con la lista literal de lo agregado por función y comprueba que nada entre el
  archivo de partida y E1 las redefine. Cada una repite su `REVOKE … FROM PUBLIC` y `FROM "anon"` estático con firma
  completa. Los dos triggers de forma suman una regla: una espera no trae cantidad ni formato (`23514`); la fase
  apuntada la valida la FK. La auditoría gana la tercera rama del `coalesce` de A5a: una espera se llama «Espera a «fase»
  de Repuestos» (o «de USA»), nunca «?»; en `remove_*_requirement` ese nombre cae en `document_type_name`, como ya caía
  la etiqueta de un dato.
- **Borrar una fase que otro flujo espera.** `delete_vehicle_state` y `delete_part_state` cuentan las esperas que la
  nombran **después** de los chequeos de siempre (vehículos/repuestos en la fase, historial, fase inicial) y antes de
  contar lo que se va en cascada: con un vehículo en la fase el mensaje sigue siendo el de hoy, haya o no una espera.
  `23514`, con la fase que espera por nombre («la fase «X» del flujo Repuestos espera a ésta. Quitá esa espera o jubilá
  esta fase») o la cuenta y los nombres si son varias. No cascadea. Un `DELETE` directo por la API lo frena la FK (`23503`).
  Una fase que **espera** (no la esperada) se borra y su espera se va con ella (la FK de `state_id` es `CASCADE`).
- **Las dos RPC de alta** (`add_vehicle_state_wait`, `add_part_state_wait`) son RPC aparte y no una firma nueva de
  `add_state_requirement` (está en producción: otra firma es `DROP` + `CREATE` con dos sobrecargas posibles). Comparten el
  nombre del argumento de la fase esperada, **`p_wait_state_id`**, para que `add_china_unit_state_wait` (C1) tenga la
  misma firma y la pantalla las reciba por props; nacen con `p_is_blocking = false`, como `add_state_requirement` (una
  regla nueva no frena a nadie hasta que alguien la marca). Gate: la clave del flujo **que espera**
  (`logistics.state_config.write` / `flows.parts.write`): quien sólo configura USA agrega una espera de USA y no una de
  Repuestos, y al revés (F25).
- **Los lectores, uno por uno.** En SQL ninguno hizo falta tocarlo: `logistics_chain_summary`,
  `logistics_document_coverage`, `logistics_inbox_facts`, `logistics_document_task_facts`, `change_vehicle_state`,
  `change_part_item_state(s)`, el evaluador de documentos de ítem y `delete_document_type`/`rename_document_type`
  filtran `kind` o hacen `join` al catálogo de tipos (una fila `wait` tiene `document_type_id` y `field_key` nulos).
  En TypeScript los de `logistica`, `dashboard`, `vehiculos` y `repuestos` ya hacían `.eq('kind', …)`. **Los únicos dos
  que no** eran `configuracion/queries/flujos.ts` y `flujos-repuestos.ts` (`select('*')`), y la lista de lectores
  que filtran de §0.1 no los contaba: sin remedio una espera aparecía como un requisito «—» en el inspector y en el
  conteo de fases. Los dos pasan por `buildFlowModel`, así que la espera se **ignora ahí, en un solo lugar**
  (`kind !== 'wait'` al armar los requisitos de cada fase), y no en cada query: cuando E3 le dé pantalla es un solo
  filtro que sacar. `partRequirementAsFlowRequirement` rellena `wait_part_state_id: null` (la columna del otro lado).
- **`set_state_requirement_shape` y su gemela siguen rechazando lo que no es un documento con `22023`**, y para una espera
  el texto dice «pide un dato, no un documento», que no es exacto. No se tocó: nadie la llama con una espera (la
  pantalla de E3 no ofrece editar la forma de una espera) y cambiar una RPC más habría sido una redefinición que E1 no
  necesita. Está medido (`shapeRpc` de la sonda) para que, si alguien la toca, lo vea.
- **Lo que el documento dice distinto del código** (nada cambió una decisión; las tres se dicen en `flujos-por-origen.md`
  §12): (1) §9 daba como cuerpo vigente de `delete_part_state` el de B2b; el vigente es el de B3a
  (`20261002190000`, que le sumó los chequeos de repuestos en la fase y en el historial). E1 parte del real, que es lo
  que §10.2 pide, y la celda quedó corregida. (2) §0.1 no contaba los dos lectores de `configuracion` de arriba.
  (3) §3.2 dice que las tres RPC de alta entran a `flow-config-twins`; en E1 son dos, y llevan su propio par de
  paridad (`flow-waits.sql-parity.test.ts`: firma idéntica, mismos SQLSTATE por comportamiento); C1 completa el trío.

### La red

- **La sonda `flow-waits-probe.ts`** (con la RPC real, dentro de un `BEGIN … ROLLBACK`, sin uuids ni marcas de tiempo):
  la salida **entera** de la cadena, la cobertura documental, la bandeja y las tareas de documento, corrida como dueño
  antes y después de insertar a mano una espera bloqueante, es idéntica; **control positivo**: con un documento
  bloqueante en el mismo destino la cadena sí cuenta 1 «trabado» (sin eso «idéntico» no probaría nada). Un vehículo y un
  repuesto entran a una fase que lleva una espera bloqueante, y un documento bloqueante junto a ella sigue frenando con su
  mensaje de siempre. Más lo que rechazan el trigger y los `CHECK`, las dos RPC (éxito, auditoría, duplicado, sin
  permiso, bloqueado, fases inexistentes), el nombre en la bitácora y el borrado. Dos corridas seguidas dan la misma salida
  byte a byte.
- **`e2e/flujos-esperas-toleradas.spec.ts`**: el texto entero de nueve pantallas (dashboard, bandeja, cadena, Medición,
  `/configuracion/flujos` en USA y en Repuestos, la ficha de un vehículo y dos hojas de repuestos) más el explicador de
  flujo, antes y después de escribir a mano 28 esperas bloqueantes en las dos tablas (las 24 fases de USA de la semilla y las 4 de
  la fixture de repuestos). **Probado con una mutación**: sin el filtro de `buildFlowModel`, el spec falla en
  `flujosUsa cambió por una espera`; restaurado, pasa. (Quitar el filtro `kind` de `logistics-vehicles-list.ts` no se ve en
  pantalla —una fila `wait` no entra a ese cálculo por otra vía—; ese lector está fijado por la sonda y por lectura.)
- **`verify:leaks` F25** (seis chequeos): ACL de las dos RPC; un asesor sin claves recibe `42501` en las dos y en el
  `INSERT` directo y no se escribe ninguna espera; la clave es la del flujo que espera (control positivo en las dos
  direcciones: con sólo la de USA se agrega una de USA y no una de Repuestos, y al revés); borrar una fase esperada da
  `23514` aun con la clave de su propio flujo y no se deshace la espera; y un `DELETE` directo falla (FK o RLS). **Probada
  contra una mutación** (el gate de `add_vehicle_state_wait` quitado): tres FAIL —el asesor sin claves llegó a escribir
  una espera—; restaurada, 0.
- **`rbac-smoke --check`** idéntico sobre `db reset` limpio (`baseline.csv` y `baseline-policies.sql`; **`state_transition`
  idéntica**): E1 no agrega tablas, claves ni políticas. Sin fila nueva en `docs/rbac/README.md`.

### El FAIL intermitente de F23, ya con causa

La entrada de R2 anotó «una corrida de `verify:leaks` dio un FAIL en F23 … `source=missing` … Queda anotado por si
reaparece». **Reapareció durante E1** y esta vez se siguió hasta el final. La salida exacta:

```
psql:<stdin>:4547: NOTICE:  LEAK|FAIL|F23|control positivo roto: source=missing contenedor=<NULL>
250 OK · 1 FAIL
```

**Reproducible, de 1 en ~25 corridas** (1 de 25; 6 de 120 con un diagnóstico agregado; 0 de 150 corriendo F23 **solo**) y
**sin actividad ajena** (se midió: 0 filas de auditoría en los 30 s anteriores). No era E1 ni R2: F23 no lee nada que
ellos toquen. **La causa es de F20, que corre antes en la misma transacción.** F20 elige su vehículo con
`select id … where created_by <> v_adv and deleted_at is null order by id limit 1` y, en su último chequeo, lo manda a la
papelera **sin restaurarlo**. Los vehículos que los bloques de arriba insertan tienen `uuid` aleatorio; cuando ninguno
ordena antes que `d0000000-…-0001` (en ese punto hay **dos** candidatos aleatorios y 66 del seed; cada uno queda por encima con
probabilidad 3/16, así que ≈ 3,5 % — lo medido), F20 elige
**el vehículo del seed**, y F23 usa justamente ese para su control positivo: `part_item_transport` no presta el
transporte de un vehículo en la papelera y da `source = 'missing'`. El diagnóstico lo mostró directo (`veh_deleted=t` al
empezar F23, `v_usa = d0000000-…-0001` en las corridas que fallaron y un uuid aleatorio en las demás). **Arreglo:** F20
restaura el vehículo al terminar (la misma línea que F23 ya tiene para el suyo). Con el arreglo, **0 FAIL en 200
corridas seguidas**. Es un defecto del script de verificación, no del producto.

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), `pnpm gen:types` y `pnpm gen:sql-snapshot`
  (sonda nueva `flowWaitsProbe`; regenerados sobre la base limpia dan **idéntico** a lo commiteado), `typecheck`, `lint` y
  `build` en 0 errores y 0 warnings.
- `pnpm test`: **3843 tests** (67 más que antes: `flow-waits-bodies` —ocho funciones, sólo inserciones—,
  `flow-waits.sql-parity` —la forma y la conducta de la sonda— y cuatro de `buildFlowModel` con una espera).
- `pnpm verify:leaks`: **251 OK · 0 FAIL** (F25 nueva, seis chequeos; 200 corridas seguidas sin un FAIL tras el arreglo de
  F20).
- `rbac-smoke --check`: idéntico, medido sobre el `db reset` limpio (también la segunda vez, tras la suite e2e y otro reset).
- e2e: `e2e/flujos-esperas-toleradas.spec.ts` (1 test) y **la suite completa, una vez: 154 de 154** (16,1 min; los 153 de
  antes más el nuevo, sin tocar ninguno).

### Lo que se vio y no se tocó

- **La base local la usan otras personas o sesiones a la vez.** Una primera medición de `rbac-smoke --check` falló con
  «la corrida dejó residuo» (filas nuevas en `audit_logs`, `notifications` y `vehicle_state_history`, del tipo «alguien
  movió un vehículo desde la app») y las siguientes diferían sólo en conteos de `residue`/`rls_sweep`: no era E1. Se midió
  de nuevo sobre un `db reset` limpio y sin nada en medio, como pide la regla de ese baseline.
- **`snapshot-freshness` («es exactamente lo que dice la base local») falla si se corre con una base en plena corrida e2e**
  (compara el snapshot contra la base viva). Se corre sobre una base limpia.

### Lo que no se hizo (a propósito)

E2 (evaluar las esperas: `_vehicle_reached_state`, `vehicle_waits`, la rama de `change_vehicle_state` y de
`change_part_item_state(s)`), E3 (la pantalla) y todo lo que sigue.

## 2026-10-04 — E2 de flujos-por-origen: la base evalúa las esperas y los lectores las muestran

`docs/flujos-por-origen.md` §3.2–§3.6, §9, §12 (E2). E1 hizo **existir** una espera (`kind = 'wait'`); E2 la **evalúa**:
un vehículo no entra a una fase mientras a sus repuestos en curso les falte llegar a la fase que espera, y un repuesto no
entra a una fase hasta que su vehículo llegó a la que espera. Migración `20261003200000_flow_waits_evaluation.sql`.

- **«Llegó», una sola regla** (§3.3), una vez por tipo de entidad: `_vehicle_reached_state` y `_part_item_reached_state`
  (INVOKER, `EXECUTE` para `authenticated`, como `_vehicle_field_is_set` desde A5b-fix). Es la tabla de B5 sacada de la fase
  marcada y aplicada a cualquier fase —`arrived` (entró alguna vez: la fecha es la primera, en el día de Bolivia), `passed`
  (está en ella o más adelante en una fase no final), `ended` (terminó en una final sin pasar por ella) y `pending`—, y la
  sonda corre los **mismos ocho casos de «llegó» y los dos de «no aplica»** sobre las dos funciones. `part_projects_vehicle_status` se reescribió sobre ella
  con las mismas columnas: **el golden de B5 (`partVehicleArrivalProbe`) quedó idéntico byte a byte** (se comparó el JSON
  del snapshot contra `HEAD` sección por sección: sólo cambian `functions`, `trashReaders`, el digest y la sonda nueva).
- **La cuenta de repuestos de un vehículo** (§3.4): los repuestos EN CURSO (`surplus_at IS NULL`) de su proyecto abierto; un
  «PERDIDO» no frena; sin proyecto, con el proyecto cerrado o sin repuestos en curso, la espera no aplica y se cumple.
  **Son dos funciones, no una** (el documento nombra una sola, «que reafirma el gate adentro»):
  `change_vehicle_state` tiene que frenar aunque quien mueve el vehículo no pase `can_access_vehicle_logistics` (sólo mira las
  listas de rol), así que `_vehicle_parts_wait_facts` cuenta **sin gate** y **no tiene `EXECUTE` para `authenticated`** (sólo la
  llaman otras DEFINER; F26 lo mide: 42501 hasta para el dueño), y `_vehicle_parts_wait` la expone **con el gate de quien mira**
  para los lectores INVOKER de la cadena y la bandeja. Con una sola, o el gate dejaba pasar un vehículo que la base rechaza, o la
  cadena le habría mostrado repuestos ajenos a quien no los ve.
- **El texto del motivo lo redacta la base** (`_parts_wait_label`, `_vehicle_wait_label`) y lo muestran los lectores tal cual:
  «Repuestos en «Instalado» (llegaron 2 de 3)» y, con un «PERDIDO», «(llegaron 1 de 3; 1 terminó sin llegar)»; del otro lado,
  «Vehículo en «En patio»» y, si terminó sin llegar, «(terminó en «Cancelado» sin llegar)». **Sólo números**: nunca una
  descripción, un precio ni un proveedor. No hay copia en TypeScript que pueda divergir.
- **El rechazo suma una rama ANTES de los tres mensajes de siempre, que no cambian**: «Faltan esperas obligatorias para «X»:
  …»; junto a documentos y datos, «Faltan documentos obligatorios para «X»: A. Faltan datos obligatorios: B. Faltan esperas
  obligatorias: C» (la espera, al final; cuatro ramas explícitas, paralelas a las tres de siempre). **Sin esperas, el mensaje de
  hoy es el mismo byte a byte**: la sonda corre los seis casos (documento, dato y ambos, en USA y en Repuestos) y la prueba
  los compara contra **literales escritos en el test**, no contra lo que la sonda devolvió. Mismo SQLSTATE (`P0001`), como los
  demás; la clave `logistics.state.transition.any` no salta una espera (dueño y admin la traen y frenan igual).
- **Sólo inserciones, en cuatro funciones** (§10.3): `change_vehicle_state`, `logistics_chain_summary` y
  `logistics_inbox_facts` ya corren en producción; `change_part_item_state` es de la tanda sin desplegar (el lote
  `change_part_items_state` la llama por ítem, así que no se toca). Cada una parte de su cuerpo vigente y recibe **líneas
  agregadas y ninguna cambiada ni movida**: `flow-waits-evaluation-bodies.test.ts` lo fija con la lista literal de lo agregado y
  comprueba que nada entre el archivo de partida y E2 las redefine. Para la bandeja hizo falta ingenio: la columna
  `missing_blocking_docs` y `is_blocked` se arman con una expresión de una línea, así que la espera entra con una línea
  `|| coalesce(mw.labels, …)` entre la expresión y su `as …`, y un `or cardinality(…) > 0` entre el paréntesis y su alias, más un
  CTE y un `left join` nuevos: SQL no distingue saltos de línea. Los tests de R2 y de B6, que afirmaban «esta migración es la
  última que define la función», pasan a afirmar «la última es E2, que parte de ésta con sólo inserciones».
- **Los lectores con números.** `vehicle_waits(p_vehicle_ids)` (DEFINER, con el gate de quien mira, acotada a los ids de la
  página, por POST; clasificada en `trash-readers.ts` como `filtra`) devuelve, por vehículo y por espera que aplica, la fase que
  la lleva, la esperada, si bloquea, los números y el texto; una espera que no aplica no trae fila. Del lado de los repuestos,
  `part_project_waits` (INVOKER: «para USA no hace falta nada nuevo») da, por proyecto, el estado de «llegó» de cada espera hacia
  su vehículo. **No está en la lista de §9**: el drawer la necesita y el documento no la nombraba.
- **`part_projects_vehicle_status`: `CREATE OR REPLACE`, sin la columna `flow`** (§3.5 dice `DROP` + `CREATE`). Sin China no hay
  qué poner en ella y sumarla obliga a `DROP`; la suma C6.
- **`queries/transition-context.ts` (§9) no cambió.** La espera no entra como un requisito más (con `kind` y `field_key`) sino
  por su propio lector, que además trae los números y es el único que respeta el gate de quien mira. Los cuatro lectores de
  TypeScript que calculaban «Falta: …» (`logistics-vehicles-list`, `entity-vehicle-readiness`, `bulk-transition`, y
  `admin-operations` del dashboard) piden `getVehicleWaitFacts` y se lo pasan a `computeTransitionBlock({ waits })`, que las
  suma al final del «Falta: …» —documentos, datos, esperas—. `getVehicleWaitFacts` usa `readWithRetry`: un fallo no es
  «sin esperas», porque mostrar «Listo para avanzar» por una lectura caída sería el error que la lista existe para evitar.

### El lector que §9 no listaba: el selector de fase de la ficha USA

El pedido dijo que el selector «ofrece habilitado un destino con un requisito de dato bloqueante, y la base lo rechaza recién al
confirmar». **Es verdad, pero no para todos, y el motivo no era el que parecía.** Para dueño y admin el `StateChanger` ya
atenuaba el destino con un dato faltante desde A5b (el e2e `flujos-requisitos` lo mide con `title` y `toBeDisabled`). El caso roto
es **quien mueve el vehículo pero no puede leer lo que lo frena**: un asesor con un rol adicional (R2: la clave
`logistics.state.transition.any`) que no registró el vehículo ni tiene un lead suyo. `getVehicleLogisticsReference` le devuelve
«sin acceso» (`can_access_vehicle_logistics`) y no hay nada que mostrar: el destino aparece **habilitado**, y el e2e de R2
reproducía exactamente eso (hacía clic y esperaba el «Faltan datos obligatorios… Naviera» de la base). Aparte, esa lectura nunca midió
la **cantidad ni el formato** de un documento (A5b los evalúa en la base; la pantalla sólo mira «hay uno aprobado»).

- **No se resuelve copiando.** Una función DEFINER que arme la lista tendría que decidir a quién se la da —el gate de rol de A7 y
  R2, por tercera vez— y repetir los documentos (con su cantidad, su formato y su prioridad de mensajes) y los datos y las esperas.
  `preview_vehicle_state_changes(p_vehicle_id, p_to_state_ids)` **ejecuta `change_vehicle_state` con la transacción en sólo
  lectura** y devuelve el mensaje que levanta, o `NULL` si habría pasado: todas las validaciones corren antes de la primera
  escritura, así que si alguna falla sale SU mensaje y, si todas pasan, el `UPDATE` da `25006` y se atrapa. **Es el mismo cálculo y
  el mismo gate por construcción**, sin copia, y sin escribir nada (a diferencia de un sub-bloque revertido, que sí deja versiones
  muertas de filas: cada vista de la ficha ensuciaría `vehicles`, el historial y la bitácora). INVOKER: con la sesión de quien
  llama, así que quien no puede moverlo recibe «Tu rol no tiene permiso…» y nada de lo que frena; F26 lo mide.
- **Su fragilidad, dicha.** Depende de que `change_vehicle_state` no escriba ni tome un candado de fila antes de terminar de
  validar. Hoy no; la deuda 12 de `docs/PLAN.md` es justamente tomar la fila con `FOR UPDATE`, y el día que se pague ese `SELECT …
FOR UPDATE` daría `25006` antes de validar y el preview diría «pasa» para todo. **Lo detecta la sonda**: quince casos comparan el
  preview con el mensaje real (iguales todos, y un movimiento que pasa da `NULL`), y un **canario** exige que todo destino
  bloqueado devuelva SU mensaje. Se probó con una mutación: con una escritura al principio de `change_vehicle_state`, **17
  pruebas se ponen rojas**; restaurada, el snapshot vuelve idéntico.
- **En la pantalla** (`vehiculos/lib/blocked-reasons.ts`): manda lo que la pantalla ya leía («Falta A y B para entrar a X», con las
  esperas y sus números) y el preview llena el resto con el mensaje de la base. El motivo, antes sólo un tooltip, **sale a la
  vista** bajo el nombre del destino. La tarjeta de decisión y el paso guiado de `/logistica/vehiculo/[id]` miraban sólo
  documentos —también para un dato—: reciben ahora los datos y las esperas que faltan (`otherMissing`) y «Confirmar» no se
  habilita con ninguno pendiente. El e2e de R2 («con la clave, un requisito bloqueante frena igual») cambió de forma: ya no hace
  clic para ver el rechazo, comprueba que el destino sale **deshabilitado y con el motivo a la vista**.

### Lo que el documento dice distinto del código (no cambió ninguna decisión)

(1) §3.6 nombra una sola `_vehicle_parts_wait` con gate; son dos (arriba). (2) §3.5 dice `DROP` + `CREATE` para
`part_projects_vehicle_status`; es `CREATE OR REPLACE` sin `flow`. (3) §9 no listaba `part_project_waits`, `preview_vehicle_state_changes`
ni la tarjeta de decisión y el paso guiado, y listaba `transition-context.ts`, que no necesitó cambio. (4) §3.3 no dice qué pasa con
un repuesto marcado como sobrante (`surplus_at`): **sigue esperando a su proyecto**, igual que `project.vehicle_arrived`, que
tampoco lo mira; §3.4 sí lo excluye del lado del vehículo (el stock ya no es de este vehículo). Las cuatro, en `flujos-por-origen.md` §12.

### La red

- **La sonda `flow-waits-evaluation-probe.ts`** (con las RPC reales, dentro de un `BEGIN … ROLLBACK`, sin uuids ni marcas de tiempo
  del momento): la tabla de «llegó» sobre las dos funciones; un repuesto con una espera a una fase de USA (llegó con historial,
  pasó en la fase o más adelante, pendiente, terminó sin llegar antes y después en el orden, externo, venta suelta, vehículo en la
  papelera; el lote; una espera que sólo avisa; el combinado con un documento y un dato); un vehículo con una espera a «Instalado»
  (sin proyecto, proyecto cerrado, sólo sobrantes, con un pendiente, con un «PERDIDO», todos llegados; dueño y admin); la cadena y la
  bandeja; `vehicle_waits` y `part_project_waits` para el dueño, para **un admin SIN `parts.project.read`** (lee 0 repuestos y
  recibe los mismos números) y para quien no tiene acceso (nada); y el preview. **Dos corridas seguidas dan la misma salida.**
- **`flow-waits-evaluation.sql-parity.test.ts`**, **`vehicle-waits.sql-parity.test.ts`** (el espejo de TypeScript frena **si y sólo
  si** la base rechazó, con las mismas palabras, para cada vehículo de la sonda, y la bandeja trae el mismo texto),
  **`item-waits.sql-parity.test.ts`** (lo mismo del lado de Repuestos), y los unitarios de `vehicle-waits`, la tarjeta de decisión, el
  paso guiado, el explicador, el panel del drawer y la cola de trabajo del admin.
- **`verify:leaks` F26** (ocho chequeos, 261 OK en total): ACL de las nueve funciones; la cuenta sin gate da 42501 hasta al dueño;
  un asesor sin acceso al vehículo no recibe ninguna fila; control positivo del dueño; **un admin sin `parts.project.read` lee 0
  filas de `part_items` y recibe sólo el número**; `part_project_waits` sin la clave no devuelve nada y con ella sí; ninguna columna de
  descripción, precio, proveedor ni cliente en ninguna firma; y el preview (anon no lo ejecuta, quien no puede mover no se entera de lo
  que frena, y el dueño recibe el mensaje real sin mover ni escribir nada).
- **Mutaciones.** (a) `_vehicle_reached_state` con `ended` después del orden: **7 pruebas rojas** (las de B5 y las de E2). (b) Una
  escritura temprana en `change_vehicle_state`: **17** (el preview). (c) `unmetWaitLabels` que nunca devuelve nada: **2 de 3** del e2e de
  E2 (la espera desaparece de la tarjeta y de la cadena). Restauradas, todo vuelve a verde y el snapshot, idéntico.
- **`e2e/flujos-esperas-evaluadas.spec.ts`**: una historia con una espera en cada sentido (la fixture `createEsperasFixture`):
  como dueño, el selector de la ficha USA, la tarjeta de decisión, el paso guiado y la cadena nombran **el dato y la espera con los
  números** sin dejar confirmar; la naviera sola no alcanza; al llegar el repuesto que faltaba el destino se habilita y el vehículo se mueve; un admin sin
  `parts.project.read` ve «Falta Repuestos en «Instalado» (llegaron 2 de 3)…» y la página **no contiene** la descripción de ningún
  repuesto, y `/repuestos/proyectos/[id]` le da 404; y el drawer de un repuesto muestra «Espera para pasar a «Listo»» → «Frena», la base
  lo rechaza con las mismas palabras mientras el vehículo no llegó, y lo deja pasar cuando llegó («Cumplida»).
  `flujos-esperas-toleradas.spec.ts` (E1) sigue en pie con su fixture, que no tiene ningún repuesto pendiente en un proyecto
  vinculado: es la prueba de que **una espera que no aplica no cambia nada**.
- **`rbac-smoke --check`** idéntico sobre `db reset` limpio (`baseline.csv` y `baseline-policies.sql`; **`state_transition`
  idéntica**): las funciones nuevas no entran al baseline y no hay tablas, claves ni políticas nuevas. Sin fila en `docs/rbac/README.md`.

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal); `pnpm gen:types` y `pnpm gen:sql-snapshot`
  regenerados sobre la base limpia dan **idéntico** a lo commiteado (se comparó con `cmp`, también tras cada mutación
  restaurada); `typecheck`, `lint` y `build` en 0 errores y 0 warnings.
- `pnpm test`: **4001 tests** (158 más que antes: `flow-waits-evaluation-bodies` —cuatro funciones, sólo inserciones—,
  `flow-waits-evaluation.sql-parity` —la conducta de la sonda, con el preview—, `vehicle-waits` y su paridad, `item-waits`,
  la tarjeta de decisión, el paso guiado, el explicador, el panel del drawer, la bandeja, `blocked-reasons` y la cola de
  trabajo del admin).
- `pnpm verify:leaks`: **261 OK · 0 FAIL**, tres corridas seguidas (F26 nueva, ocho chequeos). Probada contra una mutación
  (se quitó el gate de `vehicle_waits` y se le dio `EXECUTE` a la cuenta sin gate): **2 FAIL** —«un asesor sin acceso recibió 2
  filas» y «la cuenta sin gate es ejecutable»—; restaurada, 0.
- `rbac-smoke --check`: idéntico (`baseline.csv` y `baseline-policies.sql`; `state_transition` idéntica), medido sobre el `db
reset` limpio y **antes** de la suite e2e (que deja residuo).
- **e2e**: `e2e/flujos-esperas-evaluadas.spec.ts` (3 tests) y **la suite completa: 157 de 157** (15,7 min; los 154 de antes más
  los 3 nuevos; el de R2 cambió de forma, ver arriba).

### Lo que se vio y no se tocó

- **Después de un `supabase db reset`, Kong puede quedar apuntando a la IP vieja del contenedor de auth** (`auth/v1/health`
  da 502 y `auth.setup.ts` se cuelga 60 s). El reset reinicia auth con otra IP y Kong no se reinicia. `docker restart
supabase_kong_ip` (el de este proyecto) lo arregla. Anotado en la memoria de trampas del Supabase local.
- **El explicador de flujo sólo abre el detalle de las fases de FUERA de la cadena** (Subasta, Venta y entrega, jubiladas): las
  de la cadena se dibujan en el stepper, que no es clicable. Es de antes de E2, y por eso el «Espera a otro flujo» que ahora lleva el
  detalle no se ve para las fases de la cadena, donde van casi todas las esperas. Lo resuelve E3 (la pantalla de configuración
  muestra las esperas de cada fase) o un cambio del explicador, que no se pidió.
- **La bandeja muestra sólo las cinco filas más antiguas de cada grupo** (`INBOX_ROWS_SHOWN`): el e2e necesitó que la entrada del
  vehículo de la fixture fuera de hace tres años para que su fila apareciera.
- **`getVehicleLogisticsReference` y `getVehicleLogisticsData` siguen midiendo un documento por «existe uno aprobado»**, sin la
  cantidad ni el formato que la base sí evalúa. El preview cubre esa diferencia en el selector de la ficha USA; la tarjeta de decisión
  de la ficha logística (que sólo ven dueño y admin) y el espejo de TypeScript de `computeTransitionBlock` no la cubren.
- **`nameTransitionBlock` parte el motivo por `', '`**: el texto de una espera no lleva comas (usa `;`), pero el nombre de una fase
  de Repuestos con una coma adentro se partiría. Pasa igual con el nombre de un documento; no se tocó.
- **`_vehicle_parts_wait` acepta cualquier fase de Repuestos como argumento**, no sólo las configuradas como espera: quien pasa el
  gate del vehículo (`can_access_vehicle_logistics`: `logistics.read.all`, un lead suyo o haberlo registrado) puede preguntar cuántos
  repuestos de ese vehículo llegaron a cualquier fase. Son sólo números y §3.6 acepta ese diseño; `vehicle_waits` sí devuelve
  únicamente las esperas configuradas, y es lo que usa la pantalla.

### Lo que no se hizo (a propósito)

E3 (la pantalla de configuración: «Espera a otro flujo» en «Qué pide para entrar», el bloque «Conexiones», los avisos de esperas
cruzadas y de fase jubilada) y todo lo que sigue. Tampoco hay un preview del lado de Repuestos: mover un repuesto muestra el rechazo
de la base al intentar, y el drawer ya muestra las esperas de la próxima fase.

## 2026-10-04 — E3 de flujos-por-origen: la pantalla de las esperas

`docs/flujos-por-origen.md` §3.7, §9, §12 (E3). Las esperas entre flujos (E1 la base, E2 la evaluación) ya se pueden **crear, hacer
bloquear, pasar a «solo avisa» y quitar desde `/configuracion/flujos`, en los dos sentidos**, se ven en el bloque «Conexiones», y la
configuración avisa de las que se frenan entre sí. **Sin migración**: las RPC de alta, la auditoría con nombre y la evaluación ya
existían, así que no hay `gen:types` ni snapshot nuevos (salen idénticos).

- **Una espera es el tercer tipo de requisito** (`FlowRequirement.wait`, `requirementName` →
  «Espera a «Instalado» de Repuestos», la misma frase que la bitácora). `buildFlowModel` ya no la filtra: era el «único filtro que sacar»
  de E1. Cuenta como requisito (el nodo del camino, la vista Lista, «sin requisito» y la cascada del borrado), y una espera cuya fase no
  se pudo nombrar se muestra con su id en vez de esconderse. En «Qué pide para entrar» es la tercera opción —«Espera»—; **nace en «solo avisa»** y
  hacerla bloquear es el segundo gesto, con su confirmación, igual que un documento. Sólo se ofrecen las fases **activas** del otro flujo
  (a una jubilada no llega nadie nuevo) y no las que la fase ya espera.
- **El otro extremo viaja en `FlujosData.connections`** (`queries/flujos-conexiones.ts`): las fases del otro flujo y las esperas suyas
  que nombran las de éste. Se lee entero —catálogos de cardinalidad fija— y **sin ninguna clave de más**: las dos tablas de requisitos y
  de fases se leen con `authenticated` (`USING (true)`), así que quien sólo configura un flujo ve las esperas del otro. Verlas no es
  editarlas: las escrituras pasan por las RPC de cada flujo, con la clave del flujo que espera (F25).
- **Bloque «Conexiones»** (`flow-connections-block.tsx`, debajo de Transporte): «Este flujo espera a…», «Esperan a este flujo…» y, en
  USA, la **fase de llegada**. Las del otro sentido **se ven y no se editan**; enlazan a la pestaña del flujo que las edita con
  `?fase=<id>` si quien mira puede abrirla, y se muestran sin enlace si no. La fase de llegada **deja la casilla del inspector**: es un
  selector con «Ninguna» (marcar una desmarca la otra, como antes: la hace la RPC).
- **«Llegó el vehículo» no es una opción del formulario de espera.** En el código es un dato (`project.vehicle_arrived`), no una FK a
  una fase, y sigue agregándose como «Dato»; lo que §3.5 pide —que aparezca entre las esperas— se cumple en el bloque. Dos gestos
  para lo mismo habrían sido peor.
- **El inspector de la fase esperada** dice «La esperan N fases» con enlaces y suma `awaited` a «No se puede borrar» (lo que
  `delete_*_state` rechaza con `23514`): el diálogo ofrece jubilarla en su lugar.
- **«Revisar» suma dos avisos** y sólo cuando hay algo que decir. **Esperas cruzadas** es **sólo el cruce directo**: una fase de vehículo A
  espera —bloqueando— a la fase P de repuestos y P espera —bloqueando— a que el vehículo llegue a B, con B igual o posterior a A (el
  vehículo no llega a B sin pasar por A, y no entra a A hasta que los repuestos lleguen a P). **No se detecta una cadena más larga** (una
  fase anterior de repuestos que también espera): frena igual, pero afirmarlo exige suponer que el camino pasa por ella, y las
  transiciones pueden saltearla. Es una frase de §3.7 que admite dos lecturas («más adelante» sin ni siquiera o igual); se tomó la
  de «igual o posterior» porque la espera a la misma fase es el caso más fácil de armar. Mismo par visto desde las dos pestañas.
  **Espera a una fase jubilada**: rojo si bloquea, azul si sólo avisa; sólo las propias (quien mira la pestaña es quien puede quitarlas),
  y la fase jubilada que alguien espera lo dice su inspector.
- **El explicador de logística abre el detalle de las fases de la cadena** (el hallazgo de E2, pedido para E3). Sólo lo abrían las de fuera
  porque el stepper no es clicable y se comparte con la ficha de un vehículo; se agregó una lista «El detalle de cada fase de la cadena»
  (la misma `PhaseList`, abierta por defecto) en vez de tocar el stepper. Probado con una **mutación**: sin ese cambio el e2e se cuelga
  esperando el botón de la fase; restaurado, pasa.
- **Dos lectores que §9 no listaba**: `FlowNode` mostraba `documentTypeName` —`null` para un dato, y ahora para una espera— y pasa a
  `requirementName`; y el tipo `VehicleStateRequirementKind` (`'document' | 'field'`, un alias a mano porque `kind` es `text` + `CHECK`)
  suma `'wait'`.

### La red

- **Unitarios** (+36 sobre los 4001 de E2): `flow-model.test.ts` (la espera como requisito, las dos columnas, «Llegó el vehículo», lo que
  la fase esperada recibe, el borrado, y los dos avisos con sus bordes: cruce con una fase posterior, con una anterior, con una espera que sólo
  avisa, desde la otra pestaña, por la fase de llegada) y `flujos-screen-esperas.test.tsx` (25: crear, bloquear con su confirmación, quitar,
  los dos sentidos, solo lectura, el bloque, la fase de llegada, el inspector y «Revisar»). Los tres tests de B5 del inspector pasaron a decir
  que la sección ya no está, y el comportamiento se prueba en el bloque.
- **`e2e/flujos-esperas-pantalla.spec.ts`** (7): crear → bloquear → «solo avisa» → quitar en USA→Repuestos y en Repuestos→USA, **con las cuatro
  entradas de la bitácora leyéndose con el nombre de la espera**; el bloque en los dos sentidos y el enlace con la fase abierta; **un abrazo mortal
  armado a propósito** (una punta por `psql`, la otra desde la pantalla): aparece al hacerla bloquear, se ve desde las dos pestañas y se va al
  pasarla a «solo avisa»; la espera a una fase jubilada; el explicador; y **un rol aditivo con sólo `flows.parts.write`**, que ve las esperas de USA
  que lo nombran sin enlace ni controles, no puede borrar la fase esperada y cae a su pestaña si pide `?flujo=usa`.
- **Dos specs que dejaron de ser ciertos y se corrigieron**: `flujos-esperas-toleradas.spec.ts` (E1) afirmaba que las nueve pantallas no cambian con
  28 esperas insertadas a mano; ahora las dos de configuración **tienen que cambiar** (muestran las esperas) y las otras siete siguen idénticas; y
  `repuestos-llegada.spec.ts` (B5) marcaba la fase de llegada con la casilla del inspector y ahora usa el selector de «Conexiones».

### Verificación

- `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings. `pnpm test`: **4037 tests**.
- `supabase db reset` limpio con la CLI instalada (2.109.1): `rbac-smoke --check` idéntico (`baseline.csv` y `baseline-policies.sql`;
  `state_transition` idéntica) y `pnpm verify:leaks` **261 OK · 0 FAIL**, medidos **antes** de la suite e2e. `snapshot-freshness` verde
  contra la base.
- **e2e: la suite completa, una vez: 164 de 164** (15,0 min; los 157 de antes más los 7 nuevos de `flujos-esperas-pantalla.spec.ts`, con
  `flujos-esperas-toleradas` y `repuestos-llegada` corregidos como se dijo arriba).

### Lo que se vio y no se tocó

- **`sin-requisito` dice «no piden ningún documento»** y desde E3 una fase que sólo tiene una espera ya no cuenta como «sin requisito» (igual que
  una con sólo un dato, desde A6). La palabra «documento» del aviso es vieja; no se cambió.
- **El historial de una espera se lee por el `name` de cada fila**, y el diff campo por campo de «solo avisa» ⇄ «bloquea» sale de `changedKeys`;
  no hay una frase propia como la de la regla de roles.
- **`set_state_requirement_shape` rechaza una espera con «pide un dato, no un documento»** (dicho en E1): la pantalla no la ofrece, y no se tocó.
- **Los lectores que muestran un requisito sin pasar por `buildFlowModel`** (la ficha, el explicador, las tarjetas) ya leían por `kind` desde E1/E2;
  este paso no cambió ninguno salvo el explicador de arriba.

### Lo que no se hizo (a propósito)

C1 y todo lo que sigue, y la pestaña China (`?flujo=china` sigue sin pestaña).

## 2026-10-04 — C1 de flujos-por-origen: el flujo China (base, clave, guardián y pestaña)

`docs/flujos-por-origen.md` §1.1, §3.2, §6.3, §6.6, §10, §12 (C1). El tercer flujo existe: **se arman sus fases con sus transiciones desde
`/configuracion/flujos`**, la pestaña **China** aparece entre USA y Repuestos (estaba escondida desde F1), y `flows.china.write` es una clave real,
sembrada sólo en dueño y admin (decisión #5 de §14) y protegida por el guardián. **No hay unidades todavía** (`china_units` es C2): el flujo se
arma y nadie lo recorre. Migración `20261003210000_china_flow_config.sql`.

### Lo que decide este paso

- **§7.1 y el plan de C1 se contradecían: manda C1.** §7.1 dice que `china_unit_state_requirements` tiene «los tres tipos»; C1 dice «de dato y de
  espera desde el primer día; de documento no, hasta C5». Siguen las dos cosas a la vez: la tabla nace **sin las columnas de documento** y con
  `CHECK (kind IN ('field','wait'))`, y C5 las agrega y amplía el `CHECK` (aditivo). §7.1 es el estado final. Un requisito de documento se
  rechaza con **22023** y un mensaje que dice por qué y qué se puede pedir en su lugar; `add_china_unit_state_requirement` conserva la firma de sus
  dos gemelas (cantidad y formatos incluidos, que no mira) para que la pantalla reciba las acciones de los tres flujos sin adaptar nada.
- **Un dato tampoco se puede cargar, y es a propósito.** El catálogo `unit.*` nace vacío (el plan lo dice, como B2a con `item.*`): el trigger de forma
  y la RPC dan 23514 ante cualquier `field_key`, y `CHINA_FLOW_FIELDS` es la lista vacía que lo espeja. Cargar «el contenedor es obligatorio»
  antes de que algo lo evalúe sería frenar unidades de golpe el día que llegue C2.
- **La espera existe y la pantalla no la ofrece.** `add_china_unit_state_wait` (misma firma que `add_part_state_wait`, la fase esperada llamada
  `p_wait_state_id`) se prueba con la sonda; pero nadie evalúa una espera de China hasta C2 y la pestaña Repuestos no ve las de China hasta C6
  (su bloque «Esperan a este flujo…» mira un solo flujo). Ofrecerla ahora habría creado una espera que no frena ni se ve desde su otro
  extremo: E1 antes de E3, mismo criterio. Lo que sí es consistente desde hoy en la base: **borrar una fase de Repuestos que una de China espera
  da un mensaje legible** (`delete_part_state` suma el conteo —sólo inserciones sobre su cuerpo vigente— y la FK `RESTRICT` es la red).
- **Borrar una fase de China cascadea** transiciones, requisitos y concesiones, como `delete_part_state` desde B2b y no como la primera versión
  de B2a: las FK son `CASCADE`, la RPC cuenta lo que se va y lo deja en la auditoría (`transitions_removed`, `requirements_removed`,
  `extra_roles` por nombre). Sólo rechaza la fase inicial; C2 le suma «unidades en la fase» y su historial.
- **Cuatro objetos que ya existían se redefinen con sólo inserciones** (`delete_part_state`, `rbac_delete_role` y los dos guardianes, cuyo único
  cambio es un literal en el arreglo de claves protegidas): **tres lugares** que `role-guards.sql-parity.test.ts` ata —los dos de la base y
  `PROTECTED_PERMISSION_KEYS`—, sin aflojarlo. `rbac_delete_role` y los guardianes ya están en producción: `china-flow-bodies.test.ts` fija
  línea por línea que ninguna cambió ni se movió.
- **Sin `advanceHolders` el aviso «nadie puede mover hasta acá» no se inventa.** La regla de roles por fase se edita, pero `china.unit.advance`
  nace en C2: antes, ningún rol la tiene y avisarlo en cada fase restringida sería decir algo que no decidió quien configura
  (`queries/flujos-phase-roles.ts`, que sale de `flujos-repuestos.ts` y lo comparten los dos flujos «por fase»).
- **Una unidad es femenino, y la pantalla ya decía «un/el/ningún {sustantivo}».** `FLOW_STRUCTURE.china.noun` ya existía (`unidad`) pero cada texto
  genérico del inspector, la lista, el camino y los diálogos llevaba su artículo masculino escrito: «un unidad», «el unidad». `nounForms(kind)`
  da los determinantes y el adjetivo que concuerdan, y se usa en cada uno de esos textos; para USA y Repuestos salen idénticos a como eran.
- **Lo que la pestaña China no muestra todavía**: el bloque «Transporte» (C3: la unidad todavía no tiene transporte), la fila China del bloque de
  roles de `/configuracion/roles` (C2, cuando existen `china.unit.*`), la demora (D1) y la fase de llegada (C6). «Reglas» y «Conexiones» sí: las
  cuatro reglas salen «no disponible en este flujo», con su motivo.
- **`flow-config-twins` en tríos, sin tocar el archivo de los pares.** `china-flow-config.sql-parity.test.ts` y su sonda extienden la promesa a China:
  la misma firma que las dos gemelas y el mismo SQLSTATE que la de Repuestos, **que ya lo era del de USA** (57 casos medidos con las RPC reales;
  ninguna diferencia), más las **cinco divergencias**, nombradas con las dos salidas a la vista —todas porque China no tiene documentos ni datos
  todavía—. Una sexta tiene que decidirse ahí.

### Lo que se vio

- **El fixture de la propia sonda mordió a su primera versión.** Una fase de Repuestos «libre» que la sonda usaba para el caso `deleteState/ok` era
  también la esperada por una fase de China de las fixtures: el SQLSTATE de Repuestos era 23514 y el de China `null`, y la sonda marcaba un par
  distinto. Era la prueba de que el conteo nuevo de `delete_part_state` funciona; se separaron las fixtures.
- **El `BEFORE INSERT` de forma corre antes que la RLS**: un asesor sin la clave que inserta directo una fila con un `field_key` inválido ve el 23514 del
  trigger y no el 42501 de la política. No filtra nada (el mensaje habla del catálogo, no de datos) pero `F27` mide el 42501 con una fila válida
  —una espera—, como F9 con un documento.
- **El chequeo de «el último que define» de `flow-waits-bodies.test.ts` (E1) busca el `CREATE` por su texto** (`"public"."delete_part_state"(`), y la
  redefinición de C1 sale de `pg_get_functiondef` (`public.delete_part_state(`): ese test **no la ve** y por eso sigue verde sin tocarlo. No es la
  intención de E1 —ahí «E1 es la última definición» era cierto sólo hasta hoy—; lo cubre `china-flow-bodies.test.ts`, que sí la mira. Conviene que
  un próximo paso unifique el criterio de esos dos tests.

### Los tests que C1 vuelve falsos (se cambiaron, con permiso explícito)

El encargo era que las pestañas USA y Repuestos siguieran con sus tests verdes **sin tocarlos**, y que si alguno había que cambiarlo se parara a
explicarlo. Se paró: **ocho tests unitarios y un e2e** afirmaban «China no existe todavía». Ningún cambio altera lo que USA o Repuestos hacen;
todos son efecto de lo que C1 busca (la pestaña China, la clave `flows.china.write` para dueño y admin, #5 de §14). Se aplicaron tras la
aprobación del dueño del repo:

- `flow-access.test.ts` (3): `FLOW_TABS` es `[usa, china, parts]`; el resto de las filas sigue igual.
- `part-flow-config.sql-parity.test.ts` (2): el arreglo de claves protegidas de los dos guardianes tiene tres claves (el `role-guards`
  parity, que ata esos dos sitios con `PROTECTED_PERMISSION_KEYS`, no se tocó).
- `flow-rules.sql-parity.test.ts` (1) y `flow-transport.sql-parity.test.ts` (1): «sin la clave de configurar ESE flujo → 42501, también China» se
  probaba con **el dueño** porque nadie tenía la clave de China; ahora la tiene. Las sondas lo corren como **un asesor sin clave**, así que el
  42501 sigue probando la puerta, y se agregó la aserción positiva de que el dueño y el admin ahora **la cruzan** (`set_flow_rule('china', …)` →
  22023 «no tiene dónde leerla»; `set_flow_transport_offer('china', …)` → escribe).
- `flow-transport.sql-parity.test.ts` (1): «cada RPC pide la MISMA clave que la pestaña» buscaba `when 'china'`; en las RPC de transporte China es
  la rama `else` de la cuenta de la clave. **No se aflojó**: para China exige que esa rama `else` nombre `flows.china.write`.
- `e2e/demora-lectores.spec.ts:122`: «China todavía no tiene pestaña» pasa a exigir los enlaces `USA, China, Repuestos`. Se comprobó que **falla
  sólo con C1** (con el código de `HEAD` pasa) y que no es intermitente.

### Efecto de C1 sobre una RPC anterior: el transporte de China ya es alcanzable

`set_flow_transport_offer('china', …)` (E-transporte, anterior a C1) ya pedía `flows.china.write` en la rama `else` de su cuenta de la clave.
Hasta C1 nadie la tenía, así que nadie podía llamarla para China; desde C1 **el dueño y el admin pueden configurarla por RPC directa antes de
que exista la pantalla** (el bloque Transporte de China es C3, y la pestaña de C1 no lo ofrece). No es un hueco: es la misma configuración,
con la misma puerta, que la pantalla escribirá después, y quien llega ahí ya puede configurar el flujo. Queda fijado por la aserción positiva
de `flow-transport.sql-parity.test.ts`.

### Verificación

- `pnpm typecheck`, `pnpm run lint` en 0 errores y 0 warnings.
- `supabase db reset` limpio con la CLI instalada (2.109.1): `rbac-smoke --check` **idéntico** tras regenerar la baseline (`state_transition` y
  `state_catalog` sin una línea de diferencia; 136 líneas nuevas y 46 modificadas, explicadas en `docs/rbac/README.md`) y `pnpm verify:leaks`
  **274 OK · 0 FAIL** (la sección nueva, F27, son 13), medidos **antes** de la suite e2e.

### Lo que no se hizo (a propósito)

C2 y todo lo que sigue: ninguna unidad, ningún transporte, ninguna clave `china.unit.*`, ni la fila China del bloque de roles. La pestaña no
ofrece esperas, datos ni documentos todavía. La demora de China (D1) y la fase de llegada (C6) tampoco.

## 2026-10-04 — C2 de flujos-por-origen: las unidades China (datos)

`docs/flujos-por-origen.md` §2.1–§2.5, §3.4, §6.3, §6.6, §10, §12 (C2). C1 dejó el flujo China armado y nadie lo recorría; C2 crea **lo que lo recorre**: la unidad,
un vehículo físico vendido en una cotización China final, con su transporte, su historial y la cantidad de unidades que cubre cada venta. **Sin pantallas**: llegan con
C3. **No toca `quotes`, ni el wizard, ni `saveChinaQuote`, ni `enforce_final_quote_edit`.** Dos migraciones: `20261003220000_china_units_log_actions.sql` (los cuatro valores
de `log_action`, solos por el `55P04`: `china_unit_created`, `china_unit_deleted`, `china_quote_units_set`, `china_unit_state_changed`) y `20261003230000_china_units.sql`:
cuatro tablas sin ninguna fila (`china_quote_units`, `china_units`, `china_unit_transport`, `china_unit_state_history`), las tres claves `china.unit.read/write/advance`
(sólo en dueño y admin: decisión #5), la cota con sus dos triggers, cinco RPC (`set_china_quote_units`, `create_china_units_from_quote`, `delete_china_unit`,
`change_china_unit_state` y su lote), el catálogo `unit.*` con su evaluador, `china_unit_waits`, y `delete_china_unit_state` con «unidades en la fase» e historial.

### Lo que decide este paso

- **Una espera a los repuestos de una unidad no puede aplicar todavía, y el camino entero está construido igual.** El plan de C2 pide que `change_china_unit_state(s)`
  evalúe esperas y que `china_unit_waits` las lea; lo que las hace aplicar —el vínculo `part_projects.china_unit_id`— es de C6 (§3.1, §7.2). Sin él ninguna unidad tiene
  proyecto, y §3.3 dice que una unidad sin proyecto no espera. **No se adelantó nada de C6**: la rama de espera, el texto del motivo (`_parts_wait_label`, el de E2, con sus
  números) y el lector con su gate están completos sobre **una sola función**, `_china_unit_parts_wait_facts`, que hoy responde «no aplica» y que C6 reemplaza por la
  cuenta real (`CREATE OR REPLACE`, misma firma y columnas). **La sonda la reemplaza dentro de su transacción** (se deshace con el `ROLLBACK`) para ejercitar la rama con
  números: una pendiente frena con «Repuestos en «X» (llegaron 1 de 3; 1 terminó sin llegar)», ninguna pendiente o «no aplica» deja pasar, una espera que sólo avisa no
  frena, y junto a un dato el mensaje es el de E2 (datos, después esperas). Lo mide `china-units.sql-parity.test.ts`; la parte «hoy no aplica ninguna» también.
- **La cantidad de una venta, sin tocar `quotes`** (decisión #9). `china_quote_units(quote_id, units_count)` con **sin fila vale 1**; `set_china_quote_units` es la única vía
  de escritura (`china.unit.write`: lo anota quien crea las unidades, sin ser admin ni dueño). **Escribir 1 siempre se puede** (sin fila ya vale 1, y es cómo se deja inerte una
  fila cuya cotización dejó de cumplir); **más de 1 exige la condición de §2.2** (China, `final`, `status = 'active'`, sin `office_vehicle_id`, fuera de la papelera), con la
  misma función pura (`_china_quote_units_blocker`) que usa la RPC de alta, así que las dos no pueden divergir. Un valor igual al vigente no escribe ni audita; cada cambio
  deja `china_quote_units_set` con el valor anterior y el nuevo.
- **La cota vive en el INSERT, no sólo en la RPC.** `enforce_china_unit_quote_cap` (BEFORE INSERT de `china_units`) toma la cotización con `FOR UPDATE`, cuenta y rechaza con
  `23514`; `enforce_quote_units_floor` (BEFORE UPDATE OF `units_count` / DELETE) impide bajar N, o borrar la fila, por debajo de las unidades creadas. **Los tres candados son
  el mismo** —`set_china_quote_units`, `create_china_units_from_quote` y la cota toman `quotes … FOR UPDATE`—, así que dos altas simultáneas se serializan: gana una y la otra recibe
  un rechazo de la regla (`23514`), no un reintento de PostgREST. Se midió con **dos sesiones reales** (`e2e/china-unidades.spec.ts`): N = 1 con dos que piden una, N = 3 con
  dos que piden dos, N = 3 con dos creadas y dos que piden la última (quedan exactamente 3), y **dos INSERT directos sin la RPC** (queda una). **Mutación**: sin el `FOR UPDATE`
  del trigger, el segundo INSERT ya no espera y el test se pone rojo.
- **`enforce_quote_units_floor` mira la cotización misma** (`select … from quotes … for update`; si no la encuentra, deja pasar). Es lo que separa «alguien baja N» de «la purga de la
  cotización se está llevando la fila por CASCADE», que tiene que poder: una cotización con 3 unidades se purga. **No se apoya en el orden en que Postgres dispara los dos
  disparadores de la FK** (el `SET NULL` de las unidades y el `CASCADE` de la cantidad), que depende de nombres generados con OID. Por eso se clasifica `ve-la-papelera` en
  `trash-readers.ts` y no `filtra` como decía §2.2: filtrar `deleted_at` dejaría bajar N en una cotización de la papelera. Las otras tres —`set_china_quote_units`,
  `create_china_units_from_quote` y la cota— sí filtran.
- **Los roles de la fase, sin exención** (`42501`), y **`PT409`** en la fase esperada vieja, como `change_part_item_state`. `authenticated` no tiene `UPDATE` sobre `current_state_id`
  ni `INSERT`/`DELETE` sobre las unidades: alta y baja sólo por RPC, y los datos propios (VIN, cliente, notas) por columna. **La clave de escribir sin la de leer no edita**: la RLS
  del `UPDATE` pide además ver la fila, igual que en Repuestos (con sólo `china.unit.write` se crea y se anota N, porque las RPC son `DEFINER`, y no se edita nada).
- **El catálogo `unit.*`: ocho claves** (§2.3 y §9 lo nombran sin enumerarlo): `unit.vin` y las siete columnas de `china_unit_transport`, con las etiquetas de `transport.*` de USA. No hay
  `unit.client_*` (el cliente es obligatorio desde el alta y su celular es sensible). Espejo en `CHINA_FLOW_FIELDS`; la pestaña China empieza a ofrecer «Dato» en «Qué pide para
  entrar». `flow_transport_options('china')` ya existía desde T1 y pedía `china.unit.write`; con la clave sembrada se abre para quien la tiene (la sonda lo mide con tres actores).
- **Una venta sin lead no crea unidades.** `client_name` es `NOT NULL` y §2.4 lo saca del lead de la cotización; `quotes.lead_id` es opcional y el documento no dice qué pasa
  sin él. La RPC rechaza con un mensaje que lo dice (`23514`) en vez de inventar un nombre. **C3 tiene que ofrecer vincular un lead.**
- **El celular viaja sólo si quien crea puede verlo**: se pide a `get_lead_phone` (acceso activo en `lead_advisors`, que devuelve el número entero sólo a ese asesor y enmascarado a
  los demás, también dueño y admin) y se descarta si no es el número real. Medido: el dueño crea una unidad de un lead ajeno (sin celular); el autor del lead crea otra
  (con celular). `verify:leaks` F28 lo repite como un guardarraíl.
- **La papelera no esconde las unidades** (§2.5): sus FK a `quotes` y a `catalog_vehicles` son `ON DELETE SET NULL` y las tres FK nuevas hacia una raíz se clasifican `queda`.
  Medido con las RPC reales: mandar el modelo (con su cotización) a la papelera deja las unidades y su cantidad a la vista; purgar la cotización borra su fila de
  `china_quote_units` y deja las unidades con su foto y su cliente. (`trash_vehicles` sólo acepta raíces de vehículo —`usa`, `china`, `oficina`—: una cotización entra a la papelera
  con su modelo, no sola.) La RPC de alta rechaza una cotización o un modelo que estén en la papelera.
- **`delete_china_unit` sólo mira el historial hoy** (una unidad que no se movió, con una sola entrada): «sin documentos ni proyecto» (§2.5) se suman con C5 y C6, que crean esas
  tablas; mientras tanto sus FK `RESTRICT` son la red y la RPC atrapa el `23503`. Borrar devuelve su lugar a la venta.
- **`delete_china_unit_state` suma las dos cuentas que C1 dejó prometidas** (unidades en la fase y unidades con la fase en su historial, antes de la regla de la inicial). No está en
  producción (C1 tampoco), pero se fijó igual: `china-units-bodies.test.ts` comprueba que cada **línea de código** vigente sobrevive entera y en orden y que las únicas agregadas son esas
  quince; los comentarios sí cambian (el de C1 anunciaba lo que este paso hace).
- **`getPhaseFlowRoleGrants('china')` pasa a traer `advanceHolders`**: C1 lo había apagado porque la clave no existía. Una línea (`ADVANCE_KEY.china = 'china.unit.advance'`) y la pestaña China
  avisa «nadie puede mover hasta acá» como la de Repuestos.
- **La fila China del bloque de roles** (R1 la dejó fuera): `describeRoleInFlows` suma el flujo con `china.unit.read` / `flows.china.write` / `china.unit.advance` y la lista de roles por fase,
  sin exención por dueño ni admin. Para no copiar 70 líneas, `describePartsMove` y `describeChinaMove` son dos llamadas a una función compartida (`describeListedMove`); los tests de
  Repuestos de R1 siguen idénticos.

### Lo que el documento dice distinto del código (se resolvió y quedó escrito en `flujos-por-origen.md`)

(1) El plan pide esperas evaluadas y su vínculo es de C6 (arriba). (2) §2.2 clasifica cuatro funciones `filtra`; son tres y una `ve-la-papelera`. (3) El catálogo `unit.*` no está enumerado.
(4) §2.4 no cubre una venta sin lead. (5) La condición de §2.2 no nombra `status` para `set_china_quote_units` y la lista de «terminado» pide rechazar una invalidada: las dos RPC comparten
la función y una «reportada» tampoco cubre más de una. Ninguna cambió una decisión del dueño.

### Los tests que C2 vuelve falsos (cambiaron)

El encargo era que las pestañas USA y Repuestos y sus tests no cambiaran. **No cambió ninguno de esos.** Seis tests existentes afirmaban «China no tiene datos / clave / fila»:

- **Con aprobación explícita** (es el único compartido con USA y Repuestos): `flow-transport.sql-parity.test.ts`, «leer lo que ofrece un flujo pide la clave de editar su transporte, también
  China», afirmaba que el **dueño** recibe `42501` en `flow_transport_options('china')`. Ahora la sonda corre ese caso como **un asesor sin clave** (`42501`, igual que C1 hizo con
  `set_flow_transport_offer`) y se suma la aserción positiva de que dueño y admin cruzan la puerta. Las aserciones de USA y Repuestos no se tocaron.
- **Propios de China, que decían «C2 lo llena»**: `china-flow-config.sql-parity.test.ts` («el catálogo de campos nace vacío» pasa a «las claves `unit.*`»: la misma lista, par por par, el
  evaluador con su rama por clave y los tres vocabularios sin pisarse); `china-flow-data.test.ts` (`requirementFields` ya no es `[]`); `e2e/flujos-china.spec.ts` («nada que pedir»
  pasa a «Agregar está»).
- **Del bloque de roles de R1**: `role-flows.test.ts` («sólo dos flujos: China llega con C1» pasa a «los tres, USA · China · Repuestos») y `e2e/roles-flujos-bloque.spec.ts` («China todavía no
  existe» pasa a las tres filas, con lo que ve el dueño y lo que ve el asesor).

### La red

- **La sonda `china-units-probe.ts`** (con las RPC reales y los actores reales —dueño, admin y cuatro asesores con un rol aditivo de una sola clave—, dentro de un `BEGIN … ROLLBACK`, sin
  uuids ni marcas de tiempo): lectura y escritura por rol, cada cotización que no crea unidades, N = 1 / 3 / dos y dos, `service_role` sobre la cota, el piso, la condición, la auditoría, la fila
  inerte, borrar, cada paso de la secuencia de mover, `PT409`, los datos, el lote, las esperas con números, el catálogo y su evaluador, el celular, la papelera y la purga.
- **`features/china/lib/china-units.sql-parity.test.ts`** (105 tests: cada punto de «terminado» de C2 contra la sonda y el catálogo) y **`china-units-bodies.test.ts`** (8: **`quotes` no se toca**,
  sobre el texto de las migraciones de C2 en adelante —ni `ALTER TABLE`, ni trigger, ni escritura, ni redefinir `enforce_final_quote_edit`— y sobre el catálogo —el cuerpo de la función por su sha256 y
  los tres triggers de `quotes`—; y `delete_china_unit_state`, sólo inserciones).
- **`verify:leaks` F28** (16 chequeos, **290 OK · 0 FAIL** en total): `anon` sin nada; **sin `china.unit.read` no se lee ninguna fila de una unidad, ni de su transporte ni de su historial** —aunque se
  tenga la clave de escribir y se acabe de crear la unidad, la de mover o las de los otros flujos—; sólo mueve `china.unit.advance`; sólo crea, anota N, borra y abre las opciones de transporte
  `china.unit.write`; la fase no se escribe directo; la cantidad de una venta no se escribe directo; el celular de un lead que quien crea no ve no viaja. **Mutación**: abrir `china_units: leer`
  a `USING (true)` da 2 FAIL (lectura y edición por rol); restaurada, 0.
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de la suite e2e: **`state_transition` y `state_catalog` idénticas**, ninguna línea de `quotes` cambió; 94 líneas nuevas y 46 modificadas
  (las cuatro tablas, las tres claves, los seis auxiliares), todas explicadas en `docs/rbac/README.md`. Baseline regenerada.
- **`e2e/china-unidades.spec.ts`** (8 tests, dos sesiones y la API REST de verdad; ver arriba).

### Verificación

- `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `prettier --check .` limpio. `pnpm test`: **4382 tests** (283 archivos). `pnpm gen:types` y `pnpm gen:sql-snapshot`
  regenerados sobre `db reset` limpio (CLI instalada 2.109.1, árbol principal).
- `pnpm verify:leaks`: **290 OK · 0 FAIL**. `rbac-smoke --check`: idéntico tras regenerar.
- **e2e: la suite completa, una vez: 176 de 176** (16,3 min: los 168 de antes más los 8 de `china-unidades.spec.ts`; `flujos-china` y `roles-flujos-bloque` cambiaron como se dijo arriba).

### Lo que se vio y no se tocó

- **La pestaña China no cuenta unidades por fase.** Borrar una fase con unidades (o que alguna tuvo en su historial) la rechaza la base con un mensaje legible, pero el diálogo no lo anticipa como en
  Repuestos (`part_flow_counts`). Se pide con C3 junto con el bloque «Transporte» de la pestaña.
- **`state-requirements-section.tsx` dice «Todavía no hay nada que pedir… los datos se agregan más adelante»** en el caso, ya raro, de una fase de China que pidió los ocho datos; la frase es de C1.
- **`getChinaFlowData` (`queries/flujos-china.ts`) lee con `?? []`**, la deuda 3c que el bloque de roles evita con `readWithRetry`. Es de C1; no se tocó.
- **La cantidad de una venta la lee cualquiera que lea la cotización, y en el seed cualquier asesor lee las cotizaciones aunque no las haya creado** (la sonda: `advanceOnly` y `writeOnly` leen las tres
  filas). Es lo que dice §2.2 («quien lee la cotización»); es una cantidad, no un precio.
- **`trg_quotes_enforce_final` frena la edición de una cotización final también a `postgres`** (sin `auth.uid()` no es admin): la sonda invalida la cotización «inerte» como admin, que es además la
  premisa del caso (§2.2: quien puede editar una final es admin o dueño).
- **Un `INSERT` en `china_unit_transport` de una unidad que quien escribe no lee pasa** (la FK no mira la RLS): no filtra nada —no hay `RETURNING`— y es el mismo comportamiento de `vehicle_transport`.

### Lo que no se hizo (a propósito)

C3 y todo lo que sigue: ninguna pantalla, ninguna ruta `(china)`, ni el ítem de nav, ni `actions/` o `queries/` de la feature (nada los llamaría), ni el rótulo «Unidad 2 de 3», ni el panel
«Esta venta cubre [N] unidades» (hasta C3 la cantidad se anota con la RPC a mano). Tampoco `_china_unit_reached_state` (la regla de «llegó» de §3.3 la consume C6), `china_container_groups` (C4), los
documentos (C5), el vínculo con los proyectos de repuestos ni la fase de llegada (C6), la demora (D1) ni el aviso de las unidades en `_trash_preview` (§13).

## 2026-10-04 — C3 de flujos-por-origen: las pantallas de China

`docs/flujos-por-origen.md` §1.3, §2.2, §2.4, §2.7, §12 (C3). C2 dejó las unidades en la base y nadie las veía; C3 les pone **la sección `(china)`** (la hoja `/china` y la ficha
`/china/unidades/[id]`), **el bloque «Unidades China» en el detalle de la cotización** (con «Esta venta cubre [N] unidades» y «Crear unidades China»), **el ítem de la nav principal** y,
en `/configuracion/flujos`, **los conteos de unidades por fase** y **el bloque «Transporte»** de la pestaña China. **El wizard, `saveChinaQuote`, `quotes` y
`enforce_final_quote_edit` no cambian.** Una migración, `20261004100000_china_screens.sql`, con tres piezas **aditivas**.

### Lo que decide este paso

- **Una venta sin lead pide el nombre del cliente** (encargo del dueño; C2 le había pasado a C3 «ofrecer vincular un lead», y el dueño lo resolvió al revés: el cliente es un dato propio con
  vínculo opcional, decisión #4). `create_china_units_from_quote` suma `p_client_name`. **Con lead se comporta exactamente igual que antes**: el nombre se ignora, sale del lead, el celular sale de
  `get_lead_phone`, el vínculo es el lead; **ni una línea de esa rama cambia** (`china-screens.sql-parity.test.ts` compara el cuerpo con el de C2 línea por línea: las agregadas son once, y la
  única reemplazada es la que lee el nombre de `v_name` y no de `v_lead`). Sin lead y sin nombre —nulo, vacío o en blanco— el rechazo es **el mismo `23514` con el mismo texto** de C2, así que una
  llamada de tres argumentos responde igual y **los tests de C2 no cambiaron**. Con nombre: sin espacios sobrantes (también tabulaciones y saltos de línea: `btrim` a secas sólo recorta espacios y un nombre de
  puro tab pasaría la `CHECK` de la tabla, que usa `btrim` a secas — lo atrapó la sonda), hasta 200 caracteres (`23514`), `lead_id` y `client_phone` en `NULL` (no hay lead de dónde sacar el celular).
- **Un cuarto argumento es otra firma, y por eso se borra la vieja.** `CREATE OR REPLACE` con un parámetro más crea una **segunda** función, y PostgREST resuelve por nombre y argumentos: dos candidatas con
  los mismos parámetros nombrados dan «could not choose the best candidate». Se hace `DROP` de la de tres argumentos; la nueva los acepta igual (`p_client_name` tiene `DEFAULT NULL`). `verify:leaks` F29 y la
  sonda miden que queda **una sola** firma.
- **La pestaña China cuenta las unidades por fase con `china_flow_counts()`**, gemela de `part_flow_counts` (B4a): una RPC `DEFINER` de **agregados** (`state_id`, `unit_count`, `history_count`; ningún id de unidad,
  cliente ni cotización) con gate `flows.china.write` **o** `china.unit.read`. No es un `count` por la RLS de `china_units` porque quien abre la pestaña con sólo `flows.china.write` no lee unidades y le daría **ceros
  falsos** («no hay ninguna unidad acá») sobre fases que sí tienen; la sonda y el e2e miden ese caso con un rol aditivo de una sola clave. Mismos números con los que `delete_china_unit_state` rechaza. El «diálogo de
  borrar una fase con unidades» **es el panel «No se puede borrar» del inspector**, igual que en USA y Repuestos (el motor ya lo hacía con `vehicleCounts`/`historyCounts`): «4 unidades están acá ahora», «1 unidad la tiene
  en su historial» y, en lugar de «Borrar fase», «Jubilar en su lugar». La lectura va por `readWithRetry`: un error **lanza**, no cae a «cero» (que se leería como «puedo borrar esta fase»).
- **Una función más que el encargo no nombraba: `china_contact_names(uuid[])`.** La hoja y la ficha muestran la **naviera** de la unidad, y `contact_companies` es de dueño y admin por RLS: un rol aditivo con sólo
  `china.unit.read` habría visto un uuid. Es la gemela de `parts_contact_names`: `DEFINER`, gate `china.unit.read`, sólo `id` y `name`, **sólo de empresas que alguna unidad usa y que vienen en `p_ids`** (no vuelca el
  directorio), y sigue nombrando a una empresa que pasó a privada después de usarse. Se midió con un asesor sin acceso al directorio (0 empresas legibles directo, el nombre por la RPC).
- **El «2 de 3» es de quien lee unidades** (decisión del dueño, preguntada). §12 dice «quien lee la cotización sin esa clave ve «2 de 3» y el «× 3»», pero contar las creadas es leer `china_units`, y por C2 sin `china.unit.read` la RLS no
  devuelve ninguna fila (el asesor no tiene ninguna clave de China, decisión #5). Con `china.unit.read` el bloque dice «Unidades China: 2 de 3» y un enlace por unidad; sin ella, «Esta venta cubre 3 unidades» y el
  total dice **«por unidad × 3»** (la cantidad es de la cotización y la lee su asesor). No se agregó una función de agregados para abrirlo.
- **El monto es por unidad, y se rotula.** Los totales del Resumen dicen «Total (oficial) · por unidad × 3» cuando la venta cubre más de una; con una sola, la cotización dice lo que siempre dijo. Nada se multiplica ni se divide:
  se verificó que la fila de la cotización (totales, estado, lead, modelo y hasta `updated_at`) tiene el mismo hash antes y después de fijar N y de crear las unidades. La tarjeta del listado no lleva el rótulo (no carga la cantidad
  de cada venta).
- **El bloque de la cotización lo recibe el drawer por una ranura y `chinaAccess` por props.** El navegador no conoce la perspectiva simulada (un dueño mirando como asesor no tiene que ver el panel), así que la página
  servidora calcula `china.unit.read` / `china.unit.write` con `getEffectivePermissions()` y los baja hasta el drawer. Las superficies que no los pasan (la ficha de un lead, el chat) se ven exactamente como siempre.
  Los datos del bloque se leen en el navegador (`*.client.ts`, como los comprobantes) y las dos mutaciones son server actions.
- **Quien sólo tiene `china.unit.write` (sin leer unidades) crea, pero no ve cuántas hay**: el panel propone todo lo que cubre la venta y es la base la que rechaza, con los números, lo que se pase de largo (la cota de C2). No se
  le abrió ninguna lectura para evitarlo.
- **«Avanzar» anticipa lo que pide la próxima fase, y la base manda.** `lib/unit-requirements.ts` es el espejo de `_china_unit_field_is_set` (el mismo criterio: no nulo y, si es texto, no en blanco; una clave que no existe da `false`; un
  test recorre las ocho claves de `CHINA_FLOW_FIELDS` y exige que cada una tenga su rama, así que agregar una clave sin su rama rompe). La ficha lista los requisitos con ✓/✗ y no ofrece «Mover» mientras falte algo que bloquea, pero **el
  motivo de la base se muestra tal cual** si rechaza (y `PT409` ofrece recargar). Cargar el VIN o el transporte levanta el requisito sin recargar a mano.
- **El transporte de la unidad no se escribe con `upsert`.** `ON CONFLICT … DO UPDATE` pediría `UPDATE` sobre la PK (`unit_id`), que el grant por columna no da; la action hace `UPDATE` y, si no tocó ninguna fila, `INSERT`.
  La RLS (`china.unit.write`) es el candado.
- **La hoja pagina por unidad (50) y agrega los «Unidad 2 de 3» con lecturas acotadas a las ventas de la página** (`.in('quote_id', ids)`, y `china_quote_units` también): el rótulo es un cálculo por `(created_at, id)` y no una
  columna, porque las unidades de una misma llamada comparten `created_at` y desempata el id; una unidad borrada le devuelve su lugar a la venta y las siguientes suben un lugar.
- **El bloque «Transporte» de la pestaña China edita la oferta propia**: `SHARE_CANDIDATES.china` sigue vacío (el documento no pide que China comparta oferta). El texto del bloque dejó de decir «cada vehículo o repuesto»
  y dice el sustantivo del flujo («cada unidad»).
- **Ruta y nav.** `(china)` copia la forma de `(repuestos)` (gate por clave en el layout, chrome reducido, cajón de móvil); el ítem «China» de la nav principal va por `permission: 'china.unit.read'`, así que con la perspectiva de asesor
  desaparece solo (medido con un asesor real y con `visibleNav`). `?returnTo=` lo pone la hoja (con sus filtros) y la ficha lo respeta; no se usa `router.back()`.

### Lo que el documento dice distinto del código (se resolvió y quedó escrito en `flujos-por-origen.md`)

(1) El «2 de 3» para quien lee la cotización sin la clave de escribir no se puede dar sin leer unidades (arriba; preguntado al dueño antes de elegir). (2) §2.4 y C2 mandaban a C3 a «vincular un lead»; el dueño decidió pedir el nombre.
(3) «El diálogo de borrar una fase» no es un diálogo de confirmación sino el panel del inspector (arriba). (4) La naviera de una unidad no se puede nombrar sin una lectura que el documento no lista (`china_contact_names`).
Ninguna cambió una decisión del dueño.

### Los tests que C3 vuelve falsos (cambió uno)

El encargo era que los tests de C2 no cambiaran: **no cambió ninguno**; todos pasan contra la firma nueva. Cambió una afirmación de C1 que describía el estado anterior a C3: `e2e/flujos-china.spec.ts` afirmaba que la pestaña China **no**
tenía el bloque «Transporte» (C1 mismo lo anunciaba: «llega con C3»); ahora afirma que está. Las pestañas USA y Repuestos y sus tests no se tocaron.

### La red

- **La sonda `china-screens-probe.ts`** (hermana de la de C2, que no se tocó; dentro de un `BEGIN … ROLLBACK`, sin uuids ni marcas de tiempo): el cliente de una venta sin lead (sin nombre, vacío, en blanco con tabulaciones, 201 y 200 caracteres,
  sin la clave, con nombre, de a dos, el segundo llamado que no duplica), el caso con lead que ignora el nombre y el celular que sigue viajando sólo para quien ve el lead, la firma única, los conteos por fase con tres actores y el caso de
  los ceros falsos, y los nombres de naviera (quien no ve el directorio, la empresa que ninguna unidad usa, la que pasó a privada).
- **`features/china/lib/china-screens.sql-parity.test.ts`** (27 tests contra el catálogo y la sonda, entre ellos «el cuerpo de C3 es el de C2 con inserciones») y los **51 tests de las libs puras y 29 de componentes** de la feature
  (`unit-ordinal`, `unit-requirements`, `china-filters`, `china-nav`, `quote-units`, `batch-move`, `unit-model`; `unit-move-card`, `quote-china-units`, `units-sheet`) más `nav-china` (el ítem va por clave) y
  `china-flow-counts` (el diálogo de borrar con unidades, en plural y singular).
- **`verify:leaks` F29** (8 chequeos, **298 OK · 0 FAIL** en total): `anon` sin `EXECUTE` sobre las tres funciones y una sola firma de `create_china_units_from_quote`; los conteos los ve quien lee unidades o configura el flujo y no quien sólo mueve
  o sólo escribe (`42501`); los nombres sólo con `china.unit.read` y de una empresa de dos; crear con nombre sólo con `china.unit.write`; la unidad sin lead nace sin celular; sin lead ni nombre, `23514`. **Mutación**: sacar el gate de `china_flow_counts`
  da 1 FAIL; restaurada, 0.
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de la suite e2e: **idéntico, sin regenerar** (las tres funciones son ejecutables por `authenticated`, que es lo que el barrido no lista; `state_transition` y `state_catalog` sin una línea de diferencia).
- **`e2e/china-pantallas.spec.ts`** (10 tests): el dueño fija «cubre 3», crea de a 2 y de a 1, intenta mover por lote (la base dice «Faltan datos obligatorios… Contenedor, VIN» por cada una), abre la ficha, ve lo que falta, carga el VIN y el contenedor,
  el requisito se levanta y mueve (con su nota en el historial); borra una que no se movió y la venta recupera su lugar; la venta sin lead pide el nombre; un rol con sólo `china.unit.read` ve «3 de 3» y el «× 3» sin panel, sin checkboxes y sin editar; un asesor
  sin claves no ve el ítem, recibe 404 y ve «Esta venta cubre 3 unidades»; los filtros sobreviven a recargar y volver respeta `returnTo`; 390 px sin scroll de lado; la pestaña cuenta las unidades (también con un rol de sólo `flows.china.write`).

### Verificación

- `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `prettier --check .` limpio. `pnpm test`: **4498 tests** (297 archivos, 1 saltado de antes). `pnpm gen:types` y `pnpm gen:sql-snapshot` regenerados sobre
  `db reset` limpio (CLI instalada 2.109.1, árbol principal).
- `pnpm verify:leaks`: **298 OK · 0 FAIL**. `rbac-smoke --check`: idéntico, sin regenerar.
- **e2e: la suite completa, una vez: 186 de 186** (18,2 min: los 176 de antes más los 10 de `china-pantallas.spec.ts`; `flujos-china` cambió como se dijo arriba). La pantalla se miró además con capturas (escritorio y 390 px) de la hoja, la ficha y el
  bloque de la cotización, y se ajustó lo que se veía mal: el rótulo «Unidad 2 de 3» partido en la hoja, y el título del bloque que repetía «Unidades China».

### Lo que se vio y no se tocó

- **`Field` (`@/components/ui/ui`) no asocia el `<label>` con su control** (sin `htmlFor`); los formularios nuevos lo usan igual que los existentes y el e2e los ubica por `name`. Es de todo el repo.
- **La tarjeta de la cotización en el listado no lleva «por unidad × N»**: no carga la cantidad de cada venta y hacerlo pediría una lectura por página. El Resumen del detalle sí.
- **La hoja no esconde las unidades entregadas** (no hay un «cerrada» para una unidad como `closed_at` en un proyecto de repuestos); el filtro por fase lo resuelve. Si molesta, es un filtro más.
- **La ficha no enlaza al lead** (sólo muestra el nombre): el lead puede no ser visible para quien mira la unidad, y un enlace a un 404 es peor que ninguno.
- **Los avisos de consola del 404** («script tag while rendering», «Image … modified») salen de `not-found.tsx`, no de China.

### Lo que no se hizo (a propósito)

C4 y todo lo que sigue: ni `/china/contenedores` ni «Marcar llegó» (el lote de la hoja ya usa `change_china_units_state`), ni el ítem «Contenedores» de la nav de la sección; ni los documentos de la unidad (C5) ni sus tipos; ni la tarjeta «Repuestos»
de la ficha ni el vínculo con los proyectos (C6); ni la demora (D1). Tampoco se abrió `china_units` de lectura a quien no tiene `china.unit.read`, ni se agregó una función que cuente las unidades de una venta para todos.

## 2026-10-04 — C4 de flujos-por-origen: los contenedores de China

`docs/flujos-por-origen.md` §2.3, §2.7, §12 (C4). C3 dejó las unidades a la vista; C4 las agrupa **por contenedor**: la hoja `/china/contenedores`, **editar el transporte de un contenedor entero** y **«Marcar llegó»**.
El patrón es el de `/repuestos/contenedores` (B8) y el del contenedor efectivo de T2; **las pantallas de Repuestos y sus tests no cambian** (ni una línea de `repuestos/`, ni `part_container_groups`). **No se agregó ninguna
tabla, política ni clave**: «agrupable por contenedor» es una **vista**, no una entidad (§2.3; sigue descartada la tabla `china_containers`). Dos migraciones, las dos **aditivas**: `20261004110000_china_container_log_action.sql`
(el valor de `log_action`, solo en su archivo por el 55P04) y `20261004120000_china_containers.sql` (dos funciones).

### Lo que decide este paso

- **«Todas sus unidades» son las que no terminaron** (el documento no distingue la fase; es la única decisión que se aparta de su letra). Un número de contenedor **se reusa** en cada viaje: reescribir naviera, puertos y fechas de una unidad
  ya entregada cambiaría en silencio la historia de otro viaje, y nadie lo vería. `set_china_container_transport` escribe las unidades **en curso** (fase no final) y no toca una entregada con el mismo número (lo miden la sonda, el e2e
  y `verify:leaks` F30 con tres unidades que comparten número, una entregada). La hoja esconde lo terminado por defecto, así que **lo que se ve y lo que se escribe coinciden**; una unidad entregada se corrige desde su ficha. Con un filtro de
  fase puntual se ve menos de lo que se escribe: por eso `china_container_groups` devuelve cuántas se escriben (`editable_count`) aparte de las que muestra (`unit_count`), y la tarjeta lo dice («cambia las 3 unidades en curso, también las 2 que
  el filtro de fase no muestra»).
- **`p_expected_updated_at` es uno para varias unidades: el mayor `updated_at` del grupo.** La firma de §2.3 trae un solo valor y no dice de cuál. Es el **mayor** `updated_at` del transporte de las unidades en curso, tal como lo leyó la hoja
  (`last_updated_at`). Si alguien tocó una unidad —o una entró al contenedor— el máximo sube y la función da **`PT409` sin escribir ninguna**. Se compara **después** de tomar los candados de fila (`FOR UPDATE`, en orden de unidad) y en una
  sentencia aparte (en READ COMMITTED cada sentencia toma una foto nueva): dos ediciones simultáneas se serializan y la segunda ve lo que dejó la primera. **Probado con dos sesiones reales de `psql`** (`e2e/china-contenedores.spec.ts`): A toma
  los candados y duerme 4 s, B llega con la **misma** clave, queda esperando el candado (`pg_stat_activity`) y, al confirmar A, recibe `PT409` en vez de pisarla (la auditoría es la de A: 2 filas, no 4). Una unidad que **salió** del contenedor sin
  ser la última en cambiar no se detecta: no se escribe en ella (ya no es del contenedor) y la auditoría nombra las que sí; es el costo de un solo valor esperado y no deja un dato inválido. Un contenedor sin unidades en curso también da `PT409`
  (es lo que ve quien lo editaba cuando todas terminaron o se fueron).
- **La clave viaja como texto, sin pasar por `Date`.** `timestamptz` tiene microsegundos y `Date` de JavaScript, milisegundos: reserializarla haría que una edición **sin** conflicto diera `PT409`. La action manda `last_updated_at` tal cual lo
  devolvió la RPC y sólo comprueba que sea una fecha.
- **Qué se cambia por contenedor lo fija la base, no la pantalla**: `carrier_company_id`, `origin_port_id`, `destination_port_id`, `booking_reference`, `departed_at` y `eta`. **No** el número de contenedor (renombrarlo fusionaría o partiría el grupo y
  deja a cada unidad con una escritura distinta de lo que se cree que se editó) ni las notas (son de cada unidad): otra clave da `22023` diciendo cuáles se aceptan. Una clave con `null` (o cadena vacía) **limpia** el campo en todas; una ausente
  **no lo toca**, y cada unidad conserva lo que el cambio no menciona (dos unidades del mismo contenedor pueden tener fechas distintas, y un cambio de naviera no las pisa).
- **El modal manda sólo lo que se tocó.** Donde las unidades difieren el campo dice «Varía» y, mientras no se toque, **no viaja**: un modal que mandara todos sus campos pisaría con el valor de la primera lo que la persona no quiso cambiar.
  Un campo tocado y vaciado limpia. «Guardar» no se ofrece hasta que algo cambie; las dos fechas del cambio se comparan en el cliente y la base compara cada unidad (una unidad que **ya** tenía las fechas al revés no frena un cambio que no las toca;
  uno que las toca da `23514` nombrando la unidad, sin escribir ninguna).
- **Escribir exige leer** (el documento, §6.3, la lista bajo `china.unit.write` solamente). `set_china_container_transport` es `DEFINER` (audita y escribe sin la política de cada fila) y edita por **número de contenedor**: con sólo
  `china.unit.write`, sin ver las unidades, se tocarían a ciegas unidades que esa persona no puede ver (adivinando números de contenedor). C2 ya cerró lo mismo para la ficha («quien escribe unidades sin poder leerlas no las edita»; la RLS le pide ver la
  fila). La función pide **las dos claves** (`42501`); la action y la pantalla igual (`denyUnlessCanEditChinaContainers`, el botón sólo con las dos). `verify:leaks` F30 lo mide con roles aditivos de **una** clave (leer, escribir, mover) y de dos
  (leer + escribir), y se probó con una mutación.
- **Una fila de auditoría por unidad que cambió**, `china_container_transport_updated` (en su propia migración previa, §10.4), con `target_table = china_unit_transport` y `target_id` = la unidad. Lleva el contenedor y **sólo lo que cambió, con nombres**
  (naviera y puertos, no uuids: la bitácora es una foto y un puerto que se borre después no la deja ilegible; las claves `carrier`, `origin_port`, `destination_port`… tienen su etiqueta en `actividad`). Una unidad que ya tenía lo pedido **no se
  escribe ni se audita**; la función devuelve cuántas escribió, y repetir el mismo cambio con la clave nueva da 0 y no mueve la clave.
- **La oferta de transporte no se exige** (§5.2, «lo ya guardado se respeta»): la oferta filtra lo que se ofrece, no lo que se guarda, y cambiarla nunca deja un dato inválido. El modal ofrece lo que ofrece **hoy** el flujo China más lo que las unidades ya
  tienen guardado (`withSavedOption`: sin eso, guardar sin tocar el campo lo pisaría a `null`). Sí se rechaza una naviera o un puerto que **ya no existen** (`23503`, con un mensaje y no la restricción cruda).
- **La cuenta de repuestos que viajan con las unidades (§2.3) no está en C4.** `china_container_groups` «con … cuántos repuestos viajan con ellas» depende de `part_projects.china_unit_id` y de `part_items.transport_follows` con una unidad, que son de
  **C6** (§12, §5.4: «un repuesto que viaja con la unidad aparece … en `/china/contenedores`»). Hoy ninguno puede viajar, y una columna que valiera 0 siempre sería un dato falso en una pantalla que se lee como verdad. C6 la agrega con `DROP` + `CREATE` de la
  función (§10.4, «columnas de salida»), como hizo con `part_projects_vehicle_status` en la corrección de B5. A diferencia de C2 con `_china_unit_parts_wait_facts`, acá no se construyó un esqueleto: nada lo consumiría.
- **«Marcar llegó» es `change_china_units_state` y nada más**: la RPC de C2 (unidad por unidad, cada una en su sub-bloque, `PT409` sólo en la que otra persona movió) que ya usa el lote de `/china`. **No hay notas de «no venía»**: el de Repuestos deja una nota en la
  bitácora del repuesto que no llegó; una unidad no tiene bitácora propia (sólo `china_units.notes`, una columna sola y de la ficha). Las que no llegaron se desmarcan y **quedan donde están**, sin tocarlas. La nota de cada historial («Llegó en
  contenedor X, dd/mm/aaaa») se propone con el número tal como lo muestra la tarjeta (la primera escritura) y se edita antes de confirmar. **El motivo de cada unidad que no se movió es el de la base**, tal cual (`MoveResultPanel`, el de la hoja).
- **Qué contenedores se ven**: los que tienen alguna unidad en una fase no final (como B8). No hay una marca «el contenedor llegó»: «llegó» es el hecho de haber movido sus unidades, y queda en el historial de cada una. Filtros en la URL (nuqs + `FilterShell`): el
  buscador del número, la fase (se respeta aunque sea final) y «Incluir terminados». **Paginada por contenedor** (20): uno nunca queda partido entre dos páginas.
- **Dos lecturas, la segunda acotada a la primera** (CLAUDE.md): `china_container_groups` (la RLS manda; `INVOKER`, con el gate también en el cuerpo para dar `42501` y no una página vacía) y las unidades **de esos números** (las escrituras reales que devolvió la RPC), con su
  transporte embebido (`!inner`), **de todas las fases**: la hoja muestra las de las fases pedidas, pero el modal necesita el transporte de **todas** las que se van a escribir, se vean o no. Los nombres de naviera salen de `china_contact_names` y los de los
  puertos de `ports`, cada uno acotado a lo que la página usa. `readOrdinals` (el «Unidad 2 de 3») se exportó de `china-units.ts` con un tipo más chico: la misma lectura acotada a las ventas de la página.
- **Ruta y nav.** `/china/contenedores` cuelga del layout `(china)` (gate `china.unit.read` en el layout, como el resto); el ítem «Contenedores» va en el grupo «Trabajo» de `CHINA_NAV`, para todo el que entra a la sección (`isChinaNavActive` ya lo trataba como ruta
  propia). `/china/tipos-de-documento` sigue siendo de C5. «Editar transporte» sólo con `china.unit.write` y `china.unit.read`; «Marcar llegó» sólo con `china.unit.advance`.

### Lo que el documento deja abierto y se cerró acá

(1) «Todas sus unidades» sin distinguir la fase (arriba: las que no terminaron). (2) Un `p_expected_updated_at` para varias unidades (arriba: el mayor del grupo). (3) La cuenta de repuestos de §2.3 depende de C6 (arriba: no está). (4) `china.unit.write` solo no alcanza para editar por
contenedor (arriba: pide leer). Ninguna cambia una decisión del dueño; la primera y la cuarta se apartan de la letra de §2.3 / §6.3 y por eso están escritas con su motivo en `flujos-por-origen.md`. **El documento no contradice al código**: no hubo nada que frenar.

### La red

- **La sonda `china-containers-probe.ts`** (dentro de un `BEGIN … ROLLBACK`, sin uuids ni marcas de tiempo): la hoja (una fila por contenedor sin distinguir mayúsculas ni espacios, las fases pedidas con y sin las finales, una fase puntual que muestra menos de lo que escribe, el buscador,
  la paginación por contenedor con su total, el límite y el desplazamiento acotados, la clave como máximo de las unidades en curso, tres actores de una sola clave) y la edición (27 casos de rechazo —sin claves, escribir sin leer, blanco, sin clave, cambio vacío o que no es un objeto, claves que no se cambian
  por contenedor, ids y fechas inválidos, naviera y puertos inexistentes, fechas al revés, contenedor inexistente o sólo entregado, clave vieja—, **una unidad que cambió mientras tanto** —con el disparador de `updated_at` apagado dentro de la transacción, porque `now()` no avanza— y nada
  escrito, la edición misma con otra capitalización y espacios, lo que conserva cada unidad, la entregada intacta, la auditoría por unidad con sus nombres, repetir el cambio, limpiar con `null` y con cadena vacía, las dos fechas de una vez, unidades con las fechas ya al revés) y «Marcar llegó» (una
  movida, una sin transición, una con el requisito de VIN sin cumplir; una con `PT409`; sin la clave; sólo mover).
- **`features/china/lib/china-containers.sql-parity.test.ts`** (45 tests contra el catálogo y la sonda, entre ellos «C4 es aditivo: no redefine nada que ya existía», que fija que la migración sólo crea las dos funciones, sin tablas, políticas ni triggers) y **44 de libs y
  componentes** (`containers`, `container-transport` y `china-nav` —29—; `container-card` —15—: «Marcar llegó» con su plan y el resultado por unidad, el modal que manda sólo lo tocado, limpia con `null`, y recarga ante el conflicto en vez de pisar).
- **`verify:leaks` F30** (8 chequeos, **306 OK · 0 FAIL** en total): `anon` sin `EXECUTE` sobre las dos y una sola firma de cada una; la hoja no devuelve nada de la unidad más que fechas y conteos; la hoja sólo con `china.unit.read` (quien sólo escribe o sólo mueve, `42501`); editar pide
  las dos claves; una clave vieja da `PT409` y no escribe nada; la edición buena escribe las dos unidades en curso, audita una fila por unidad y no toca una entregada con el mismo número. **Dos mutaciones**: sacar el gate de lectura de `set_china_container_transport` da 1 FAIL (F30, «por clave»);
  saltar la comparación de la clave da 1 FAIL («una clave vieja… filas escritas=2»). Restauradas, 0.
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de la suite e2e: **idéntico, sin regenerar** (ninguna tabla, política ni clave nueva; `state_transition` sin una línea de diferencia).
- **`e2e/china-contenedores.spec.ts`** (14 tests): la hoja agrupa por contenedor sin distinguir mayúsculas ni espacios y esconde la entregada (con «Incluir terminados» vuelve en la misma tarjeta); el ítem de nav, el filtro que no deja nada y 390 px sin scroll de lado; editar el transporte
  cambia las dos unidades en curso, audita 2 filas y no toca la entregada ni el otro contenedor; **una unidad tocada por detrás de la app: avisa, cierra, vuelve a leer y no pisa nada** (y con la clave nueva el mismo cambio entra); **dos sesiones reales de `psql`** (arriba); «Marcar llegó» mueve la que
  tiene VIN y dice «Faltan datos obligatorios para "…": VIN» de la que no, con la nota en el historial; las desmarcadas quedan; una movida por otra persona da el conflicto sólo en ésa; y quién ve qué (sólo leer; leer + escribir edita; leer + mover marca llegó; sin leer, 404).

### Verificación

- `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `prettier --check` limpio sobre lo tocado. `pnpm test`: **4584 tests** (300 archivos + 1 saltado de antes). `pnpm gen:types` y `pnpm gen:sql-snapshot` regenerados sobre
  `db reset` limpio (CLI instalada 2.109.1, árbol principal).
- `pnpm verify:leaks`: **306 OK · 0 FAIL**. `rbac-smoke --check`: idéntico, sin regenerar.
- **e2e: la suite completa, una vez: 199 de 199** (18,4 min; incluye los 14 de `china-contenedores.spec.ts`).

### Lo que se vio y no se tocó

- **El `Modal` del proyecto no declara `role="dialog"`**: el e2e ubica el formulario por su `aria-label` (`role=form`). Es de todo el repo, no de China.
- **Un usuario sin `china.unit.read` que pide `/china/contenedores` recibe el 404 del layout, pero el servidor registra el error de la página** («No se pudo leer la hoja de contenedores: No tenés permiso…»): el layout y la página del App Router se renderizan en paralelo y la RPC levanta `42501`. Es el mismo diseño
  de `/repuestos/contenedores` (`part_container_groups` también levanta `42501`); el límite de seguridad no cambia. No se escondió el error para no tragarse uno de verdad.
- **El `Field` de `@/components/ui/ui` no asocia el `<label>` con su control** (ya anotado en C3): el e2e los ubica por `name`.
- **Un contenedor cuyas unidades están todas entregadas (con `?terminados=1`) se ve, pero sin «Editar transporte»**: no hay unidades en curso que escribir. Es lo que se quiere (la historia de un viaje no se reescribe por lote), pero la tarjeta no lo explica con un texto; si molesta, es una línea.

### Lo que no se hizo (a propósito)

C5 y todo lo que sigue: ni los documentos de la unidad ni `/china/tipos-de-documento`; ni la tarjeta «Repuestos» de la ficha, el vínculo con los proyectos ni la **cuenta de repuestos de un contenedor** (C6); ni la demora (D1). Tampoco una tabla `china_containers`, ni notas de «no venía» en «Marcar llegó», ni renombrar un contenedor
desde la hoja.

## 2026-10-04 — C5 de flujos-por-origen: los documentos de la unidad China

`docs/flujos-por-origen.md` §2.6, §6.3, §7.3, §10.3, §12 (C5) y la decisión #6 de §14 (**China tiene su propio catálogo de tipos de documento**). C4 dejó las unidades y sus contenedores; C5 les da **archivos**: el catálogo de tipos
(`china_document_types`) y su página, `china_unit_documents`, las claves `china.document.write` y `china.catalog.write`, las políticas de `storage.objects` del prefijo `china/` **y las de logística acotadas**, el refcount, la rama
de documento de `change_china_unit_state` y «Documento» en «Qué pide para entrar» de China. Una migración, **`20261004130000_china_documents.sql`**, sin valores nuevos de `log_action` (el catálogo audita con los verbos de siempre y
se distingue por `target_table`, §10.4).

**⚠ Este paso cambia políticas de `storage.objects` que YA CORREN EN PRODUCCIÓN** (las tres de logística del bucket `vehicle-files`, que la gente usa todos los días). Está anotado en `docs/despliegue-repuestos.md` (cabecera, **§2.8** —la
consulta de sólo lectura que tiene que dar `0` antes de aplicar— y **§3.8** —la tabla de las seis políticas a lo largo de las dos tandas y la reversión, una sentencia por política—).

### Lo más delicado: acotar las políticas de logística, y cómo se comprobó que no cambió nada

El pedido era que, **para cada rol —dueño, admin, asesor y uno adicional con `logistics.document.write`—, subir, bajar y borrar un documento de USA dé exactamente lo mismo que antes de C5, probado contra la base y no leyendo la política**.

- **Cómo se tocó.** `ALTER POLICY` (una sola sentencia: no hay un instante sin política ni un nombre que cambie), **partiendo de la expresión vigente (la de B6, «no `parts/`») e insertándole** `AND NOT COALESCE(starts_with(name, 'china/'), false)`; nada de lo que decía se
  reescribe. El `COALESCE` es por el nombre **nulo** (`storage.objects.name` es nullable y un `NOT starts_with(NULL, …)` dejaría de dejar pasar lo que hoy pasa). El prefijo es **exacto**: `china/` con la barra y en minúsculas. En UPDATE se acota
  el nombre viejo (`USING`) y el nuevo (`WITH CHECK`). **La lectura (`vehicle_files_select_auth`) no se toca.** `china-documents-bodies.test.ts` fija que quitando la condición nueva queda, **carácter por carácter**, la expresión de B6, en las tres.
- **Se midió antes de escribir la migración**, con una sonda nueva (`test/sql-parity/china-storage-probe.ts`): siete actores (el dueño, un admin, un asesor sin claves y tres asesores con un rol **aditivo** de una sola clave: `logistics.document.write`,
  `parts.document.write`, `china.document.write`, más `anon`) × doce nombres de objeto (el de un vehículo de USA con su forma real `{uuid}/{ts}-{archivo}`, uno anidado, cuatro que **se parecen** a un prefijo sin serlo —`parts-x/`, `partsx.pdf`, `china-x/`, `chinax.pdf`,
  `China/`—, uno **nulo**, los dos prefijos y dos que mezclan los dos, `parts/china/…` y `china/parts/…`) × las operaciones (leer, subir, modificar, borrar y mover hacia cada prefijo o fuera de él). Corrida sobre la base **de antes de C5** (estado C4, siete políticas; **seis actores**: el de `china.document.write` no existe todavía sin su clave y la sonda lo omite): **342 celdas**.
  Después de la migración, la misma sonda: **330 idénticas y 12 distintas**, todas del actor «sólo logística» y todas con `china/` de origen o de destino —subir, modificar y borrar en `china/` (y en `china/parts/…`), y mover un objeto hacia `china/`—, que es justo lo que C5 cierra. Para el dueño,
  el admin, el asesor sin claves y «sólo logística», **leer, subir, modificar y borrar un documento de USA es idéntico**, también con los nombres que se parecen al prefijo y con el nulo.
- **Y por la API real de Storage**, que es lo que usa la aplicación: un script con el JWT de cada uno de los cuatro roles (subir `{vehicleId}/{ts}-{archivo}`, **bajar** con URL firmada y descargar el archivo, **mover** dentro de USA, **borrar**), corrido sobre la base de antes de C5 (sacando la migración y reseteando) y sobre la de después:
  **la salida es idéntica byte a byte** (dueño y admin: todo; asesor sin claves: sólo baja; asesor con `logistics.document.write`: todo). `e2e/china-documentos.spec.ts` la deja como prueba permanente con esos mismos valores.
- **El criterio de C5, medido:** con sólo `logistics.document.write` **no se sube, no se modifica y no se borra en `china/`** (42501 y 0 filas; tampoco se mueve un objeto hacia ni desde `china/`); con sólo `china.document.write` **no se toca nada fuera de `china/`** —ni USA, ni `parts/`, ni los
  nombres que se le parecen— y **no se escapa moviendo** (sacar un objeto de `china/` exige poder escribir el nombre nuevo, y eso es lo que no se puede). Repuestos y China no se pisan (`parts/china/…` es de repuestos, `china/parts/…` es de China: manda el primer segmento). Lo fijan
  `china-storage.sql-parity.test.ts` (24 tests, con la tabla `TODAY` de lo medido antes) y `verify:leaks` F31.
- **Una mutación para ver el test fallar:** devolver `vehicle_files_insert_logistics` a su expresión de antes de C5 da **1 FAIL** en F31 («china/ por clave»); restaurada, 0.

### Lo que decide este paso (y el documento no dice)

**El documento y el código no se contradicen: no hubo nada que frenar.** Lo que sigue es lo que el documento deja abierto o dice de pasada; ninguna cambia una decisión del dueño. Está también en `flujos-por-origen.md` («Precisiones que C5 cerró»).

- **Seis RPC para el catálogo, con la forma de las de `/repuestos/catalogos`.** §2.6 dice «catálogo propio» y §6.3 «escritura de `china_document_types`», sin nombrar funciones. Alta, renombrar, desactivar, reordenar (swap), contar referencias y borrar, con el gate `china.catalog.write`; las políticas de
  escritura quedan como defensa en profundidad (una escritura directa pasa la RLS pero no deja auditoría ni valida el orden) y la pantalla usa siempre las RPC. **Borrar cuenta las referencias desde `pg_constraint`** (reusa el armado de B1: toda FK de una columna hacia la tabla, sin importar su `ON DELETE`,
  también las filas de borrado suave), así que la que nazca después se cuenta sola: hoy son los documentos y los requisitos. Desactivar es la baja que no rompe nada.
- **`china_unit_state_requirements` gana `kind = 'document'`** (C1 lo dejó para este paso): `document_type_id` (FK `RESTRICT`), `min_files`, `max_files` y `allowed_mime_types`, con los CHECK de Repuestos y un `UNIQUE (state_id, document_type_id)`. El trigger de forma valida los formatos contra el bucket `vehicle-files`
  y suma la regla de Repuestos desde E1: **una espera no puede traer cantidad ni formato**. Las cuatro RPC de requisitos y `change_china_unit_state` se redefinen desde su cuerpo vigente; **`china-documents-bodies.test.ts` fija, línea por línea, qué se conserva, qué se quita y qué se agrega** en cada una (de
  `delete_china_unit` no se quita ninguna; de `change_china_unit_state` sólo las dos líneas del armado de mensajes, que se reescriben con las ocho combinaciones de documentos, datos y esperas).
- **El evaluador es el de siempre, probado contra Repuestos con los mismos casos.** La sonda corre los **21 casos de B6** por `change_part_item_state` y por `change_china_unit_state` (mismo nombre de fase y de tipo) y exige el **mensaje idéntico byte a byte**; además el bloque de documentos es, una vez traducidos los nombres, **el mismo texto** que el de Repuestos. «BL (sólo PDF)» bloquea hasta
  que se aprueba un PDF: sin documento, con un PDF subido **sin revisar** y con una **imagen aprobada** sigue bloqueando (`Faltan documentos obligatorios para "…": BL (sólo application/pdf)`), con dos PDF aprobados y un tope de 1 también («hay 2, máx. 1»), y con el PDF aprobado la unidad se mueve. El espejo de la
  pantalla **no es una copia**: usa `requirementProgress` de Repuestos.
- **`delete_china_unit` suma «sin documentos» (§2.5)**, contando **todas** las filas —también las de borrado suave, que la FK `RESTRICT` ve igual— y con el mensaje legible y la cantidad; sin la rama, lo frenaba la FK con un mensaje genérico. La ficha tampoco ofrece «Borrar» si tiene documentos visibles.
- **Borrar un documento es suave y no toca Storage** (como `vehicle_documents` y `part_item_documents`): la fila queda con `deleted_at`, el objeto queda y `storage_object_refcount` lo cuenta. **`storage_object_refcount` también está en producción**: gana **una línea** (`china_unit_documents`) y el test prueba que quitándola queda, carácter por carácter, el cuerpo de B6.
  La columna entra en `STORAGE_REFERENCE_COLUMNS`. Valen las cuatro capas de `CLAUDE.md` (commit diferido en el estado de la ficha, rollback, refcount de la base antes de borrar un objeto, y la cuarta no existe porque el registro no se borra) y un documento **no se comprime**.
- **El objeto es `china/{unidad}/{uuid}-{archivo}`** y el CHECK exige el prefijo y que el **segundo** segmento sea la propia unidad (en Repuestos es el tercero). Un documento no puede apuntar al archivo de otra unidad ni a uno de logística o de repuestos.
- **Quién lee y quién escribe.** Los tipos y los archivos se leen con `china.unit.read` (§6.3, §7.3; las borradas no); se escriben con `china.catalog.write` y `china.document.write`, sin `DELETE` directo y con `GRANT` por columna (el cliente no escribe `uploaded_by`, `reviewed_*` ni `deleted_*`: los sella un trigger y la RPC). Consecuencias que **se dicen y no se
  maquillan**, las mismas que en Repuestos: quien sólo tiene `china.document.write` puede registrar un archivo a una unidad que conoce por su id pero **no la lee ni aprueba nada** (el UPDATE necesita ver la fila: 0 filas); quien sólo tiene `flows.china.write` configura las fases pero **no ve los tipos** para elegirlos; quien sólo
  tiene `china.catalog.write` crea por la RPC pero no lee el catálogo (la página exige las dos). `verify:leaks` F31 mide la matriz con roles de una clave.
- **Una ruta de API nueva, `/api/china/documento-url`**, gemela de la de Repuestos: pide la URL firmada **por id de documento** y la RLS de la fila decide; la ruta del objeto nunca viaja a la pantalla.
- **La pantalla reutiliza lo presentacional de Repuestos, por submódulo concreto** (nunca el barrel, `CLAUDE.md`): la fila de archivo —que se hizo **genérica** sobre `DocumentFileData` (un cambio de tipo de una línea en un archivo de B6, sin tocar su comportamiento ni su test)—, el renglón de requisito, el formulario de subida, las filas y el formulario del
  catálogo, y la lib pura de documentos. La dirección de la dependencia queda `china → repuestos` para esto y **Repuestos no importa nada de China**; el dato (queries, RPC, acciones) y las pantallas (`UnitDocumentsCard`, `DocumentTypesScreen`) son de China. Duplicar ~400 líneas de presentación y un segundo evaluador habría sido una forma de que los dos flujos dejen de coincidir.
- **La pestaña China de configuración** ofrece «Documento» (`FLOW_STRUCTURE.china.documentCatalog` pasa de `'none'` a `'page'`, con un `documentCatalogLabel` nuevo para el enlace) y la ficha anticipa los requisitos de documento en «Avanzar» con la misma cuenta («falta, subilo y aprobalo en Documentos»).
- **Tests que cambian porque afirmaban que China no tenía documentos** (el estado anterior a C5, que ellos mismos anunciaban): en `china-flow-config.sql-parity.test.ts` las cuatro divergencias de documento pasan a ser **gemelos** de Repuestos (con 16 casos nuevos: tipo exigido, inexistente, duplicado, mínimo, tope, formatos, cantidad y formatos de un requisito, y la espera) y la sonda de C1 se actualizó
  con su fixture de tipos; el `CHECK` de `kind`; `china-flow-data.test.ts` y `china-flow-counts.test.ts` (ya no hay un catálogo vacío); `flujos-china.spec.ts` (un documento sin tipo ya no da 22023 sino 23502, «Elegí qué documento pide este requisito»); `part-storage.sql-parity.test.ts` (diez políticas y no siete); y los fixtures de `unit-requirements` y de `unit-move-card`
  (las columnas de documento).

### La red

- **Sondas**: `china-storage-probe.ts` (arriba) y `china-documents-probe.ts` (evaluador contra Repuestos, el escenario del BL, la tabla —RLS, `GRANT` por columna, CHECK de la ruta y de la forma, quién subió y revisó, borrado suave—, referencias, refcount, **el catálogo entero** y las claves). Dos cosas que la sonda enseñó **de sí misma** y se corrigieron:
  leer el resultado en la **misma sentencia** que lo causa ve la foto de antes (el `isActiveAfter` daba `true`), y dos tipos con el mismo `sort_order` hacían que el swap «pasara» sin probar nada (ahora 9810/9820 y se verifica el cruce).
- **`china-documents.sql-parity.test.ts`** (91 tests), **`china-storage.sql-parity.test.ts`** (24), **`china-documents-bodies.test.ts`** (32: qué conserva y qué cambia cada objeto, y las dos piezas de producción) y los de lib (`unit-documents` y `checkEntering` con documentos). La sonda de C1 y su test se actualizaron.
- **`verify:leaks` F31** (8 chequeos, **314 OK · 0 FAIL** en total): `anon` sin `EXECUTE` sobre las siete RPC ni el trigger, ni lectura ni escritura de las dos tablas; `authenticated` ejecuta las siete RPC y no el trigger; un documento se lee sólo con `china.unit.read` (quien sólo sube no lo ve ni lo aprueba); el borrado suave sólo con `china.document.write`; `china/` en storage sólo con
  `china.document.write`; el espejo (logística sigue subiendo y borrando USA y con `china.document.write` no se toca nada de USA); el catálogo sólo con `china.catalog.write`; el dueño de punta a punta. **Mutación**: devolver la política de logística a su expresión de antes da 1 FAIL.
- **`rbac-smoke`**: baseline regenerada sobre `db reset` limpio con la CLI instalada (2.109.1) **antes** de cualquier e2e: 48 líneas nuevas, 47 modificadas (contadores), 0 eliminadas, 7 políticas de `public` y 3 de `storage` nuevas y 3 de `storage` modificadas; **`state_transition` y `state_catalog` sin una línea de diferencia** (la prueba de que el cambio es aditivo). Sondas de `anon` para tres RPC y el trigger sellador en la lista de internas.
  Fila y sección en `docs/rbac/README.md`.
- **`e2e/china-documentos.spec.ts`** (7 tests): el catálogo (crear, repetir —lo dice la base en castellano—, renombrar, ordenar, desactivar/reactivar, borrar uno libre y **uno en uso sin «Eliminar»**) y su enlace desde la configuración; **«BL (sólo PDF)» de punta a punta**: el requisito se arma desde la pantalla de configuración, la ficha lo anticipa, una imagen no se sube, el PDF subido queda «por revisar» y la unidad sigue
  bloqueada (la base dice por qué), aprobado se mueve, el archivo está en Storage bajo `china/{unidad}/` con quién lo subió sellado por la base, la URL firmada baja el PDF, y borrarlo es suave (el objeto queda y el refcount lo cuenta); un rol con **sólo `china.unit.read`** ve los documentos sin controles, abre el archivo y la página de tipos es un 404; **Storage por la API real con cada rol**
  (los valores medidos antes de C5, y `china/` sólo con `china.document.write`); y una unidad con documentos no se borra. La primera corrida tuvo dos selectores míos mal (un `alert` ambiguo y un texto que la pantalla no muestra); se corrigieron en el spec, no en la aplicación.

### Verificación

- `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `prettier --check` limpio sobre lo tocado. `pnpm test`: **4790 tests** (306 archivos + 1 saltado de antes; incluye los 23 de componente de la tarjeta de documentos y de la pantalla de tipos). `pnpm gen:types` y `pnpm gen:sql-snapshot` regenerados sobre `db reset` limpio (CLI instalada 2.109.1, árbol principal).
- `pnpm verify:leaks`: **314 OK · 0 FAIL**. `rbac-smoke --check` sobre `db reset` limpio, **después** de la suite e2e y de regenerar: **idéntico** (`baseline.csv` y `baseline-policies.sql`); `gen:sql-snapshot` y `gen:types` sobre la misma base limpia **no cambian ni un byte**.
- **e2e: la suite completa, una vez: 206 de 206** (19,5 min; los 199 de C4 más los 7 de `china-documentos.spec.ts`), sobre un `db reset` limpio.

### Lo que se vio y no se tocó

- **La base local sólo tiene cuatro asesores activos** (`asesor5` está inactivo): la sonda de storage, pensada con un actor «logística + China», se quedó con cuatro asesores (uno sin claves y tres con un rol aditivo de una sola clave) más el dueño, el admin y `anon`. Dueño y admin ya tienen las tres claves, así que el actor que se sacó era el de menor valor.
- **Un requisito de documento cuyo tipo no se pudo leer** se muestra con «—» en la pantalla en vez de un nombre inventado (quien llega a la ficha tiene `china.unit.read`, que es la clave que lee los tipos; sin ella el layout ya hizo 404).
- **Lo que C5 no hace**, a propósito: la tarjeta «Repuestos» de la ficha y el vínculo con los proyectos (C6) —por eso `delete_china_unit` todavía atrapa el `23503` de un proyecto sin conocerlo—, la demora (D1) y un «documento esperado» que una fase cree sola (`pending` existe en la tabla pero nada lo crea, como en Repuestos).

## 2026-10-04 — C6 de flujos-por-origen: China y Repuestos

`docs/flujos-por-origen.md` §2.3, §3, §5.4, §6.3, §9, §12 (C6). C1–C5 dejaron el flujo China con sus unidades, contenedores y documentos; E1–E3 y T2 las esperas y el «viaja con el vehículo» entre Repuestos y USA. C6 los conecta: un proyecto de repuestos se
vincula a una **unidad China** (`part_projects.china_unit_id`), ve su llegada con la **fase de llegada de China**, un repuesto puede **viajar con la unidad** (y aparece en su contenedor), las esperas entre Repuestos y China funcionan en los dos sentidos, y una unidad con proyecto no se borra.
Suma lo que C4 dejó pendiente: la **cuenta de repuestos por contenedor** (§2.3) en `/china/contenedores`. Una migración, **`20261004140000_china_parts.sql`**, sin claves de permiso nuevas ni valores nuevos de `log_action`.

### Lo que no podía cambiar: los proyectos de un vehículo USA — y cómo se midió

- **El golden de B5 (`part-vehicle-arrival`) da las mismas fechas, byte a byte.** Comparación de la foto del catálogo antes y después de la migración (`schema-snapshot.json`): las sondas de B5, de esperas evaluadas (E2), de transporte efectivo (T2), de contenedores de Repuestos y de papelera son **idénticas**; cambia
  sólo lo que C6 toca a propósito (el texto de 13 funciones rehechas y 3 nuevas, 3 políticas, el `CHECK` de las esperas, una FK, dos `CHECK` y un trigger nuevos, las columnas de `china_container_groups` y de `part_projects_vehicle_status`, y la sonda nueva). La sección `state_transition` de `rbac-smoke` no cambió ni una línea.
- **Cada objeto de Repuestos o de USA que se toca recibe una rama para China y nada más**: para un proyecto con vehículo la unidad es `NULL` y toda rama nueva da «no aplica» o `NULL`. **`china-parts-bodies.test.ts` (61 tests) fija, línea por línea, qué conserva y qué agrega cada cuerpo** (`change_part_item_state`,
  `part_project_waits`, `add_part_state_wait`, `set_/remove_part_state_requirement`, `delete_china_unit_state`, `delete_china_unit`, `enforce_part_item_transport_follows`, `parts_contact_names`, `update_china_unit_state`…); quitando las líneas nuevas queda el cuerpo anterior.
- **C6 no toca ningún objeto que ya corra en producción** (la última columna de §9 / §10.3: `change_vehicle_state`, `delete_vehicle_state`, el cron de demora, los `rbac_*`, `storage_object_refcount` y las políticas de logística de `storage.objects` quedan como estaban, y no hace falta nota en `despliegue-repuestos.md`).
- **Tests de Repuestos y de USA que hubo que tocar — cuatro y dos fixtures, con el visto bueno del dueño** (se paró y se preguntó antes, como pidió el encargo). Ninguno cambia lo que mide; todos fijaban a propósito el estado anterior a C6:
  1. `configuracion/lib/flow-waits.sql-parity.test.ts` — el texto exacto del `CHECK` de las esperas de Repuestos (E1): pasa de «una de las dos columnas» a «exactamente una de las tres» (`num_nonnulls`), que es lo que §3.2 pedía para C6.
  2. `configuracion/lib/flow-waits-bodies.test.ts` ×2 — «la última definición de» `set_part_state_requirement_blocking` y `remove_part_state_requirement` es la de E1: C6 las vuelve a redefinir (la bitácora nombra «Espera a «X» de China»); el test pasa a afirmar la cadena (E1 y después C6).
  3. `repuestos/lib/part-item-documents.sql-parity.test.ts` — «la última definición de» `change_part_item_state` era la de E2 (B6 lo comprobaba tomando la última): C6 agrega la rama de la espera a China.
  4. Los fixtures `flujos-screen-repuestos.test.tsx` y `part-flow-data.test.ts` — la fila de `part_state_requirements` tiene una columna más (`wait_china_state_id: null`).
     Los de China que afirmaban el estado de antes se actualizaron y están documentados abajo. **`e2e/flujos-esperas-pantalla.spec.ts` (Repuestos → USA) no se tocó**; ver «Lo que se vio».

### Una discrepancia entre el documento y el código (el encargo pedía parar y decir)

- **`_part_item_field_is_set` NO cambia en C6.** §9 la lista como «`project.vehicle_arrived` también para China», pero su rama ya llama a `part_projects_vehicle_status()` y se cumple con `arrived` o `passed`: como esa función pasa a cubrir China, el requisito se cumple con la fase de llegada de China sin tocar el
  evaluador (el transporte lo lee de la vista `part_item_transport`, que suma la unidad). Un objeto de producción menos que redefinir; **el efecto es el que §9 quería** y la sonda lo mide (el requisito no se cumple antes de que la unidad llegue y sí después). Se corrigió la fila de §9 y se dejó la nota.

### Lo que decide este paso (y el documento no dice)

- **Para vincular una unidad hay que poder verla.** La política aditiva le da a quien tiene `parts.project.read` la unidad que un proyecto vincula; si cualquiera con `parts.project.write` pudiera vincular un uuid cualquiera, la política le abriría esa unidad —cliente y teléfono incluidos— a quien nunca tuvo `china.unit.read`. Como con el lead (B4a),
  un trigger `INVOKER` consulta la unidad con la RLS de quien escribe, y «no existe» y «existe pero no la ves» dan el **mismo** mensaje y el mismo SQLSTATE (`42501`: la acción no es un oráculo de existencia). **Consecuencia que se dice:** crear el proyecto de una unidad pide `parts.project.write` **y** `china.unit.read` (dueño y admin tienen las dos; un
  rol de repuestos sin la de China no ve la opción). El mismo trigger exige que la unidad no tenga ya otro proyecto (`23505` en castellano). `verify:leaks` F32 mide el caso y su control positivo.
- **Tres políticas aditivas de lectura, de sólo lectura** (`china_units`, `china_unit_transport`, `china_unit_state_history`: «leer desde repuestos»): `parts.project.read` **y** un proyecto que la vincula. Gemelas de «vehicle_transport: leer desde repuestos» (B5). Quien sólo tiene `parts.project.read` lee **la unidad vinculada y ninguna otra** y no entra a `/china` (el layout hace 404).
  Cuesta una línea en `baseline.csv` (`policies_public` 359 → 362) y tres políticas en `baseline-policies.sql`; `enforced_at` de `parts.project.read` lo dice.
- **Una unidad, un proyecto; la unidad no va a la papelera.** `china_unit_id` es único, `RESTRICT` y excluyente con `vehicle_id` (`CHECK`); una venta suelta no lleva unidad (`CHECK`). No existe el «no disponible» del vehículo: el proyecto muestra la **foto** copiada al vincular (el rótulo «Unidad k de n», que un lector de sólo repuestos no podría recalcular) y el VIN de hoy cuando el detalle lo trae.
- **La fase de llegada de China** (`china_unit_states.counts_as_parts_arrival`) es una sola (índice único parcial) y `update_china_unit_state` la marca desmarcando la anterior en la misma transacción y auditando las dos, igual que `update_vehicle_state` (B5). La fecha de un proyecto es la primera entrada del historial **a esa fase exacta**, nunca «ésa o una posterior»; la estimada, `china_unit_transport.eta`.
  Los cinco estados (`arrived`, `passed`, `ended`, `pending`, `unconfigured`) son los de USA: `_china_unit_reached_state()` es la tercera gemela de `_vehicle_reached_state` y `_part_item_reached_state`, y la sonda corre **los mismos casos con las mismas etiquetas** que E2. `part_projects_vehicle_status` gana `flow` (`DROP` + `CREATE`, §10.4).
- **`add_part_state_wait` conserva su firma** (§3.2): resuelve el flujo de `p_wait_state_id` mirando `vehicle_states` y, si no está, `china_unit_states` (un uuid no está en las dos; uno que no existe da el mismo `23503` de siempre). El motivo de una espera hacia China reutiliza `_vehicle_wait_label()` («Vehículo en «X»»): un repuesto sólo tiene las esperas de **un** flujo
  (su proyecto tiene vehículo **o** unidad), así que no se confunde.
- **`china_container_groups().part_count` es `NULL` para quien no lee repuestos.** La función sigue siendo `INVOKER` con la RLS de `part_items`; un `0` para quien no ve nada sería una verdad falsa que la tarjeta ocultaría como «sin repuestos». Cuenta los repuestos **en curso** (no los pasados a stock) que viajan con las unidades que la fila muestra; la tarjeta no pinta nada con `NULL` o 0.
- **`delete_china_unit` suma «sin proyecto»** (`23514` con el motivo; la FK `RESTRICT` es la red) y **`delete_china_unit_state` cuenta las fases de Repuestos que la esperan** (el `RESTRICT` de `wait_china_state_id` daría un `23503` crudo). La ficha no ofrece «Borrar la unidad» con proyecto.
- **Viajar juntos con una unidad:** `transport_follows = 'vehicle'` significa ahora «el vehículo **o la unidad**». La vista `part_item_transport` suma `china_unit_transport` (`source = 'china'`), el trigger usa `coalesce(vehicle_id, china_unit_id)` y `parts_contact_names()` ve la naviera heredada. `/repuestos/contenedores` no se tocó: lee la vista.
- **UI.** El alta ofrece «Unidad China» (con `canLinkChinaUnits()`), el proyecto muestra «Llegada de la unidad» y «Ver la unidad» (sólo con `china.unit.read`), la ficha de la unidad tiene la tarjeta «Repuestos» (`UnitPartsCard`, con `PartsProjectSummary` extraído de la del vehículo sin cambiar su salida) y la pestaña China de `/configuracion/flujos` marca la fase de llegada y arma las esperas.
  Reporte del trabajo de la pantalla de configuración: `FlowConnections.otherKinds` (flujos de la otra punta), un enlace de llegada **por flujo de vehículo presente**, textos «su vehículo»/«su unidad» según el flujo, las opciones del selector de espera agrupadas por flujo y rotuladas «(USA)»/«(China)», y `addChinaUnitStateWait` (gemela de `addPartStateWait`: devuelve el mensaje de la RPC tal cual).
  Cuando China tiene fases, el selector de la pestaña Repuestos dice «Fase de otro flujo a la que espera» en vez de «Fase de USA…» (se calcula sobre toda la oferta, para que no cambie mientras se agregan esperas).
- **Dirección de dependencia.** Repuestos importa de China sólo submódulos (`queries/unit-for-project`, `actions/unit-search`, `components/pick`); la ficha de China compone `UnitPartsCard` de Repuestos. Composición de UI en los dos sentidos, sin el barrel raíz de la otra feature; documentado en las dos secciones «Dependencias».

### La red

- **Sonda `china-parts-probe.ts`** (`{cases, facts}`, dentro de un `BEGIN … ROLLBACK`, el dueño y cuatro asesores con un rol aditivo de claves sueltas: sólo leer repuestos, escribirlos sin ver China, las dos cosas, y sólo China): estructura, la marca de llegada, la tabla de «llegó» (mismas etiquetas que E2), la llegada, el vínculo, **el criterio de lectura** (la unidad vinculada sí y ninguna otra), el borrado, las esperas en los dos sentidos, la configuración y su auditoría, la cuenta del contenedor y la ACL.
  Tests: **`china-parts.sql-parity.test.ts` (82)** y **`china-parts-bodies.test.ts` (61)**; los de lib, de acción y de componente de ambos lados (modal de alta, tarjeta de la ficha, tarjeta de llegada, «viaja con el vehículo», `searchChinaUnits`, `unit-label`, tarjeta de contenedor, y los seis archivos del lado de configuración).
- **`verify:leaks` F32 (15 chequeos), 329 OK · 0 FAIL**, incluidos los dos del criterio de C6: sin proyecto, `parts.project.read` no lee ninguna unidad, transporte ni historial (0, 0, 0); con un proyecto que vincula `u1`, lee `u1` —unidad, transporte e historial— y **ninguna otra**; con el proyecto pero sin la clave, nada.
  **Probado rompiéndolo a propósito — seis mutaciones, las seis detectadas:** (1) una política que abre todas las unidades, (2) una que abre el transporte o el historial, (3) el trigger de vínculo apagado, (4) una política que además escribe, (5) la cuenta de repuestos sin el `NULL` de quien no lee repuestos, (6) borrar una unidad con proyecto. Restauradas, 0 FAIL.
- **`rbac-smoke`**: baseline regenerada sobre `db reset` limpio con la CLI instalada (2.109.1, árbol principal) **antes** de cualquier e2e; **1 línea modificada** (`policies_public`), 0 nuevas, 0 eliminadas, 3 políticas nuevas en `baseline-policies.sql`, `state_transition` y `state_catalog` sin una línea de diferencia. Fila y sección en `docs/rbac/README.md`.
- **e2e nuevos:** `e2e/china-repuestos.spec.ts` (5 tests, con fixtures propias en `e2e/fixtures/china-parts.ts`): un repuesto que viaja con la unidad aparece en `/china/contenedores` (la cuenta: 1, no el que tiene su propio contenedor) y en `/repuestos/contenedores`; una unidad con proyecto no se borra (ni botón ni la base, y la que no tiene sí);
  la tarjeta «Repuestos» de la ficha (resume, enlaza y crea el proyecto con la unidad elegida); la llegada de la unidad (pendiente → llegó con la fase marcada) y el requisito «Llegó el vehículo» (la base no deja pasar al repuesto antes y sí después); y quien sólo tiene `parts.project.read` (lee el proyecto y los contenedores de Repuestos, ni el enlace a la unidad, y `/china/…` da 404).
  `e2e/flujos-china-conexiones.spec.ts` (3 tests, del trabajo de la pantalla de configuración): marcar la llegada desmarca la anterior, las esperas en los dos sentidos con el abrazo mortal en «Revisar», y una fase esperada no se borra. La primera corrida de este último tuvo un selector ambiguo (el enlace a la fase de Repuestos aparece en las dos listas de «Conexiones» cuando las dos fases se esperan entre sí); se acotó en el spec, no en la aplicación.

### Tests de China que cambian porque afirmaban el estado de antes de C6

`china-containers.sql-parity.test.ts` (la columna `part_count`), `china-documents-bodies.test.ts` ×2 y `china-units-bodies.test.ts` (los cuerpos de `delete_china_unit` y `delete_china_unit_state` ya no son los de C5/C2: ahora hay una rama más y el test dice cuál), `china-units.sql-parity.test.ts` (las tres tablas tienen una política más), `china-flow-counts.test.ts` y
`china-flow-data.test.ts` (la fila de fase trae `counts_as_parts_arrival`; la pestaña China ya tiene `arrivalMarker: true`).

### Verificación

- `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `prettier --check` limpio sobre lo tocado. `pnpm test`: **5071 tests** (324 archivos + 1 saltado de antes; C5 cerró en 4790). `pnpm gen:types` y `pnpm gen:sql-snapshot` regenerados sobre `db reset` limpio.
- `pnpm verify:leaks`: **329 OK · 0 FAIL**. `rbac-smoke --check` sobre `db reset` limpio: `baseline.csv` y `baseline-policies.sql` **idénticos**.
- Tras la suite e2e: `supabase db reset` limpio, `pnpm gen:types` y `pnpm gen:sql-snapshot` **no cambian ni un byte** (md5 de `database.generated.ts` y de `schema-snapshot.json` iguales) y `rbac-smoke --check` da `baseline.csv` y `baseline-policies.sql` idénticos.
- **e2e: la suite completa, una vez: 214 de 214** (19,2 min; los 206 de C5 más los 5 de `china-repuestos.spec.ts` y los 3 de `flujos-china-conexiones.spec.ts`), sobre un `db reset` limpio con el baseline ya regenerado. Los specs de Repuestos y de USA pasaron sin tocarse.

### Lo que se vio y no se tocó

- **Un e2e existente depende de que China no tenga fases:** `e2e/flujos-esperas-pantalla.spec.ts` (Repuestos → USA) usa `getByLabel('Fase de USA a la que espera')` en la pestaña Repuestos. Con fases de China el rótulo pasa a «Fase de otro flujo a la que espera» **por diseño** (decisión de arriba). Hoy no choca: la base local no tiene fases de China y los specs de China limpian las suyas. Si alguna vez corre con una base que sí las tiene, el rótulo es lo primero que hay que mirar.
- **El comentario de cabecera de `china-unit-state-actions.ts`** todavía dice «los documentos llegan con C5» (desactualizado desde C5; no es de C6).
- **Lo que C6 no hace**, a propósito: la demora de China (D1).

## 2026-10-04 — D1 de flujos-por-origen: la demora en China

D1 (`docs/flujos-por-origen.md` §12) cierra el plan: la regla «alerta por demora», soportada hasta hoy sólo por USA, tiene su lector en China.
Migraciones `20261004150000` (el valor `china_unit_stalled` de `notification_type`, solo en su archivo por el `55P04`) y `20261004160000`.

### Una corrección al documento, antes de escribir código

El texto original de D1 decía que el aviso va a «las cuentas con `china.unit.advance` que además pasan **la lista de roles de esa fase**» (la fase _actual_
de la unidad). Eso contradecía al código: `china_unit_state_allowed_roles` es la lista de roles que pueden mover una unidad **hasta** esa fase
(`change_china_unit_state` la lee sobre la fase **destino**, sin exención por dueño ni admin; la pantalla dice «Quién puede mover una unidad hasta acá»).
La lista de la fase actual dice quién puede _llegar_ a ella, no quién puede _sacar_ la unidad. Se paró y se preguntó; el dueño eligió **«según el código»**:

> Recibe el aviso la cuenta **activa y no bloqueada** con `china.unit.advance` que tiene **al menos una transición saliente hacia una fase activa** cuya lista
> de roles está vacía o contiene uno de sus roles. Sin exención por dueño o admin.

§12 quedó corregido con el porqué. **Se excluyen las cuentas inactivas** (como la de USA; el documento sólo decía «no bloqueadas»). Los requisitos de la fase destino
(documentos, datos, esperas) **no** entran: frenan una unidad concreta, no el permiso. Consecuencia que se acepta: el dueño y el admin **no** reciben el aviso de una
unidad cuya única salida está restringida a un rol que no tienen (la sonda lo mide), y una unidad en una fase no final **sin salida activa no le avisa a nadie**.

### Qué entra

- **`china_unit_states.stale_after_days`** (nula, con `CHECK ≥ 0`): `NULL` hereda `app_settings.logistics_stale_days_default`, `0` es el opt-out de la fase. `update_china_unit_state` la acepta en el parche
  (sólo inserciones sobre el cuerpo de C6, como `update_vehicle_state`; la auditoría lleva el antes y el después).
- **`_flow_supports('china', 'stale_alert')` = verdadero** (y `FLOW_SUPPORT.china.stale_alert`): la regla se puede encender. **Nace apagada** (`_flow_rule_default` no cambia), así que
  `flow_stale_threshold('china', …)` da 0 para toda fase y el cron no toma nada hasta que el dueño la encienda. **El umbral sale de `flow_stale_threshold`**, el mismo lugar que el de USA: no hay otra copia.
- **`notify_stalled_china_units()`**, la gemela del cron de USA con tres diferencias que son el diseño: mira toda fase **activa y no final** (China no tiene «fase de logística»), el destinatario es el de arriba,
  y el aviso apunta a `china_units` y **nombra el modelo, no al cliente** (lo ve quien lee unidades; el destinatario puede no leerlas). Ventana de 72 h por unidad y destinatario, los días contados desde la última
  entrada al historial (o desde que nació la unidad).
- **El job `china-stalled-units`** (08:25 hora Bolivia, cinco minutos después del de USA): activo desde el deploy y sin efecto hasta que se encienda la regla. A diferencia de los de la papelera no se crea inactivo:
  no hay backlog que pueda dispararse, la regla apagada lo vuelve un no-op.
- **No se exige `china.unit.read`** al destinatario: `change_china_unit_state` tampoco la exige. Quien mueve sin leer es una configuración de roles que no es de este paso.
- **El destino del aviso**, `/china/unidades/[id]`, en la lista de notificaciones (`notificaciones/lib/notification-href.ts`, extraído de `notification-list.tsx` para poder probarlo) y en **los dos service workers**:
  `public/sw.js` (desarrollo) y `src/app/api/sw/route.ts` (producción, por el rewrite). `service-workers.test.ts` **ejecuta** los dos scripts con un `self` falso y dispara `notificationclick`.
- **La pantalla** (pestaña China de `/configuracion/flujos`): el interruptor «Alerta por demora» ya no dice «no disponible»; su descripción y su confirmación son las de China (`flowRuleDescription`; no hay «trabados» del dashboard que vuelvan);
  el inspector muestra la sección con el umbral propio y el heredado **sólo con la regla encendida**; `getChinaFlowData` lee el valor por defecto de `app_settings` sólo para mostrarlo (el parche de `stale-threshold.sql-parity.test.ts`
  que lista quién lo lee ganó `flujos-china.ts`).
- **«Revisar»**: **no marcaba** la fase no final sin salida _activa_ (contaba una salida a una fase jubilada como salida). Se sumó **sólo en China**: una salida hacia una fase jubilada no cuenta, y el texto dice
  «sólo sale a fases jubiladas». USA y Repuestos cuentan cualquier salida, como siempre. Sin migración.

### La red

- **Sonda `china-stale-probe.ts`** (dentro de un `BEGIN … ROLLBACK`; el dueño, los dos admins del seed y roles aditivos temporales: sólo leer, mover, mover y estar en la lista, estar en la lista sin la clave; más la cuenta bloqueada y la inactiva del seed):
  catorce unidades en trece fases (salida libre, restringida a un rol, dos salidas, sólo a una fase jubilada, sin salida, final, inactiva, opt-out, umbral propio y alto, 15 y 16 días justos, sin historial).
  Fija **a quién avisa por unidad**, la ventana de 72 h (71 h no repite, 73 h sí), la herencia del valor por defecto (con 30 sólo avisa la de umbral propio 3), la regla apagada (calla aunque haya 8 candidatas), el texto y el destino, que el cron
  de China no crea avisos de USA, el parche de la fase, `set_flow_rule('china', …)`, el job y la ACL.
  Tests: **`china-stale.sql-parity.test.ts` (33)** y **`china-stale-bodies.test.ts`** (el cuerpo de `update_china_unit_state` de C6 sólo gana inserciones; `_flow_supports` cambia su única expresión; el cron no calcula el umbral ni mira «fase de logística» ni nombra al cliente).
- **La alerta de USA no cambia**: ni `flow-rules-probe.ts` en lo que mide de USA, ni `stale-threshold.sql-parity.test.ts` (el cron de USA línea por línea), ni `e2e/demora-lectores.spec.ts`. Lo único que se movió en la sonda de F1 son las dos líneas de **China** de `set_flow_rule`
  (el dueño y el admin pasaron de chocar con «ese flujo no tiene dónde leerla» a encenderla): es la consecuencia directa de que China ahora la soporte.
- **`verify:leaks` F33** (6 chequeos), **335 OK · 0 FAIL**: ni `anon` ni `authenticated` ejecutan el cron; sin `flows.china.write` el umbral no se escribe (RPC 42501 y UPDATE directo sin efecto); con la regla apagada el cron calla; control positivo (el dueño recibe el aviso, con el modelo y sin el cliente);
  una cuenta sin `china.unit.advance` no lo recibe y nadie lee el aviso de otro.
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de cualquier e2e: `baseline.csv` y `baseline-policies.sql` **idénticos** (no hay claves ni políticas nuevas; `state_transition` sin una línea de diferencia).
- **e2e nuevo:** `e2e/demora-china.spec.ts` (3 tests): la regla nace apagada, se enciende con la confirmación que cuenta a quién avisa, el inspector muestra el umbral (y lo guarda) y se apaga sin perderlo; encendida, el cron avisa de la unidad vencida al dueño y de la que no tiene salida activa a nadie,
  no repite dentro de 72 h y el aviso de `/notificaciones` (sin el cliente) abre `/china/unidades/[id]`; y «Revisar» marca la fase sin salida activa. Fases y unidades propias (`E2E D1`), limpiadas siempre.

### El e2e que dependía de la base (`flujos-esperas-pantalla.spec.ts`)

C6 lo dejó anotado («lo primero que hay que mirar es el rótulo»). **Causa, verificada en las dos direcciones:** en la pestaña Repuestos el selector de espera se rotula «Fase de USA a la que espera» mientras China no tiene ninguna fase _activa_ y «Fase de otro flujo a la que espera»
en cuanto tiene una (`state-requirements-section.tsx`, `offeredFlows`: se calcula sobre toda la oferta, **por diseño**), y `addWait` lo buscaba con `getByLabel('Fase de USA …')`. Sólo fallaba el test 2; los otros seis no dependen de China.
Con una fase de China cargada, el spec original da `waiting for getByLabel('Fase de USA a la que espera')` hasta el timeout; con la corregida pasan los siete. **El arreglo es sólo del spec** (no se tocó la aplicación): `addWait` encuentra el selector por la **opción** que contiene,
`<fase de prueba> (<flujo>)`, de nombre único y que no cambia con China. Se descartó crear fases de China de prueba: `flujos-china.spec.ts` exige que China no tenga fases de más y una limpieza fallida a medias la rompería.
Los otros dos specs que dependen del estado de China (`flujos-china.spec.ts`, que exige China vacía, y las líneas 245/260 de `flujos-china-conexiones.spec.ts`, que suponen que no hay otra fase de llegada) no fallan hoy y **no se tocaron**.

### Tests que cambian porque afirmaban el estado de antes de D1

`flow-rules.sql-parity.test.ts` (el dueño y el admin encienden la demora de China), `china-parts-bodies.test.ts` (D1 es ahora la última definición de `update_china_unit_state`: la de C6 pasó a ser su cuerpo de partida, con `redefinedBy`),
`china-parts.sql-parity.test.ts` (la auditoría de la fase trae `stale_after_days`), `china-flow-data.test.ts` y `china-flow-counts.test.ts` (la fila de fase trae el umbral y China soporta la demora), `stale-policy.test.ts` (sólo Repuestos no la soporta) y `stale-threshold.sql-parity.test.ts` (la lista de lectores del valor por defecto).

### Lo que se vio y no se tocó

- **Los dos service workers no coinciden en `vehicles`**: `public/sw.js` abre `/vehiculos/{id}` (una ruta que no existe: en desarrollo da 404) y el de producción `/vehiculos/usa/{id}`. La alerta de USA no cambia en D1: **anotado como deuda en `docs/PLAN.md`**, con lo que falta (S) y la salida mejor (M: una sola función de destinos).
- La demora de Repuestos sigue **sin construirse** (§13, decisión del dueño): `_flow_supports('parts', 'stale_alert')` es falso y `set_flow_rule` lo rechaza con 22023.

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal); `pnpm gen:types`, `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `prettier --check` limpio sobre lo tocado. `pnpm test`: **5138 tests** (328 archivos + 1 saltado de antes; C6 cerró en 5071).
- `pnpm verify:leaks`: **335 OK · 0 FAIL** (C6: 329; los seis nuevos son los de F33). `rbac-smoke --check` sobre `db reset` limpio: `baseline.csv` y `baseline-policies.sql` **idénticos**.
- **e2e: la suite completa, 217 de 217** (19,1 min; los 214 de C6 más los 3 de `demora-china.spec.ts`), sobre un `db reset` limpio. La primera corrida completa dio 216 de 217: el único fallo fue `flujos-china.spec.ts`, que afirmaba «No disponible en este flujo» ×4 en la pestaña China y con la demora soportada son
  ×3 (consecuencia directa de D1, no una regresión); se actualizó esa expectativa —y ahora también afirma que el interruptor «Alerta por demora» está— y la suite se corrió entera otra vez. `demora-lectores.spec.ts` (USA) y `repuestos-flujo.spec.ts` pasaron sin tocarse.
- Tras la suite: `supabase db reset` limpio, `pnpm gen:types` y `pnpm gen:sql-snapshot` **no cambian ni un byte** (md5 de `database.generated.ts` y de `schema-snapshot.json` iguales a los de antes de la suite), `rbac-smoke --check` idéntico y `verify:leaks` 335 OK · 0 FAIL.

## 2026-10-04 — H1 de la auditoría de coherencia: la fase de un vehículo USA sólo cambia por `change_vehicle_state`

**Problema** (`docs/auditoria-coherencia.md`, H1; sondas a4, d4 y x1). `vehicles` conservaba el `GRANT ALL` del volcado
(`20260907123007_remote_schema.sql:17345`) y su política de UPDATE (`"vehicles: editar"`, `:15703`) no distingue columnas, así que
`PATCH /rest/v1/vehicles` con `current_state_id` pasaba para el dueño, el admin y el asesor que creó el vehículo —sin grafo, sin roles,
sin requisitos, sin esperas y sin historial— y un `INSERT` podía nacer en cualquier fase. China (`china_units`) y Repuestos
(`part_items`) ya lo tenían cerrado. **Ningún código de `src/` lo usaba**: el hueco era de la base, no de una pantalla.

**Medido, antes y después, con la misma sonda** (el arnés del anexo de la auditoría, dentro de `BEGIN … ROLLBACK`, tres actores):

| Camino                                                                                         | Antes                                                            | Después                     |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------- |
| a4 · `UPDATE vehicles SET current_state_id = <fase sin arista>`                                | PASA                                                             | `42501` «permission denied» |
| a4b · `SET current_state_id = current_state_id` (mismo valor)                                  | PASA                                                             | `42501`                     |
| x1 · `INSERT` que nace en «En nacionalización»                                                 | PASA                                                             | `42501` (RLS)               |
| x1b · `INSERT` que nace en la fase inicial                                                     | PASA                                                             | `42501` (RLS)               |
| x1c · `INSERT` con `current_state_id` NULL escrito a mano                                      | PASA                                                             | PASA (NULL no es una fase)  |
| c1 · el alta (sin fase) · c2 · la edición · c3 · el precio público · c4 · papelera · c5 · lead | PASA                                                             | PASA, idéntico              |
| c6 · `change_vehicle_state` desde la fase inicial por una arista real                          | dueño y admin pasan; el asesor `P0001` «Tu rol no tiene permiso» | idéntico                    |

Dueño, admin y el asesor creador dan lo mismo en cada fila.

### Qué se cambió

`20261004170000_vehicles_phase_only_by_rpc.sql` — aditiva (sin tabla, función ni columna nuevas), una sola transacción, el cuerpo de
`change_vehicle_state` y `"vehicles: editar"` **sin tocar**:

1. **UPDATE por columna.** `authenticated` pierde el `GRANT UPDATE` de tabla y recibe uno por cada columna salvo `current_state_id`
   (62 de 63). Ni el dueño la escribe. Postgres chequea el privilegio contra las columnas del `SET`, no contra el cambio: un `UPDATE` que
   la nombra con el mismo valor también da `42501` (a4b).
2. **INSERT sin fase.** `"vehicles: insertar"` suma `AND current_state_id IS NULL`; el resto de la condición (rol, cuenta no bloqueada,
   `created_by = auth.uid()`) queda igual.

### Decisiones

1. **El mecanismo es el del precedente, sin variantes** (B3a para `part_items`, C2 para `china_units`): UPDATE por columna, que es lo único
   que cierra un `UPDATE` (la política no ve `OLD`), y el INSERT en la política. No hubo motivo para otro.
2. **El INSERT cierra en «sin fase», no en «fase inicial y activa» como en `part_items`.** Se inventarió el alta antes de cerrarla: el único
   `INSERT` de `src/` es `createVehicleFromForm` (`vehiculos/actions/vehicle-crud.ts`), que **no manda `current_state_id`**; un vehículo
   nace sin fase y la primera la pone `change_vehicle_state` por su rama `current_state_id IS NULL` (exige un destino `is_initial` y activo,
   aplica el rol de la fase y deja la fila de historial con `from_state_id` NULL). Dejar nacer en una inicial se saltaría las tres cosas, y
   la pantalla no elige ninguna: por eso **no había qué preguntar** sobre cuáles fases iniciales puede elegir el alta.
3. **El resto de las columnas queda exactamente como estaba**, incluidas `id`, `created_by`, `deleted_*` y `trash_batch_id`. Recortarlas
   es otra decisión y no es la de H1 (la fila de la papelera tiene además su CHECK `vehicles_trash_pair_chk` y la FK a `trash_batches`).
4. **Lo que se paga:** una columna nueva de `vehicles` no es editable por la API hasta que se le da su `GRANT UPDATE`. Un test lo nombra
   (`vehiculos/lib/vehicle-phase-writes.sql-parity.test.ts` compara las columnas de los tipos generados con las del `GRANT`: la única que puede faltar es
   `current_state_id`; y cada columna que `src/` escribe por PostgREST está nombrada con quién la escribe).
5. **Descartado: un trigger `BEFORE UPDATE` que rechace el cambio de `current_state_id` salvo desde la RPC.** Necesita una bandera de sesión que
   `change_vehicle_state` y `process_ended_auctions` tendrían que levantar (tocar el cuerpo de la primera, que está en producción) y es un
   mecanismo nuevo donde ya hay uno probado en dos flujos.

### Inventario de lo que escribe `vehicles` (src, SQL, seed y fixtures)

Se buscó en `src/` (todo `.from('vehicles')` y las RPC), en el catálogo vivo (el cuerpo de **todas** las funciones, con y sin comillas en
`"public"."vehicles"`, más triggers, reglas y vistas actualizables: ninguna regla ni vista), en la seed, en `e2e/fixtures/db.ts`, en
`scripts/` y en `test/sql-parity/`, y en el repo del sitio público (`elimportador-web`: no escribe `vehicles`).

| Escritor                                                                                                                             | Op.           | Columnas                                                                     | Por dónde pasa                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createVehicleFromForm` (el alta del cotizador; es lo que guarda un vehículo traído del scraper de Copart)                           | INSERT        | datos del lote y `created_by`; **no manda la fase**                          | PostgREST, RLS: nace sin fase                                                                                                                                                     |
| `updateVehicleFromForm`                                                                                                              | UPDATE        | 29 de datos del lote + `updated_by`; **no manda la fase**                    | PostgREST, `GRANT` por columna                                                                                                                                                    |
| `updateVehicleImages`                                                                                                                | UPDATE        | `image_url`…`image_url_5`, `updated_by`                                      | PostgREST, `GRANT` por columna                                                                                                                                                    |
| `writePublicPrice`, `recalculateAllUsaPublicPrices`                                                                                  | UPDATE        | `public_price_{from,to}_usd`, `_version_id`, `_blue`, `_official`, `_at`     | PostgREST, `GRANT` por columna (si la RLS da 0 filas, cae a la RPC de abajo)                                                                                                      |
| `change_vehicle_state`                                                                                                               | UPDATE        | `current_state_id`, `updated_by`                                             | `SECURITY DEFINER` (dueña `postgres`)                                                                                                                                             |
| `process_ended_auctions` (cron de fin de subasta)                                                                                    | UPDATE        | `current_state_id`, `auction_processed_at`, `updated_by`                     | `SECURITY DEFINER`; exige la arista y escribe su propio historial y auditoría                                                                                                     |
| `link_vehicle_to_lead`, `unlink_vehicle_from_lead`                                                                                   | UPDATE        | `current_lead_id`                                                            | `SECURITY DEFINER`                                                                                                                                                                |
| `trash_vehicles`, `trash_restore` (y `_trash_purge_one`, que borra)                                                                  | UPDATE/DELETE | `deleted_at`, `deleted_by`, `trash_batch_id`, `current_lead_id`, `updated_*` | `SECURITY DEFINER`                                                                                                                                                                |
| `set_vehicle_showcase`, `apply_vehicle_public_price` (la vitrina; la «conversión a venta» es de `office_vehicles`, no de `vehicles`) | UPDATE        | `is_public`, `public_highlight`, `public_price_*`, `updated_*`               | `SECURITY DEFINER`                                                                                                                                                                |
| Triggers `BEFORE`: marca/modelo, `public_slug`, `updated_at`                                                                         | `NEW.col :=`  | `brand`, `model`, `public_slug`, `updated_at`                                | No son sentencias: el privilegio de columna no se chequea                                                                                                                         |
| FK `ON DELETE SET NULL` (`port_id`, `public_price_version_id`)                                                                       | UPDATE        | esas dos                                                                     | Acciones referenciales: corren como dueño de la tabla                                                                                                                             |
| La seed (`supabase/seed/03_inventario.sql`), `e2e/fixtures/db.ts`, las sondas de `test/sql-parity/` y `scripts/verify-*.ts`          | INSERT/UPDATE | incluida `current_state_id`                                                  | `postgres`. Las sondas que actúan como `authenticated` (rbac-smoke, la matriz de transiciones) **posicionan al vehículo como `postgres` y recién después** hacen `set local role` |

Ningún escritor de `src/` manda `current_state_id` —ni siquiera con el mismo valor—, ninguna función `SECURITY DEFINER` depende de un
`GRANT`, y la seed y los fixtures siguen sin cambios. El «scraper» no escribe nada: `actions-copart.ts` sólo rellena el formulario del alta.

### Lo que se vio y no se tocó

- **`process_ended_auctions` sigue escribiendo la fase sin pasar por la RPC.** Es el cron de fin de subasta, no la API: exige que exista la
  arista desde la fase actual, escribe su historial y su auditoría. Es un escritor legítimo y distinto de H1; no se cambió.
- **`UPDATE` de las demás columnas por PATCH** (`deleted_at`, `created_by`, …) sigue como estaba (decisión 3).
- **Una columna nueva de `vehicles` y `gen:types`:** el `GRANT` no aparece en los tipos generados, así que el tipado no avisa; avisa el test, siempre que
  se haya corrido `pnpm gen:types` (el paso 1 de «Tras un cambio de schema»).
- H2–H14 de la auditoría no se tocaron.
- **`snapshot-freshness` también depende de la base limpia.** Es el único test de `pnpm test` que lee la base viva: tras la prueba por la API (cuatro
  vehículos de más) la sonda de la matriz de transiciones eligió otro «vehículo sonda» y dos celdas de «Grúa a patio USA → En patio/warehouse USA» cambiaron
  de mensaje. No es del cambio: con `supabase db reset` pasa. Mismo motivo por el que el snapshot y el baseline se miden antes de cualquier e2e.

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal); la migración 130 aplicada. `pnpm gen:types` no cambia ni un byte;
  `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings.
- **Tests:** `pnpm test` verde (5146 pasan sobre la base limpia; el único skip es el generador opt-in del golden de tarjetas). **Ningún test existente cambió.** Nuevo:
  `vehiculos/lib/vehicle-phase-writes.sql-parity.test.ts` (la columna no está en el `GRANT`, todo lo que `src/` escribe sigue estándolo, la política
  exige `IS NULL` y conserva sus tres condiciones). `test/sql-parity/manifest.ts` suma `vehicles` a los grants por columna y `vehicles: insertar` a las
  políticas; `pnpm gen:sql-snapshot` regenerado: su delta es el digest, la política y la lista de `vehicles`, y **ninguna sonda cambió**.
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de cualquier e2e: `baseline.csv` **idéntico** (`state_transition` sin una línea) y
  `baseline-policies.sql` con **una sola línea distinta: la política de INSERT**, que es el cambio declarado. Se regeneró y está en el historial de
  `docs/rbac/README.md`.
- **`pnpm verify:leaks`: 343 OK · 0 FAIL** (los 335 de antes y los 8 de F34: privilegios; a4 con y sin el mismo valor; que el vehículo siga en su
  fase y sin historial; x1; que nada naciera en una fase; el control del alta sin fase y la edición; y la RPC desde un vehículo sin fase). Se probó
  **rompiéndolo a propósito**: con el `GRANT UPDATE` de tabla repuesto falla en tres (el privilegio, a4 y el estado final); con la política sin el `IS NULL`
  falla en dos (x1 y que nada naciera en una fase); repuesta la migración, 343/0.
- **Por la API de verdad** (PostgREST, JWT reales de dueño, admin y el asesor que creó el vehículo; el asesor lo dio de alta por la API): `PATCH` de
  `current_state_id` (a4), el mismo con el valor actual (a4b) y `POST` de un vehículo con fase (x1) dan **HTTP 403 / `42501`** los tres, nueve de nueve;
  el alta sin fase (201, fase `null`) y el `PATCH` de color, foto y precio público (200, una fila) siguen pasando para los tres, y el vehículo queda en su
  fase y sin una fila de historial.
- **e2e: la suite completa, 217 de 217** (19,8 min, una sola corrida, sin fallos ni reintentos), sobre un `db reset` limpio con kong reiniciado. Ningún spec
  cambió y ninguno es nuevo: ninguna pantalla escribe `current_state_id` por fuera de la RPC, así que lo que la suite tiene que probar es que **nada de lo
  que hoy funciona por la UI se rompió**; el cierre mismo lo miden F34 y la prueba por la API. Un hueco que conviene tener a la vista: ningún spec maneja
  el formulario del alta ni el de edición del vehículo (el alta necesita el scraper de Copart o el formulario manual del cotizador), así que ese camino lo
  cubren las columnas exactas de `vehicle-phase-writes.sql-parity.test.ts`, los controles c1/c2 de la sonda y de F34, y la prueba por la API de arriba.
- Tras la suite: `supabase db reset` limpio, `rbac-smoke --check` (`baseline.csv` y `baseline-policies.sql` idénticos), y `pnpm gen:types` y
  `pnpm gen:sql-snapshot` **no cambian ni un byte** (md5 de `database.generated.ts`, `schema-snapshot.json`, `baseline.csv` y `baseline-policies.sql` iguales a los de antes de
  la suite); `verify:leaks` otra vez 343/0.

## 2026-10-04 — Las tres respuestas del dueño a la auditoría de coherencia

La auditoría de coherencia (`docs/auditoria-coherencia.md`, 2026-10-04) dejó abiertas tres preguntas que sólo el dueño podía contestar. Las contestó el mismo día. Esta entrada **anota lo que contestó**, para que nadie construya contra
una de ellas sin saberlo; sólo la segunda se construye en el mismo commit que la anota (H2, entrada de abajo). Lo que va bajo «Qué ata» es lectura de quien lo escribió, no palabras del dueño.

### 1. Embarques pasa a ser una vista sobre el transporte, como C4 y B8

`/logistica/embarques` (y su detalle) dejan de ser una entidad con sus propios datos de naviera, puertos y fechas para ser una **vista sobre el transporte**, como `/china/contenedores` (C4) y `/repuestos/contenedores` (B8): un grupo es
lo que comparten los vehículos que tienen el mismo dato de transporte, no una fila propia.

- **Qué ata.** Es el precedente que la auditoría cita en §2.4 para cada pantalla oculta («`/china/contenedores` (C4) y `/repuestos/contenedores` (B8) son **vistas sobre el transporte**, no entidades»). Cierra la discusión de H5 (dos fuentes de
  naviera, puertos y fechas: `shipments` y `vehicle_transport`): la fuente es `vehicle_transport`. **Nada nuevo debería escribir naviera, puertos ni fechas en `shipments`** mientras esto no se construya.
- **Qué NO se hizo.** Nada: ni H4, ni H5, ni H6, ni H7 se tocan en este commit. Es un paso propio. Cuál de las opciones de §2.4 (L-A, D-A…) lo materializa y qué pasa con lo que sólo vive en `shipments` (el prorrateo de flete, el documento
  común, `status` y `arrived_at`, la alerta `shipment_eta_due`) lo decide quien lo construya.

### 2. La permanencia: lo que la fase pide de forma bloqueante no se vacía desde la propia entidad

Es H2. En los tres flujos, mientras un vehículo, una unidad o un repuesto está en una fase, la base rechaza —con un mensaje que nombra la fase y el requisito— dejar vacío un dato que esa fase pide, o dejar por debajo de lo pedido un documento
que exige. Cambiar el valor sigue permitido; lo que «sólo avisa» no frena. **No se bloquea, porque queda «fuera de regla» (H3, el paso siguiente):** un documento rechazado en la revisión, un requisito agregado o vuelto bloqueante con gente
adentro, y el transporte heredado que vacía otro flujo (el vehículo de un repuesto que viaja con él). Las esperas tampoco: son de H10. Se construye en `20261004180000` (entrada de abajo).

### 3. Un interruptor por fase para asignar contenedor o embarque, en los tres flujos

Cada fase de cada flujo (USA, China y Repuestos) llevará un interruptor que diga si **en esa fase se puede asignar contenedor o embarque**. Es la respuesta a «hoy falta dónde **decirla**» de la auditoría (§1.b: «ningún flujo tiene, por fase, un
dato "acá se puede asignar contenedor" o "acá se puede estar en un embarque"»).

- **Qué ata.** Cierra la forma de H4 (`addVehicleToShipment` no mira la fase) y de H9 (el contenedor es texto libre y no mira la fase en ningún flujo): una vez que la fase lo diga, la base tiene qué hacer cumplir. Es una regla por fase y por
  flujo, de la familia de las reglas de F1 (`docs/flujos-por-origen.md` §4): encendida o apagada desde `/configuracion/flujos`, con su soporte por flujo.
- **Qué NO se hizo.** Nada: no existe el interruptor, ni su columna, ni su regla en la base. Es un paso propio. **Construido el 2026-10-05** (entrada «H9 de la auditoría de coherencia: en qué fases se puede asignar un contenedor», más abajo). H4 sigue pendiente del paso de Embarques.

## 2026-10-04 — H2 de la auditoría de coherencia: lo que la fase actual pide de forma bloqueante no se vacía

**Problema** (`docs/auditoria-coherencia.md`, H2; sondas a5, ea5, ra5 y x2). Un requisito era una **puerta de entrada**, no una condición de permanencia: `change_vehicle_state`, `change_china_unit_state` y `change_part_item_state` lo
evalúan sólo al **entrar** a la fase («rechazar un documento o vaciar un dato después no hace retroceder a nadie», comentario del cuerpo vigente), así que el dato se vaciaba después —un `UPDATE` a `NULL`, el `DELETE` de la fila de
transporte, un VIN en blanco, el contenedor entero de China, un documento borrado— y la entidad seguía en la fase y avanzaba. La decisión del dueño (entrada de arriba, #2): lo que la fase actual pide de forma bloqueante no se puede vaciar
desde la propia entidad.

**Medido, antes y después, con la misma sonda** (el arnés del anexo de la auditoría, dentro de `BEGIN … ROLLBACK`, como el dueño y como el admin; ahora es la sección F35 de `pnpm verify:leaks`):

| Camino                                                                                                   | Antes                     | Después                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a5 · USA: `UPDATE vehicle_transport SET carrier_company_id = NULL` (lo que hace «Editar» en blanco)      | PASA                      | `23514` «El vehículo «…» (lote …) está en «Embarcado (naviera)», que pide el dato Naviera: no se puede dejar vacío…»                                                                                                                                                                                    |
| a5 · USA: `DELETE` de la fila de transporte, el upsert con la naviera en blanco, el VIN en `NULL`/blanco | PASA                      | `23514`, los cuatro                                                                                                                                                                                                                                                                                     |
| ea5 · China: `UPDATE china_unit_transport SET destination_port_id = NULL` desde la ficha                 | PASA                      | `23514` nombrando la unidad (modelo y VIN), la fase y el dato                                                                                                                                                                                                                                           |
| ea5 · China: `set_china_container_transport` con `destination_port_id: null` en el contenedor entero     | PASA                      | `23514` nombrando la unidad que la fase obliga; **ninguna** unidad queda escrita                                                                                                                                                                                                                        |
| ra5 · Repuestos: vaciar el contenedor, la naviera o el proveedor propios del repuesto                    | PASA                      | `23514` nombrando el repuesto, la fase y los datos                                                                                                                                                                                                                                                      |
| ra5 · Repuestos: pasar «Viaja con el vehículo» cuando el vehículo no tiene el dato                       | PASA (transporte missing) | `23514`: es el propio repuesto el que lo vacía                                                                                                                                                                                                                                                          |
| x2 · borrar un documento que la fase exige (los tres flujos, por la RPC)                                 | PASA (0 documentos)       | `23514` «…que exige el documento DUI (quedaría en 0 de 1)…»                                                                                                                                                                                                                                             |
| x2 · USA: borrado físico, cambio de tipo, o los dos documentos de un solo `UPDATE`                       | PASA                      | `23514`                                                                                                                                                                                                                                                                                                 |
| **Lo que NO se rechaza** (controles de la misma sonda)                                                   | —                         | pasa: cambiar el valor, un requisito que sólo avisa, un dato que la fase no pide, un documento rechazado en la revisión, lo que ya estaba fuera de regla, el transporte heredado que vacía el vehículo, un repuesto en stock, el cambio de fase, la papelera, el `CASCADE` y el `SET NULL` de un puerto |

### Qué se cambió

`20261004180000_phase_requirements_permanence.sql` — aditiva (sin tabla, columna ni política nuevas), una sola transacción. **Las tres RPC de cambio de fase no se tocan** y los tres evaluadores de dato tampoco (un test lo fija):

1. **Un snapshot por flujo de «lo que la fase actual pide y hoy se cumple»** (`_vehicle_phase_kept`, `_china_unit_phase_kept`, `_part_item_phase_kept`): los requisitos bloqueantes de la fase actual —de dato, con **el mismo evaluador** que usa la RPC
   (`_vehicle_field_is_set`, `_china_unit_field_is_set`, `_part_item_field_is_set`: se llaman, no se reescriben—; y de documento, con la cuenta de la RPC— que se cumplen ahora.
2. **La cuenta de documentos es el CTE `doc_reqs` de la RPC, línea por línea** (`_vehicle_doc_requirement_counts`, `_china_unit_doc_requirement_counts`, `_part_item_doc_requirement_counts`). Como las RPC de cambio de fase no se pueden tocar para que la llamen, **la
   igualdad se fija con un test** que compara el texto de las dos (`configuracion/lib/phase-permanence.sql-parity.test.ts`; probado cambiando un `status = 'approved'` en una: falla).
3. **Triggers BEFORE/AFTER** que guardan el snapshot antes de la escritura (en una variable local a la transacción) y lo comparan después: si algo que se cumplía dejó de cumplirse, `23514` con el mensaje. Sobre `vehicle_transport` (`UPDATE` y
   `DELETE`), `vehicles` (sólo `vin` y `current_lead_id`: `UPDATE OF` + `WHEN`), `vehicle_documents` (`UPDATE` de lo que baja la cuenta y `DELETE`), `china_unit_transport`, `china_units` (sólo `vin`) y `part_items`.
4. **Los documentos de China y de Repuestos van por la RPC de borrado suave**, no por trigger: `delete_china_unit_document` y `delete_part_item_document` miden antes del `UPDATE` y comprueban después, con la misma comprobación que los triggers. Ver la decisión 5.
5. **Un mensaje único** (`_phase_keep_message`): «El vehículo «X» (lote N) está en «Fase», que pide el dato Naviera: no se puede dejar vacío mientras siga en esa fase. No se guardó el cambio. Cargá otro valor, o mové el vehículo de fase antes.»
   Con documentos: «…que exige el documento DUI (quedaría en 0 de 1): no se puede quitar… Subí el reemplazo y aprobalo antes de borrar este, o mové el vehículo de fase.» La unidad de China se nombra como en `set_china_container_transport` (C4): modelo y VIN.

### Decisiones

1. **Se rechaza lo que se cumplía y deja de cumplirse, no «lo que está vacío».** Una entidad que ya estaba fuera de regla —un requisito agregado o vuelto bloqueante con gente adentro (H3), un dato que nunca tuvo— se sigue editando: sólo se compara el
   antes con el después. Es lo que mantiene la regla segura en producción, donde hoy hay vehículos en fases sin los datos que piden.
2. **Mismo evaluador, no una copia** (lo pidió el dueño: «no pueden diferir»). Los datos los decide el evaluador de la RPC; los documentos, su cuenta con el texto de la RPC. La única diferencia, a propósito, es el piso: el trigger sólo mira que el
   requisito siga llegando a `min_files`. El tope (`max_files`) lo hace cumplir la RPC al entrar; subir un archivo de más no es «vaciar».
3. **El `status` de un documento no dispara nada.** Un documento rechazado en la revisión, o devuelto a «subido», queda fuera de regla (H3): la revisión es otro proceso y el dueño lo dejó afuera. Sí dispara el borrado suave, el borrado físico (USA), el
   cambio de tipo y de formato, y mover el archivo a otra entidad.
4. **Reemplazar un documento = subir el nuevo, aprobarlo, y recién ahí borrar el viejo.** Un archivo «subido» sin aprobar no cuenta (es la cuenta de la RPC), así que borrar el viejo antes de aprobar el nuevo se rechaza, con el mensaje que lo dice («Subí el
   reemplazo y aprobalo antes de borrar este»). Es una consecuencia de usar la cuenta de la RPC y no una cuenta propia; si el dueño quiere que «subido» cuente para la permanencia, es otra regla.
5. **Documentos de China y de Repuestos por la RPC y no por trigger.** Para esas dos tablas la RPC de borrado suave es la **única puerta**: el cliente sólo escribe `notes` y `status` (sin `GRANT` de `deleted_at`, `document_type_id` ni `mime_type`) y no hay
   política de `DELETE` (sus propios comentarios lo dicen: «Única puerta»). Un trigger sobre esas tablas no cubriría nada que la RPC no cubra, y sus tests de estructura (`china-documents.sql-parity.test.ts` y `part-item-documents.sql-parity.test.ts`) fijan la lista
   **exacta** de triggers de la tabla: agregarle dos los pone en rojo, y el criterio era que ningún test existente cambiara. Un test nuevo falla si alguien le da al cliente otra forma de bajar la cuenta (un `GRANT` de esas columnas, o una política de `DELETE`),
   y obliga a decidir entonces. `vehicle_documents` sí lleva trigger: su política de `DELETE` existe y el cliente puede cambiarle el tipo.
6. **Quedan afuera las escrituras que no son «desde la propia entidad».** Un `ON DELETE SET NULL` de una naviera o un puerto y el `CASCADE` de la purga o de la unidad corren **dentro de otro trigger** (`pg_trigger_depth() > 1`): ni el `BEFORE` ni el `AFTER`
   los miran. Sin esa guarda, borrar un puerto en uso por un vehículo de una fase que lo pide se rechazaría con un mensaje sobre un vehículo (se midió: la sonda lo detecta). Y una entidad en la papelera o ya borrada no tiene fase que mantener (el snapshot da
   `NULL`): la papelera le corta el cliente, la purga le borra el transporte y la regla no se opone.
7. **Cambiar de fase no es vaciar.** Si la fase cambió entre el antes y el después no hay nada que comparar: entrar a una fase es de la RPC. (`change_part_item_state` y `change_china_unit_state` hacen `UPDATE` de la fila y dispararían el trigger de `part_items`
   y de `china_units`.)
8. **Un repuesto en stock (`surplus_at`) está fuera del flujo** —como lo trata la espera, que se apaga al pasarlo a stock—: no tiene fase que mantener. Sin esto, sacar un repuesto del stock a una venta suelta (que le cambia el proyecto y con él el transporte heredado)
   se rechazaría.
9. **Los requisitos `project.*` de un repuesto no se evalúan** (`project.vehicle_arrived` y `project.client_paid`): no son datos del repuesto sino hechos de otras tablas (la llegada del vehículo, los pagos del cliente). Los `item.*` sí, todos. Un test fija que los campos
   del drawer sean exactamente las claves `item.*` del catálogo, para que una clave nueva obligue a decidir su campo.
10. **El transporte heredado que vacía otro flujo no se bloquea** (lo pidió el dueño): vaciar el transporte **del vehículo** del que depende un repuesto que viaja con él se evalúa contra la fase **del vehículo**; el repuesto queda «fuera de regla»
    (`part_item_transport.source` = `usa` con la naviera en `NULL`) y se sigue editando. Lo que sí se rechaza es que el propio repuesto lo vacíe: pasar «Viaja con el vehículo» cuando el vehículo no tiene el dato (el caso que pidió el dueño).
11. **Sin excepción por rol.** Ni el dueño ni el admin pueden vaciar lo que la fase pide: es la decisión («la base rechaza»). Para sacarlo hay que mover la entidad de fase primero.
12. **En la pantalla, el rechazo se lee entero y el aviso sale de los requisitos de la fase.** Todos los puntos donde se vacía muestran el mensaje de la base tal cual (`toastError`: la duración crece con el largo, hasta 15 s, porque 4 s no alcanzan para dos renglones; un
    mensaje corto se muestra igual que antes). Y junto al campo que la fase pide **y que hoy tiene valor** sale «Lo pide la fase «X»: no se puede dejar vacío.» —en la tarjeta «Transporte» de USA y de China, en los datos de la unidad (VIN) y en el drawer del
    repuesto—, calculado con las **filas de requisitos de la fase actual** (`vehicle_state_requirements`, `china_unit_state_requirements` en lo que la ficha ya traía, `part_state_requirements` por una lectura nueva), no con una copia. La hoja de contenedores de
    China no avisa por unidad (no carga las fases de todas): dice en general que si la fase de alguna unidad pide un dato el cambio entero se rechaza nombrando la unidad.

**Lo que la auditoría decía y el pedido contradecía (resuelto, anotado).** La auditoría describe ra5 como «se borra el transporte del vehículo (`logistics.transport.write`) → PASA, el repuesto sigue en su fase con transporte `missing`», es decir, **exactamente** el
transporte heredado que el pedido manda **no** bloquear. Se resolvió así: ra5 se rehízo en dos mitades en F35 —**ra5 propio** (el repuesto vacía lo suyo, o pasa «Viaja con el vehículo» sin dato en el vehículo: ahora rechaza) y **ra5 heredado** (el vehículo vacía
su transporte: sigue pasando y deja al repuesto fuera de regla, como pidió el dueño)—. Con esa lectura las dos instrucciones se cumplen. Si el dueño quería que el heredado también frene, es otra regla y toca otra tabla (la del vehículo, ya cubierta por a5 cuando el
vehículo está en una fase que pide el dato).

### Inventario de lo que escribe lo que la regla mira (src, SQL, seed y fixtures)

| Escritor                                                                                                                                                                                                                                                         | Pasa por la regla?                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `upsertVehicleTransport` (tarjeta «Transporte» USA), `upsertChinaUnitTransport`, `saveChinaContainerTransport` (RPC), `updatePartItemField`, `setPartItemTransportFollows`, `saveChinaUnitData` (VIN), la edición del vehículo (VIN), `unlink_vehicle_from_lead` | **Sí**: el trigger de su tabla. Todas devuelven `error.message` tal cual                                                                                 |
| `delete_vehicle_document`, `delete_china_unit_document`, `delete_part_item_document`                                                                                                                                                                             | **Sí**: el trigger de `vehicle_documents`, y en China y Repuestos la comprobación de la RPC                                                              |
| `change_vehicle_state`, `change_china_unit_state(s)`, `change_part_item_state(s)`, `process_ended_auctions`                                                                                                                                                      | No: cambian de fase (la regla compara dentro de la misma fase)                                                                                           |
| `trash_vehicles`, `trash_restore`, `_trash_purge_one`, el `CASCADE` de `delete_china_unit` y de `vehicles`                                                                                                                                                       | No: el vehículo no está vivo, o corre dentro de otro trigger                                                                                             |
| `mark_part_item_surplus`, `move_part_item_to_project`                                                                                                                                                                                                            | No: un repuesto en stock está fuera del flujo (y el segundo lo saca de ahí)                                                                              |
| `ON DELETE SET NULL` de contactos y puertos hacia el transporte                                                                                                                                                                                                  | No: corren dentro de otro trigger                                                                                                                        |
| La seed, `e2e/fixtures/db.ts` (cada limpieza) y las sondas que posicionan como `postgres`                                                                                                                                                                        | No cambian: sólo insertan, borran por `CASCADE` o borran documentos de China y de Repuestos (sin trigger). La seed corre entera tras `supabase db reset` |

### Lo que se vio y no se tocó

- **H3–H15 no se tocaron.** H3 es el paso siguiente: la lista «fuera de regla» (quiénes están en una fase sin cumplir lo que pide) **no se construyó**; esta regla sólo hace que nadie salga de la regla por su cuenta.
- **El `rls_sweep` de `rbac-smoke` ya no puede borrar todos los documentos de vehículos.** Su `DELETE FROM vehicle_documents` (como dueño y como admin) ahora da `23514` porque la seed tiene vehículos en fases que exigen documentos: son las **dos únicas líneas** que cambiaron
  en `baseline.csv` (`state_transition` sin una línea de diferencia, `baseline-policies.sql` idéntico). Es la consecuencia directa de la regla, no un hueco: se regeneró y está en el historial de `docs/rbac/README.md`.
- **El aviso previo no está en la hoja de contenedores de China ni en el borrado de documentos.** En la hoja porque no carga la fase de cada unidad (dice en general que la regla existe y el rechazo nombra la unidad); en el borrado porque el diálogo de confirmación no
  conoce los requisitos, y el rechazo —con el nombre del documento y la cuenta— es legible.
- **`scraped-vehicle-modal` (el alta/edición del vehículo) mostraba el error truncado a una línea** (`truncate`): con este mensaje se habría cortado. Se le sacó el `truncate` y se le puso `role="alert"`; es el único cambio de esa pantalla.
- **Los toasts duran 4 s** (`<Toaster>` sin opciones): por eso `toastError`. No se cambió el valor global.
- **Una columna nueva que lee un evaluador de dato:** `part_items` no lleva lista `UPDATE OF` (se decide por el resultado del evaluador); `vehicles` y `china_units` sí, y un test compara la lista con las columnas que el evaluador lee de esas tablas.

### El test existente que cambió

`e2e/china-documentos.spec.ts`, el test «BL (sólo PDF)…», paso 7. Mueve la unidad a una fase que exige un PDF aprobado y **después borra ese único PDF** esperando que se borre («Borrar es suave…»). Es exactamente lo que el dueño decidió prohibir: con H2 la base lo
rechaza («quedaría en 0 de 1»). Ningún diseño lo evita —no es un efecto colateral sino la regla—, así que el test afirmaba lo contrario de la decisión y había que cambiarlo, no la regla. **Qué cambió, sin tocar el fixture:**

1. **Paso 7, el rechazo:** «Borrar sample.pdf» con la unidad **en** la fase que exige el BL: el mensaje de la base se lee en pantalla (el documento, la fase, «quedaría en 0 de 1») y el documento sigue ahí, aprobado, vivo y con su objeto.
2. **Paso 8, salir de la regla:** la unidad se mueve por la pantalla a la fase final del fixture (`boat → end` está en el grafo y `end` no pide el BL), así que no hizo falta pasar el requisito a «sólo avisa».
3. **Paso 9, el borrado suave:** recién ahí se borra, con las aserciones de siempre, tal cual: la fila queda con `deleted: true`, el **objeto** de Storage queda y `storage_object_refcount` lo cuenta.

El resto del test (armar el requisito desde la pantalla, anticiparlo en la ficha, rechazar una imagen, subir sin revisar, aprobar, mover, abrir el archivo) no se tocó.

**Reemplazar un documento exigido obliga a aprobar el nuevo antes de borrar el viejo** (decisión 4): un archivo «subido» sin aprobar no cuenta, así que subir el nuevo y borrar el viejo de inmediato se rechaza; el camino es subir, aprobar y recién entonces borrar. Lo mide la sonda F35
(«reemplazar subiendo el nuevo SIN aprobarlo… se rechaza» y «con el nuevo ya aprobado, borrar el viejo pasa») y lo dice el propio mensaje («Subí el reemplazo y aprobalo antes de borrar este»).

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal): la migración 131 y la seed aplicadas sin tocar la seed. `pnpm gen:types` y `pnpm gen:sql-snapshot` regenerados (el delta del snapshot es lo agregado y el digest);
  `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `prettier --check` limpio sobre lo tocado.
- **Tests:** `pnpm test` verde (**5212**, +66 sobre los 5146 de H1; el único skip es el generador opt-in del golden de tarjetas). **Ningún test unitario ni de `sql-parity` existente cambió** (sí uno e2e: ver «El test existente que cambió»). Nuevos: `configuracion/lib/phase-permanence.sql-parity.test.ts` (37: la cuenta de documentos
  textual contra las tres RPC —probado cambiando un `status` en una—, el evaluador llamado una sola vez, los triggers y sus eventos, que `status` no dispara, las listas `UPDATE OF`, que el DELETE sin trigger es el que la API no puede hacer, la
  puerta única de los documentos de China y Repuestos, y que todo esté cerrado a `anon`), `src/lib/phase-lock.test.ts`, `src/lib/toast-error.test.ts`, `china/lib/unit-phase-lock.test.ts`, `repuestos/lib/item-phase-lock.test.ts` (con la paridad de claves
  contra el catálogo) y `logistica/components/vehicle-transport-phase-lock.test.tsx`. `test/sql-parity/manifest.ts` suma las funciones y los triggers, y `trash-readers.ts` clasifica `_vehicle_phase_kept` y `_vehicle_phase_keep_check` como `filtra` (la
  clasificación que ese test pide a propósito para toda `DEFINER` nueva que lee vehículos).
- **`pnpm verify:leaks`: 414 OK · 0 FAIL** (los 343 de antes y los 71 de F35: a5, ea5, ra5 y x2 para el dueño y el admin, más los controles de lo que no tiene que frenar). Se probó **rompiéndolo a propósito**: sin los triggers de USA 27 fallan, sin el de
  `china_unit_transport` 5, sin el de `part_items` 8, con el merge de snapshots sin unión 3, y con la guarda de profundidad quitada el `SET NULL` de un puerto en uso se rechaza (lo detecta).
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de cualquier e2e: `baseline-policies.sql` idéntico y `baseline.csv` con **dos líneas** distintas (el barrido `DELETE FROM vehicle_documents` del dueño y del admin, ver «Lo que se vio»); `state_transition`
  sin una línea de diferencia. Regenerado y anotado en el historial de `docs/rbac/README.md`.
- **e2e: la suite completa, 221 de 221** (20,3 min, una sola corrida, sin reintentos; los 217 de D1/H1 más los 4 de `fases-permanencia.spec.ts`), sobre un `db reset` limpio con kong reiniciado. Nuevo: `e2e/fases-permanencia.spec.ts` (4 tests): el aviso junto al campo y el rechazo legible en la tarjeta «Transporte» de USA, en el drawer del repuesto, en el borrado de un documento y en la hoja de contenedores de China, con la base sin cambios.
  Cambió uno existente (`china-documentos.spec.ts`, paso 7: ver abajo); los demás pasan sin tocarse.

## 2026-10-05 — H3 de la auditoría de coherencia: quiénes están «fuera de regla»

**Problema** (`docs/auditoria-coherencia.md`, H3; sondas a1/a6, ea1/ea6 y ra1/ra6). Después de H2 nadie sale de la regla por su cuenta, pero se sigue llegando a ella por los caminos que el dueño dejó abiertos a propósito: un requisito agregado o vuelto bloqueante con
gente adentro, un documento rechazado en la revisión y el transporte heredado que vacía otro flujo (el vehículo de un repuesto que viaja con él). Ninguna vista decía **quiénes**: el inspector avisaba «Los que ya están adentro no se tocan» y «Hoy hay N adentro», y nada más.
Esta entrada es el paso que el dueño llamó «fuera de regla»: se ve, no se corrige.

**Qué es «fuera de regla».** Una entidad parada en una fase que no cumple lo que ésta pide de forma **bloqueante** (un dato o un documento), evaluado **con el mismo evaluador que la RPC de cambio de fase**: quien figura fuera de regla en P es quien `change_vehicle_state`,
`change_china_unit_state` o `change_part_item_state` no dejaría entrar a P por requisitos. Con las **mismas exclusiones que H2**, que son las que hacen que ese «exactamente» sea verdad: las **esperas** (son de H10), un repuesto **en stock** (`surplus_at`), los requisitos
**`project.*`** de un repuesto (hechos de otras tablas, no datos del repuesto) y un vehículo **en la papelera**. No se saca a nadie de la fase y no se frena nada.

**Medido, contra la RPC de verdad** (`test/sql-parity/phase-out-of-rule-probe.ts`, corrida por `pnpm gen:sql-snapshot` y fijada por `configuracion/lib/phase-out-of-rule.sql-parity.test.ts`). Por cada flujo y por cada uno de **18 casos** se lee el lector con la entidad parada en P, se la devuelve
a un origen R y se llama a la RPC hacia P: figura en la lista ⇔ la RPC rechaza, y el mensaje de la RPC es **byte a byte** el que arman las dos listas del lector (`Faltan documentos obligatorios para "P": …. Faltan datos obligatorios: …`). Los 18 casos coinciden en USA, China y Repuestos:
todo cumplido; un dato vacío, en blanco o nulo; un documento ausente, sin aprobar, **rechazado**, borrado, por debajo del mínimo, **por encima del tope** y en un formato que no es (y uno sin formato, que cuenta); dos documentos en orden; dato y documento a la vez; un requisito que sólo avisa; una fase sin requisitos.
Aparte, lo que la RPC rechaza y el lector **no** muestra (`exclusions`): el vehículo en la papelera («Vehículo no encontrado»), el repuesto en stock, el `project.client_paid` (la RPC lo nombra, el lector sólo ve el `item.*` de al lado) y una espera bloqueante («Faltan esperas obligatorias»).

### Qué se cambió

`20261005100000_phase_out_of_rule.sql` — aditiva (sin tabla, columna, política ni trigger), una sola transacción, **16 funciones**. Las tres RPC de cambio de fase, los tres evaluadores de dato y la regla de H2 **no se tocan** (un test lo fija):

1. **El criterio de falta de un documento** (`_doc_requirement_shortfall`): el `WHERE` y el `CASE` de las tres RPC —menos de `min_files` **o más de `max_files`**, con el detalle «(1 de 2)», «(sólo application/pdf)», «(hay 3, máx. 2)»—, **textual** (un test compara los textos).
2. **Por flujo**, tres internas (sin `EXECUTE` para `authenticated`): `_*_doc_matching_count` (la expresión `count(...) filter (...)` del CTE `doc_reqs`, para evaluar un requisito que todavía no existe; textual contra la cuenta de H2 y la RPC), `_*_out_of_rule_missing` (lo que le falta a la entidad: **llama a
   `_*_field_is_set` y a la cuenta de H2**, no los reescribe) y `_*_requirement_unmet` (¿no cumpliría este requisito, existente o candidato?).
3. **Los lectores** (`SECURITY DEFINER`, `authenticated`, nunca `anon`): `vehicle_out_of_rule`, `china_unit_out_of_rule` y `part_item_out_of_rule` (por fase o por ids, con `p_limit` **por fase** y `total` de la fase entera) y `vehicle_requirement_impact`, `china_unit_requirement_impact` y
   `part_item_requirement_impact` («de los que ves en la fase, cuántos NO cumplirían este requisito»).
4. **La pantalla** (ver abajo): el bloque «Fuera de regla» del inspector, el número en el aviso de volver bloqueante / agregar / cambiar la forma de un requisito, y el aviso de la ficha de cada entidad.

### Decisiones

1. **Se calcula, no se guarda.** No hay lista persistida ni columna «fuera_de_regla»: cada lectura evalúa con lo que hay en ese momento. Una lista guardada se pudre (el dato se carga, el requisito cambia) y sería una segunda fuente.
2. **Mismo evaluador, no una copia** (lo pidió el dueño). Los datos los decide `_*_field_is_set`, contra el mismo catálogo de claves que la RPC (una clave que ya no está en él no bloquea); los documentos, la cuenta de H2 y `_doc_requirement_shortfall`. La sonda lo mide contra la RPC; los textos, un test.
3. **El tope cuenta.** La RPC rechaza al que tiene **más** archivos que `max_files`, así que el lector lo lista (con «hay 3, máx. 2» y «sobran archivos, dejá sólo los que pide la fase»). H2 no lo frena al subir un archivo de más (no es «vaciar»): es otra forma de quedar fuera de regla, igual que **cambiarle la forma** a un requisito
   (más archivos, otro formato, un tope menor). No estaban en la lista del dueño; salen de «mismo evaluador que la RPC» y el aviso previo los cubre.
4. **Quién lo ve: lo que ve quien mira, y nada más** (lo pidió el dueño: «ni cuenta ni nombra entidades que esa persona no ve, ni sirve de oráculo»). Los lectores son `DEFINER` —los evaluadores de dato no los puede llamar `authenticated`: un `_x_field_is_set` suelto **sí** sería un oráculo—, así que la
   vista de quien mira se **repite a mano**, con el gate de la tabla de la que sale cada dato: **USA, por vehículo, `can_access_vehicle_logistics`** (es la política de lectura de `vehicle_transport` y de `vehicle_documents`: sin ella no puede leer lo que el evaluador mira, y «le falta el contrato» sería
   falso o un dato ajeno); **China, `china.unit.read`** (la de `china_units`, su transporte y sus documentos; `parts.project.read` sola lee unidades vinculadas pero **no** sus documentos, así que no alcanza); **Repuestos, `parts.project.read`**. Sin el gate: ninguna fila (el «cuántos quedarían», 0 de 0), **también pidiendo
   las entidades por id**. Devuelven el nombre que esa persona ya ve y las etiquetas del catálogo, **nunca el valor** de un dato. Un test fija que el gate de cada lector es la política de lectura de las tablas que evalúa (si la política cambia, el lector tiene que decidir) y `pnpm verify:leaks` **F36** lo mide con roles
   (dueño, admin, un asesor que registró un vehículo, uno sin acceso, y roles aditivos con sólo `parts.project.read` o sólo `china.unit.read`).
5. **El conteo de «están acá ahora» es otro lector** y sigue como estaba: `china_flow_counts` y `part_flow_counts` devuelven **agregados** con gate «`flows.x.write` o `x.read`» (decisión de C3/B4a: quien sólo configura no lee unidades pero no tiene que ver ceros falsos). Por eso una persona que sólo configura China puede ver «5 unidades están acá» y
   **ningún nombre** en «Fuera de regla»: el bloque nunca cuenta lo que esa persona no ve. No se tocó ese conteo.
6. **El inspector** (`OutOfRuleSection`, entre «están acá ahora» y «Qué pide para entrar»): «3 vehículos fuera de regla», un enlace a la ficha de cada uno y `Falta: Naviera, DUI (0 de 1)`, hasta **25 por fase** y «y N más». Una sola llamada por pestaña, con la página (`queries/flujos-out-of-rule.ts`); **un error lanza**, no cae a «nadie» (un cero porque
   la lectura falló se leería como «todos cumplen»). Sin nadie fuera de regla no se monta; la lista no dice «todos cumplen» porque quien mira puede no verlos a todos.
7. **El aviso previo cuenta cuántos quedarían** (`*_requirement_impact`, la server action `previewRequirementImpact` con `bind` por flujo, `onPreviewImpact` en `FlujosActions`) en **tres** lugares: el confirm de «Hacer que bloquee» (con la forma guardada del requisito), el formulario de alta («Si después lo hacés bloquear: 3 de los 5 …»,
   porque el alta nace «sólo avisa» y la pantalla no ofrece darla de alta bloqueante) y el cambio de forma de un documento que **ya bloquea** (confirma sólo si alguien queda afuera; un documento que sólo avisa no pregunta). La frase concuerda en género y número con el flujo («1 de las 5 unidades … no lo cumple»). Sin número —la pantalla no lo ofrece, la
   base falla, o no hay nadie adentro— el aviso es el de siempre, sin inventar. Una espera no cuenta (H10).
8. **La ficha dice qué le falta, en el lenguaje de «Para pasar a…»** (`PhaseOutOfRuleNotice`, `src/components/ui`, la comparten las tres): «Fuera de regla en «Embarcado» / Para cumplir «Embarcado» falta Naviera y DUI (0 de 1)», y cómo se arregla cada cosa («falta, cargalo», «falta, subilo y aprobalo en Documentos», «sobran archivos»). Dice que sigue en la fase
   y se edita con normalidad. USA: `/vehiculos/usa/[id]` (columna lateral) y `/logistica/vehiculo/[id]` (junto a la tarjeta de decisión); China: la ficha de la unidad; Repuestos: el drawer del repuesto. Lo lee la misma RPC (`getVehicleOutOfRule`, `getUnitOutOfRule`, `getItemsOutOfRule` acotado a los ids del proyecto), no una copia en TypeScript.
9. **Lo sembrado que quede fuera de regla se lista, no se corrige** (la seed no cambia): el seed local trae **21 vehículos USA** sin el documento que su fase exige (en cinco fases), y la pantalla los muestra. Por eso los e2e miran sólo sus propias fases.

### Lo que se vio y no se tocó

- **«Revisar»** (`flow-model.ts`, los chequeos de la pantalla): la auditoría anotaba que no tiene un chequeo de esto. No se pidió —el dueño pidió dos lugares, el inspector y la ficha— y no se agregó. Es un paso posible: «la fase X tiene N entidades fuera de regla».
- **H4–H15 no se tocaron.** Tampoco la regla de H2 ni las tres RPC de cambio de fase.
- **El costo del lector** es una pasada por entidad (unas consultas chicas por vehículo, sólo en las fases que tienen algún requisito bloqueante de dato o de documento): con la cardinalidad de hoy no se nota; si el inventario crece al orden de decenas de miles, la lectura eager de la pestaña habrá que mirarla. No se midió a esa escala.
- **El conteo «están acá ahora»** de China y Repuestos puede contar más que lo que el bloque lista (decisión #5).

### El test existente que cambió

Ninguno. Los tests de pantalla, de `sql-parity` y de e2e existentes pasan sin tocarse (`FlujosData.outOfRule`, `ProjectDetail.outOfRuleByItem` y las props nuevas son **opcionales**). Lo que sí se tocó fuera de un test, y está a la vista: `test/sql-parity/manifest.ts` (las 16 funciones y las dos políticas de lectura de USA que el lector repite),
`test/sql-parity/trash-readers.ts` (`vehicle_out_of_rule` y `vehicle_requirement_impact` como `filtra`: la clasificación que ese test pide a propósito para toda `DEFINER` nueva que lee vehículos) y `test/sql-parity/build-snapshot.ts`/`catalog.ts` (la sonda nueva).

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal): la migración 132 y la seed aplicadas sin tocar la seed. `pnpm gen:types` y `pnpm gen:sql-snapshot` regenerados y, sobre ese reset limpio, **sin un byte de diferencia**; `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `prettier --check` limpio sobre lo tocado.
- **Tests:** `pnpm test` verde (**5304**, +92 sobre los 5212 de H2; el único skip es el generador opt-in del golden de tarjetas). Nuevos: `configuracion/lib/phase-out-of-rule.sql-parity.test.ts` (46: el `WHERE` y el `CASE` de la falta contra las tres RPC, la cuenta por tipo contra la de H2 y la RPC, el tope, el evaluador llamado una sola vez, el gate de cada lector
  contra la política de lectura, las exclusiones, que no devuelven valores, el ACL y **la conducta contra la RPC de la sonda**), `src/lib/phase-out-of-rule.test.ts`, `configuracion/lib/phase-out-of-rule.test.ts`, `components/ui/phase-out-of-rule-notice.test.tsx` y `configuracion/components/flujos/flujos-screen-fuera-de-regla.test.tsx` (14: el bloque del inspector, el confirm con el número, el alta, el cambio de forma).
- **Se probó rompiéndolo a propósito:** con el tope contando `>=` la sonda falla en `documento-en-el-tope` en los tres flujos; sin el gate por vehículo del lector de USA, F36 da 4 FAIL (el asesor sin acceso lo ve, también por id).
- **`pnpm verify:leaks`: 440 OK · 0 FAIL** (los 414 de antes y los 26 de **F36**: lo que ve cada actor, por id, la papelera, el stock y los `project.*`, que no devuelve valores, y que ni `anon` ni nadie llama a un evaluador interno).
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de cualquier e2e: `baseline.csv` y `baseline-policies.sql` **idénticos** (sin política, tabla ni clave nuevas); `state_transition` sin una línea de diferencia. Anotado en el historial de `docs/rbac/README.md`.
- **e2e: la suite completa, 224 de 224** (21,1 min, una sola corrida, sin reintentos; los 221 de H2 más los 3 de `fuera-de-regla.spec.ts`), sobre un `db reset` limpio con kong reiniciado. Después de esa corrida se hizo un cambio de redacción de una línea (la frase del confirm de «cambiar la forma» empieza en minúscula tras «Con este formato,»; tiene su test unitario) y se volvieron a correr los specs `flujos-*` y `fuera-de-regla` sobre el estado final. Nuevo: `e2e/fuera-de-regla.spec.ts` (3 tests): por cada una de las tres causas, aparece y **desaparece** en el inspector y en la ficha —USA: volver bloqueante la naviera desde la pantalla y cargarla;
  China: rechazar y volver a aprobar el BL; Repuestos: vaciar y volver a cargar la naviera del vehículo desde su ficha—. Ningún test existente cambió.

## 2026-10-05 — H15 de la auditoría de coherencia: la identidad, la papelera, la subasta, el lead y la vitrina de un vehículo USA no se escriben por la API

**Problema** (`docs/auditoria-coherencia.md`, H15; lo encontró H1). Al cerrar H1 `vehicles` quedó con `UPDATE` por columna **sacándole sólo `current_state_id`**: el resto siguió como estaba, y el `INSERT`
seguía con el privilegio de tabla. A quien ya podía editar la fila —el dueño, el admin y el asesor que la creó— la API le dejaba: mandar un vehículo a la papelera sin `trash_vehicles` (`deleted_at` + `trash_batch_id`
juntos pasan el CHECK `vehicles_trash_pair_chk`; sin lote propio, sin hijos, sin el aviso de repuestos en curso), reasignarlo (`created_by`: el dueño y el admin; la política lo deja pasar), mover la clave primaria
(`id`; las rutas de Storage cuelgan de ella), publicarlo o fijar su precio base sin la clave `vehicles.showcase.write`, elegir a qué fase lo mueve el cron de subasta, o vincularlo a un lead sin `link_vehicle_to_lead`.
Y un `INSERT` podía nacer ya borrado, con vitrina, con lead o con la subasta procesada. **Ningún código de `src/` lo hace**: el hueco era de la base.

### Quién escribe cada columna, medido

Se buscó en el catálogo vivo (el cuerpo de **todas** las funciones de `public`, con y sin comillas; triggers; reglas), en `src/` (todo `.from('vehicles')` y las RPC), en `supabase/functions`, en la seed, en `e2e/fixtures/db.ts`,
en `scripts/` y en `test/sql-parity/`. Se amplía la tabla de H1 (entrada del 2026-10-04). Las **nueve** funciones que escriben `vehicles` son `SECURITY DEFINER` de `postgres` —ninguna es `INVOKER`—: no pasan por el `GRANT`
ni por la RLS, así que **ninguna RPC de la papelera dependía de él y no hubo que cambiarle el modo a ninguna**.

| Columna                                                                  | Escritor legítimo                                                                                      | Cerrada por UPDATE | Cerrada al nacer (INSERT)   |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ | ------------------ | --------------------------- |
| `id`                                                                     | nadie: `uuid_generate_v4()`; el alta (`createVehicleFromForm`) **no lo manda**                         | sí                 | sí                          |
| `created_by`                                                             | sólo el alta (INSERT, `created_by: user.id`; la política exige `= auth.uid()`). Nada lo cambia después | sí                 | **no**: la política lo rige |
| `deleted_at`, `deleted_by`, `trash_batch_id`                             | la papelera: `trash_vehicles`, `trash_restore`, `_trash_purge_one`                                     | sí                 | sí                          |
| `current_lead_id`                                                        | `link_vehicle_to_lead`, `unlink_vehicle_from_lead`, `trash_vehicles`, `trash_restore`                  | sí                 | sí                          |
| `auction_processed_at`                                                   | `process_ended_auctions`                                                                               | sí                 | sí                          |
| `auction_auto_state_id`                                                  | **nadie la escribe**; la leen `process_ended_auctions` (a qué fase mueve) y `delete_vehicle_state`     | sí                 | sí                          |
| `is_public`, `public_highlight`, `public_price_usd`, `public_price_note` | `set_vehicle_showcase` (exige `vehicles.showcase.write`)                                               | sí                 | sí                          |
| `public_slug`                                                            | el trigger `vehicles_set_public_slug` (`NEW.public_slug :=`, no pasa por privilegios de columna)       | sí                 | sí                          |

### Qué se cambió

`20261005110000_vehicles_identity_and_trash_columns_closed.sql` — aditiva (sin tabla, función, política ni columna nuevas), una sola transacción, **ninguna función ni política tocadas**:

1. **UPDATE.** `REVOKE UPDATE (…)` de las trece columnas a `authenticated`. El mecanismo es el de H1: lo único que cierra un `UPDATE` es el privilegio de columna (la política no ve `OLD`). Un `UPDATE` que nombra una
   de ellas da `42501` aunque le ponga el mismo valor. Quedan 49 columnas con `UPDATE` (63 − 13 − `current_state_id`).
2. **INSERT.** `REVOKE INSERT` de tabla y `GRANT INSERT` por columna: las 51 que no son las doce que no se escriben al nacer (las trece menos `created_by`). Nacen con su `DEFAULT` o `NULL` (`is_public` nace en `true`, como
   siempre). `current_state_id` queda en la lista: la política de H1 (`current_state_id IS NULL`) sigue rigiéndola, idéntica.

### Decisiones

1. **`deleted_*` y `trash_batch_id` se cierran por privilegio de INSERT, no con un `IS NULL` en la política.** Se pidió «que nazcan vacías, como `current_state_id` en H1»; el resultado es el mismo (nacen vacías) y es más estricto
   (nombrarlas, aun con `NULL`, da `42501`). Y es el único mecanismo que cierra también `id`: una política ve la fila ya completa y no distingue lo escrito de lo que dejó el `DEFAULT`.
2. **`trash_batch_id` entra aunque el título de H15 dice `deleted_*`.** La evidencia de H15 (el `GRANT` que trae «id, created_by, deleted_at, deleted_by, trash_batch_id») la nombra, y no se puede dejar afuera: `deleted_at` sola
   no entra (el CHECK la ata a `trash_batch_id`), pero con las dos juntas sí. Cerrar `deleted_*` sin ella cerraba a medias.
3. **`created_by`: nadie lo cambia después del alta**, así que se cierra el `UPDATE`. Si algún día hace falta «reasignar un vehículo», es una RPC con su regla, no un `PATCH`.
4. **Se cierran las columnas que, escritas por PATCH, se saltean una regla de la app y cuyos escritores son todos `DEFINER` o un trigger:** la subasta, el lead y la vitrina (con su precio base). La vitrina y el precio por sus
   RPC siguen igual; el precio recalculado por PATCH sigue abierto (H16, abajo).
5. **Lo que se paga, como en H1:** una columna nueva de `vehicles` no es editable ni insertable por la API hasta que se le da su `GRANT`. `vehicle-phase-writes.sql-parity.test.ts` nombra la lista exacta de las dos
   (`CLOSED_BY_UPDATE`, con el motivo de cada una, y `CLOSED_BY_INSERT`) y compara contra las columnas de los tipos generados.
6. **El snapshot guarda también los `GRANT INSERT` por columna** (`columnInsertGrants`, del manifiesto `MANIFEST_COLUMN_INSERT_GRANTS = ['vehicles']`): sin eso el cierre del INSERT sólo lo medía la base viva.

### Las columnas que ningún escritor del cliente toca y **no** se cerraron

Se revisó cada una; ninguna saltea una regla de la app. Quedan abiertas a propósito (cerrarlas es otra decisión):

| Columna                                                     | Por qué no                                                                                                                                                                                     |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `created_at`                                                | Nadie la escribe. Es una marca de auditoría, no una regla: un `PATCH` la «backdatea» y no cambia lo que la app permite                                                                         |
| `updated_at`                                                | La sella el trigger `set_updated_at` en cada `UPDATE`: lo que mande el cliente lo pisa                                                                                                         |
| `port_id`                                                   | Nadie la escribe (FK `ON DELETE SET NULL`); ninguna función ni trigger valida quién ni qué puerto. No hay regla que se salte                                                                   |
| `auction_instant_utc`, `auction_end_utc`, `last_scraped_at` | Sin escritor ni regla que las lea (sólo `search_quote_vehicles` muestra `auction_end_utc`; el cron usa `auction_end_at`). Columnas heredadas del scraper                                       |
| `brand`, `model`                                            | Las deriva el trigger de `name` **sólo si nadie las escribió** («una corrección a mano manda sobre la heurística», su propio comentario): escribirlas es un uso previsto, no una regla saltada |

Además, **`updated_by`** (sellado de auditoría: lo escribe el cliente en la edición y las fotos, y los `DEFINER` con `auth.uid()`) podría cerrarse más adelante; por eso los controles usan `color`, un dato de negocio que el
formulario siempre escribe, y no `updated_by`.

### Lo que se vio y no se tocó

- **H16 (nueva, sin arreglar): el precio recalculado se escribe por PATCH sin `vehicles.showcase.write`.** Las seis columnas `public_price_{from,to}_usd`, `_version_id`, `_blue`, `_official` y `_at` tienen un escritor del
  cliente (`writePublicPrice` y `recalculateAllUsaPublicPrices` en `cotizaciones/public-price-actions.ts`, a propósito, «sin depender de que conserve la clave»), así que **quedan abiertas**. La evaluación está en la
  auditoría (H16): **sí las muestra la web pública** (`web.vehiculos_usa/china/oficina`: `precio_usd`, `precio_hasta_usd`, `precio_bob`, `precio_bob_hasta`) y **`apply_vehicle_public_price` no calcula nada en el servidor**:
  valida la forma (par desde/hasta, no negativo, orden, tipos de cambio > 0) y escribe lo que le mandan.
- **`TRUNCATE`, `REFERENCES` y `TRIGGER`** siguen concedidos a `authenticated` sobre `vehicles` (de tabla; `anon` no tiene nada). `TRUNCATE` no pasa por la RLS ni por los privilegios de columna; PostgREST no lo expone, así
  que hoy no se llega por la API, pero es un privilegio de más —y la tabla no es la única—. Se anota y no se toca (`CLAUDE.md`: «anon siempre cerrado» no cubre a `authenticated`).
- **`catalog_vehicles` y `office_vehicles` tienen el mismo patrón** (`GRANT UPDATE` de tabla, sin recorte por columna): `is_public`, el precio y la papelera de China y Oficina se escriben por PATCH para admin y owner (la RLS
  les deja sólo a ellos la fila). H15 es sólo de `vehicles`; no se tocaron.
- **El `INSERT` sigue aceptando `created_at`, `updated_at` y las demás columnas de la lista abierta** (backdatear un alta, por ejemplo). Es la misma lista de arriba.
- **H2–H14 no se tocaron.**

### Los tests y controles existentes que cambiaron (aprobados antes de tocarlos)

Cuatro, todos por la misma razón —cerrar lo que H15 cierra los dejaba midiendo otra cosa o abortando—, y ninguno cambió lo que mide:

- `vehiculos/lib/vehicle-phase-writes.sql-parity.test.ts`, «toda columna … salvo la fase»: fijaba a propósito «la única columna sin `GRANT` es `current_state_id`»; ahora fija ese conjunto **más** las cerradas por H15
  (`CLOSED_BY_UPDATE`). Se sumó el test de que ninguna cerrada la escribe una action de `src/`, y los de INSERT.
- `test/sql-parity/vehicle-showcase-probe.ts:204` y F20, control 2 (`leak-guardrails-smoke.sql`): medían «la RLS no se abrió: el `UPDATE` directo de un asesor que no creó el vehículo da 0 filas» **escribiendo
  `is_public`**; con la columna cerrada da `42501` antes de llegar a la RLS (y `gen:sql-snapshot` abortaba). Ahora escriben `color = color`, que sigue abierta y mide lo mismo.
- F34, control: afirmaba que `is_public` y `public_price_note` siguen escribibles («la vitrina») —la afirmación que H15 invierte a propósito—; ahora el control nombra `color` y la edición escribe `color`.

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal) y `docker restart supabase_kong_ip`; la migración 133 aplicada. `pnpm gen:types` no cambia ni un byte;
  `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings.
- **Tests:** `pnpm test` verde (**5310** sobre la base limpia, +6 sobre los 5304 de H3; el único skip es el generador opt-in del golden de tarjetas). Nuevos: los de `vehicle-phase-writes.sql-parity.test.ts` (cada
  columna cerrada con su motivo, por UPDATE y por INSERT, y que ninguna la escribe `src/`). `test/sql-parity/schema-snapshot.json` regenerado: su delta es el digest, el nombre de la migración, el `GRANT UPDATE` de
  `vehicles` sin las trece, y el `columnInsertGrants` nuevo (51 columnas); **ninguna sonda cambió su resultado**.
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de cualquier e2e: `baseline.csv` y `baseline-policies.sql` **idénticos** (sin política, tabla ni clave nuevas); `state_transition` sin una línea. El barrido
  `rls_sweep` no nombra ninguna de las columnas cerradas, así que no las mide: las mide F37.
- **`pnpm verify:leaks`: 457 OK · 0 FAIL** (los 440 de antes y los 17 de **F37**: el privilegio por columna, el PATCH de las trece por el dueño, el admin y el asesor creador —también con el mismo valor y con la papelera
  forjada—, el INSERT de las doce, `created_by` de otro, y los controles: el alta, la edición, el precio recalculado por PATCH, `set_vehicle_showcase`, `apply_vehicle_public_price`, el vínculo con el lead y la papelera
  entera —vista previa con el aviso de repuestos en curso, mandar, restaurar, purgar, y el asesor creador mandando el suyo—). **Se probó rompiéndolo a propósito:** con `is_public` y `deleted_at` reabiertas por `UPDATE`
  y `current_lead_id` por `INSERT`, F37 da 5 FAIL; los grants se restauraron (49 de UPDATE y 51 de INSERT).
- **e2e: la suite completa, 224 de 224** (21,1 min, una sola corrida, sin reintentos), sobre un `db reset` limpio con kong reiniciado. Incluye la papelera por su pantalla (mandar, restaurar, purgar y el aviso de
  repuestos en curso), el alta, la edición y la vitrina. Ningún test e2e cambió.

## 2026-10-05 — H9 de la auditoría de coherencia: en qué fases se puede asignar un contenedor

**Problema** (`docs/auditoria-coherencia.md`, H9; sondas b3, eb1, eb3 y rb1). El contenedor es texto libre y no mira la fase en ningún flujo: se ponía, se cambiaba y se vaciaba en cualquier fase —un vehículo «En subasta» o «Entregado», una unidad «Producción», un repuesto «Pedido» o «Instalado»— y «Marcar llegó» de las dos hojas de contenedores ofrecía todas las fases activas, no
las que el grafo deja ir. La decisión del dueño (entrada «Las tres respuestas del dueño…», #3): **un interruptor por fase dice en qué fases se puede asignar un contenedor o un embarque, en los tres flujos**, que se enciende en el inspector de la fase de `/configuracion/flujos` como las demás marcas de fase. Fuera de esas fases el contenedor (y en USA la referencia de embarque) no se pone,
no se cambia ni se vacía; lo que ya tenía se conserva.

### El valor inicial: **encendido (`true`) en todas las fases**

`allows_container_assignment boolean NOT NULL DEFAULT true`, en `vehicle_states`, `china_unit_states` y `part_states`. **Las fases que ya existen y las que se creen nacen con «se puede».** Es el único valor con el que ninguna asignación que hoy pasa empieza a fallar sin que alguien toque la configuración: producción tiene vehículos con contenedor en fases de todo tipo (sonda b3: «En subasta» y
«Entregado» pasan hoy), y cualquier otro valor inicial —apagada, o «derivada» de los datos de hoy— los dejaría de golpe con un contenedor que la regla no deja tocar. La marca restringe, y quien restringe es el dueño: apaga las fases donde no quiere que se asigne. Se midió: ninguna fase de la seed queda apagada y la columna nace en `true` (F38 de `pnpm verify:leaks`).

### Qué se cambió

`20261005120000_container_window_by_phase.sql` — aditiva en lo que importa: una columna con `DEFAULT` constante en cada tabla de fases (no reescribe la tabla), tres triggers `BEFORE` que con la marca encendida no rechazan nada, una RPC y **una inserción** en una función de C4 que todavía no está en producción. Una sola transacción. **Las tres RPC de cambio de fase, `shipments` y `shipment_vehicles` no se tocan**; tampoco
las tres RPC de «editar una fase» (ver la decisión 2); `state_transition` queda idéntica.

1. **USA** — `trg_vehicle_transport_container_window` (`BEFORE INSERT OR UPDATE OR DELETE` sobre `vehicle_transport`): con el vehículo en una fase con la marca apagada, rechaza (`23514`) poner, cambiar o vaciar `container_number` y `booking_reference`. Naviera, puertos, fechas y notas no se miran.
2. **China** — `trg_china_unit_transport_container_window` (igual, sobre `china_unit_transport`), sólo `container_number`; y `set_china_container_transport` (C4) gana UNA comprobación después del `PT409` y antes de escribir: si UNA unidad en curso del contenedor está en una fase con la marca apagada, rechaza el cambio entero nombrando las unidades (modelo y VIN) y la fase; la transacción no escribió
   nada, así que ninguna unidad queda tocada.
3. **Repuestos** — `trg_part_items_window_container` (`BEFORE INSERT OR UPDATE OF container_number, transport_follows, project_id` sobre `part_items`): compara el contenedor **efectivo** (`part_item_transport`: el propio, o el del vehículo o la unidad del proyecto si «Viaja con el vehículo») de antes con el de después. La fase que gobierna es la **del repuesto**.
4. **La RPC** `set_phase_container_window(p_flow, p_state_id, p_allows, p_expected_updated_at)`: el gate de configurar las fases de cada flujo (`logistics.state_config.write`, `flows.china.write`, `flows.parts.write`), `PT409` si la fase cambió, sin cambio real no escribe ni audita, y con cambio deja una fila `state_updated` con el `name` de la fase (como `update_vehicle_state`: el historial se lee sin un join) y la marca vieja y la nueva.
5. **Tres funciones internas** (`_container_window_verb`, `_container_window_message`, `_part_project_container`) y las tres de trigger, sin `EXECUTE` para `anon` ni `authenticated`.

### Decisiones

1. **Qué cuenta como «asignar»: poner, cambiar y vaciar, comparando recortado.** Reenviar el formulario con el mismo contenedor (con o sin espacios de más) no es un cambio: el «Guardar» de la tarjeta de transporte es un upsert de la fila entera y tiene que pasar en una fase donde el contenedor ya estaba.
2. **Una RPC propia para la marca, no una clave más de `update_vehicle_state` / `update_china_unit_state` / `update_part_state`.** Esas tres RPC tienen su cuerpo fijado por tests de «sólo inserciones» (`vehicle-state-arrival`, `china-stale-bodies`): agregarles una clave habría obligado a reabrir esos tests, y el pedido dice que un test existente que haya que cambiar se
   consulta antes. Con la RPC propia no cambió ninguno. Es el precedente de `set_flow_rule` y de `set_vehicle_state_allowed_roles`.
3. **Un upsert dispara el `BEFORE INSERT` aunque la fila ya exista.** Sin una guarda, «Guardar» con el mismo contenedor se habría visto como «poner». Los dos triggers de transporte, en el `INSERT`, miran si la fila existe y dejan que decida el `BEFORE UPDATE` (el que compara contra lo que había). Lo mide F38 (el upsert igual pasa, el upsert con otro contenedor rechaza).
4. **El contenedor entero de China rechaza por UNA unidad fuera de la ventana**, aunque la RPC sólo cambie naviera, puertos, booking y fechas (nunca el número): editar el contenedor entero toca a todas sus unidades, y el dueño pidió que se rechace nombrándola, sin escribir ninguna. La unidad en una fase **final** no cuenta (la RPC ya no la toca). En la ficha de una unidad, en cambio,
   la naviera, los puertos y las fechas siguen editándose en esa fase: la ventana es del contenedor.
5. **«Viaja con el vehículo» se juzga por el contenedor efectivo.** Pasar a `vehicle` vacía las columnas propias y pasa a ver el del vehículo: se rechaza si eso cambia lo que el repuesto ve (propio distinto del del vehículo, recortado y sin distinguir vacío de ninguno). Separarlo (`own`) copia el contenedor del vehículo: el efectivo no cambia y no se rechaza. Si los dos están vacíos pasar a `vehicle` no cambia nada y pasa. Lo gobierna la
   fase **del repuesto**.
6. **El transporte heredado que cambia el vehículo no lo frena la fase del repuesto** (mismo criterio que H2, decisión #10): es una escritura sobre `vehicle_transport` o `china_unit_transport`, y el trigger de esas tablas sólo mira a su entidad dueña. F38 lo mide: el vehículo cambia y vacía su contenedor con el repuesto que viaja con él en una fase apagada, y el repuesto ve el valor nuevo.
7. **Fuera de la regla, a propósito:** un repuesto **en stock** (`surplus_at`: está fuera del flujo, como en H2); un vehículo **en la papelera** o **sin fase** (no hay marca que leer); las acciones referenciales (`pg_trigger_depth() > 1`: el `CASCADE` de borrar el vehículo o la unidad, el `SET NULL` de un puerto) y la purga; el cambio de fase (entrar a una fase no es asignar). Borrar el repuesto tampoco
   es «vaciar su contenedor», así que el trigger de `part_items` no mira `DELETE`.
8. **El orden de los triggers de `part_items` importa.** Postgres dispara los `BEFORE` por orden alfabético; `trg_part_items_window_container` se llama así para ir **después** de `trg_part_items_transport_follows` (T2), que completa `NEW` al separar o cambiar de proyecto. Un test fija que es el último `BEFORE` de la tabla.
9. **La referencia (booking / BL) de China no se gobierna.** El dueño nombró «la referencia de embarque» en USA; China tiene la misma columna (`china_unit_transport.booking_reference`, mismo rótulo en la pantalla) y el pedido no la nombra. Sumarla es una línea del trigger y de la comprobación de la RPC; queda anotada. _Superada el 2026-10-05: el dueño pidió gobernarla en el paso de Embarques (entrada «El paso de Embarques»); sólo hizo falta el trigger, porque `set_china_container_transport` ya rechaza el contenedor entero con una unidad trabada._
10. **El mensaje nombra la fase y dice cómo salir.** «El vehículo «X» (lote N) está en «Fase», una fase donde no se asigna contenedor: no se puede cambiar el contenedor. Lo que ya tiene se conserva. No se guardó el cambio. Pasalo a una fase donde se pueda, o encendé «Se puede asignar contenedor» en esa fase (Configuración → Flujos).» Es el mismo en los tres flujos;
    la unidad se nombra con modelo y VIN, como en C4, y el repuesto con su descripción y su proyecto.
11. **Sin excepción por rol.** Ni el dueño ni el admin pueden asignar el contenedor fuera de la ventana: lo que pueden es cambiar la marca.
12. **La pantalla anticipa leyendo la configuración, no una copia.** Cada ficha lee la columna de la fase actual de su entidad y deja el campo de sólo lectura con un aviso que nombra la fase (`readOnly`, **no** `disabled`: un campo deshabilitado no viaja en el `FormData` y la acción convertiría lo que falta en `NULL`, o sea vaciaría el contenedor que se quería conservar). La base sigue siendo
    quien decide.

### «Revisar» y «Marcar llegó»

- **«Revisar» avisa** (`contenedor-inalcanzable`) cuando una fase activa pide el contenedor para entrar (un requisito de dato bloqueante: `transport.container_number`, `unit.container_number` o `item.container_number`; en USA también `transport.booking_reference`, porque ahí la misma marca gobierna la referencia) y **ningún camino hacia ella pasa por una fase con la marca encendida**: el
  dato no se podría haber cargado en ningún momento. Se calcula sobre el grafo de transiciones entre fases activas, desde las iniciales y sin pasar por la propia fase; con la marca encendida en todas (el valor inicial) no avisa nunca.
- **«Marcar llegó»** de `/china/contenedores` y `/repuestos/contenedores` ofrece sólo las fases a las que el grafo deja ir desde las de las entidades que se están marcando (la **unión** de sus salidas: un contenedor con unidades en dos fases ofrece lo que cualquiera alcanza; la RPC sigue validando una por una y devuelve el motivo de cada rechazo). Es el filtro del **grafo**, no de roles ni de requisitos.

### Lo que el pedido decía y el código contradecía (resuelto, anotado)

- **«La hoja de Repuestos con alguna entidad fuera de su ventana: rechaza nombrándola, sin escribir ninguna».** En Repuestos no existe hoy una escritura que cambie el contenedor de **varios** repuestos a la vez: `/repuestos/contenedores` sólo tiene «Marcar llegó» (que mueve de fase, y no se toca) y la hoja de un proyecto edita **una celda de un repuesto por vez**. El caso se cumple tal como el código lo permite: la celda o el drawer de un repuesto
  fuera de su ventana se rechaza nombrando el repuesto, su proyecto y la fase, y no escribe nada. Para un contenedor entero de Repuestos no hay qué rechazar porque no hay quién lo escriba.
- **«En USA la referencia de embarque».** Ver la decisión 9: China tiene la misma columna y no se gobierna.
- **eb3 (el mismo número de contenedor en un vehículo USA y en una unidad China)** figura en el título del hallazgo H9, pero la decisión del dueño es una ventana por fase, no un registro único de contenedores: sigue como estaba (cada flujo agrupa por su texto).

### Lo que se vio y no se tocó

- **H4 queda pendiente del paso de Embarques.** `addVehicleToShipment` sigue sin mirar la fase y `shipments`/`shipment_vehicles` no se tocaron. La marca por fase ya existe y es lo que ese paso puede leer.
- **H5–H8 y H10–H16 no se tocaron.**
- **«Avanzar» de la ficha no sabe de la marca.** Si la fase siguiente exige el contenedor y la actual no deja asignarlo, la persona queda trabada hasta encender la marca (o hasta que «Revisar» la avise de antemano). No se agregó un aviso en la tarjeta de avance.
- **«Revisar» avisa también una fase inalcanzable que pide el contenedor.** Con la definición literal (no hay una fase buena en el camino), una fase a la que no llega ningún camino desde las iniciales también cuenta, y eso se suma al aviso «inalcanzable» que ya existía. Se dejó literal.
- **El historial de flujos escribe los booleanos en minúscula** («sí → no»), como todos sus campos; el cajón de `/actividad` usa «Sí/No». No se cambió.

### Los tests existentes: ninguno cambió

Ninguna línea de un test existente se borró ni se cambió: **0 líneas borradas** en los 29 archivos de test que ya existían y se tocaron, y **153 agregadas**. Son de dos clases, las dos mecánicas:

- **Una propiedad nueva obligatoria en una fixture** (`allows_container_assignment: true`, `allowsContainerAssignment: true`, `lockedUnits: []`, `transitions={…}`): la columna nueva entra a los tipos generados de las tres tablas de fases y a las props de las dos hojas de contenedores, y `pnpm typecheck` las pide. 26 archivos, una o dos líneas cada uno (los de `configuracion/components/flujos`, `configuracion/lib`,
  `logistica/lib`, `repuestos` y `china/components/contenedores`).
- **Un `it` nuevo al final** en `audit-summary.test.ts` y `flow-history.test.tsx` (la marca se lee en español en la bitácora).

Lo que se esquivó para no tocar ninguno: las tres RPC de «editar una fase» **no** se redefinieron (la decisión 2), porque `vehicle-state-arrival.test.ts` fija que el cuerpo de `update_vehicle_state` es el de B5 y `china-stale-bodies.test.ts` que `update_china_unit_state` se toca sólo con inserciones. Los e2e de «Marcar llegó» existentes (`china-contenedores`, `repuestos-contenedores-stock`) eligen destinos que el grafo
de su fixture sí deja, y pasan sin tocarse.

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal): la migración 134 y la seed aplicadas sin tocar la seed. `pnpm gen:types` y `pnpm gen:sql-snapshot` regenerados sobre ese reset limpio; `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `prettier --check` limpio sobre lo tocado.
- **Tests:** `pnpm test` verde (**5549** sobre la base limpia, +239 sobre los 5310 de H15; el único skip es el generador opt-in del golden de tarjetas). Nuevos: `configuracion/lib/container-window.sql-parity.test.ts` (35: es aditiva y nace en `true`, los triggers y su orden, qué gobierna cada flujo, el JOIN de la vista, la inserción de `set_china_container_transport` línea por línea contra C4, la RPC y que nada de lo que no se tocaba se tocó),
  `src/lib/container-window.test.ts` y `src/lib/phase-targets.test.ts`, los de «Revisar» (`flow-model-contenedor.test.ts`, 22), la acción y el inspector (`phase-container-actions.test.ts`, `flujos-screen-contenedor.test.tsx`), las fichas y hojas de los tres flujos (`vehicle-transport-container-window.test.tsx`, `unit-transport-card.test.tsx`, `container-card-window.test.tsx`, `container-card-arrival-targets.test.tsx`,
  `item-drawer-container-window.test.tsx`, `items-sheet-container-window.test.tsx`, `item-fields-container-window.test.tsx`, `project-workspace-container-window.test.tsx`, `item-container-window.test.ts`, `containers-arrival-destinations.test.ts`, `container-lock.test.ts`) y los lectores de `queries/`. Los de pantalla se probaron **rompiéndolos a propósito**: con `disabled` en vez de `readOnly` fallan los que miran el
  `FormData`; sin el bloqueo de la celda, sin el filtro de destinos o sin la regla de separar, fallan los suyos.
- **`pnpm verify:leaks`: 552 OK · 0 FAIL** (los 457 de antes y los 95 de **F38**). Se probó **rompiéndolo a propósito**, dentro de una transacción: sin el trigger de USA fallan 22, sin el de China 11, sin el de Repuestos 15, y con el de Repuestos renombrado para que se dispare antes de `trg_part_items_transport_follows` fallan 2 (el orden importa).
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de cualquier e2e: `baseline.csv` y `baseline-policies.sql` **idénticos** (sin política ni clave nuevas); `state_transition` sin una línea de diferencia. Anotado en el historial de `docs/rbac/README.md`.
- **e2e:** **la suite completa, 231 de 231** (22,5 min, una sola corrida limpia, sin reintentos; los 224 de H15 más los 7 de `contenedor-ventana.spec.ts`), sobre un `db reset` limpio con kong reiniciado. Nuevo: `e2e/contenedor-ventana.spec.ts` —el interruptor se apaga y se enciende **desde el inspector de la fase** y el efecto se ve en la ficha: USA (contenedor y referencia de sólo lectura con el aviso, «Guardar» otra cosa los conserva, y encendido se editan), China (la hoja traba el contenedor entero nombrando las unidades y la ficha deja el contenedor de sólo lectura; «Marcar llegó» ofrece sólo las fases del grafo) y Repuestos (el drawer, y «Marcar llegó»), más los dos casos con la pantalla vieja, donde la base rechaza y el mensaje se lee entero—. La primera corrida completa dio 228 de 231: los 3 que fallaron eran errores de mi propio spec (`uncheck()` sobre un checkbox controlado por el servidor, y un selector ambiguo de «Editar»), no de la pantalla; se corrigieron, el spec dio 8 de 8 y se repitió la suite entera. Ningún e2e existente cambió.

## 2026-10-05 — El paso de Embarques: `/logistica/embarques` es una vista sobre el transporte (H4, H5, H6, H7)

**Problema** (`docs/auditoria-coherencia.md`, H4–H7; sondas a3, b1, b2, b4, b5, b6). `/logistica/embarques` era la entidad `shipments`: una segunda fuente de naviera, puertos y fechas
que no se hablaba con `vehicle_transport` (H5), que metía vehículos sin mirar la fase (H4, y la base no miraba ni el `status`), cuyo «Marcar arribado» no movía a nadie (H6) y cuyo
formulario ofrecía todos los puertos y todas las empresas (H7). La decisión del dueño (#1 de «Las tres respuestas del dueño…»): **dejar de ser la entidad y pasar a ser una vista
sobre `vehicle_transport`**, como `/china/contenedores` (C4) y `/repuestos/contenedores` (B8). Datos de producción, consultados por el dueño el 2026-10-05: 1 embarque, «arrived», con
referencia y 1 vehículo; ninguna referencia repetida; `shipments` no tiene contenedor y A3 copió `reference` a `booking_reference` al desplegar.

### Qué se cambió

1. `20261005130000_vehicle_shipment_log_action.sql` — el valor `vehicle_shipment_transport_updated` de `log_action`, solo en su archivo (55P04, como la gemela de China).
2. `20261005140000_shipment_groups_over_transport.sql`, una transacción:
   - **`vehicle_shipment_groups(p_state_ids, p_pattern, p_limit, p_offset)`** (`INVOKER`): una fila por referencia de embarque, paginada por grupo; gemela de `china_container_groups`.
   - **`set_vehicle_shipment_transport(p_reference, p_patch, p_expected_updated_at)`** (`DEFINER`): naviera, puertos y fechas de todos los vehículos en curso del grupo, todo o nada;
     gemela de `set_china_container_transport` con H9 desde el nacimiento. Clasificada en `test/sql-parity/trash-readers.ts` (lee `vehicles`; filtra la papelera).
   - **`shipments` y `shipment_vehicles` congeladas**: `REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER` a `authenticated` y `service_role`, y `DROP POLICY` de sus seis
     políticas de escritura. La lectura y la RESTRICTIVE de la papelera siguen; los datos no se borran.
   - **China**: `china_unit_container_window()` gobierna también `booking_reference` (abajo, decisión 9).
3. La app: `src/features/logistica` pierde la entidad —`shipments-actions.ts`, `queries/shipments.ts`, el riel de 4 pasos (`shipment-journey`, `shipment-stepper`), la pista de la
   tarjeta (`shipment-card-hint`), `shipment-status`, el formulario y el botón de alta, la tarjeta y la lista, `shipment-page/`, `fetchActiveShipmentVehicleIds`,
   `getVehicleActiveShipment`, `canWriteShipments` y el tipo `'shipment'` de visitados— y gana `lib/shipment-groups`, `lib/shipment-group-transport`, `queries/shipment-groups`,
   `queries/shipment-group-readiness`, `queries/shipment-group-*.client`, `actions/shipment-group-actions` y `components/shipment-group/`. Rutas: la hoja en `/logistica/embarques`, el
   grupo en `/logistica/embarques/grupo?ref=…`, y `/logistica/embarques/[id]` (con el 308 de `/logistica/fase/…/embarque/[id]` y `?open=`) llevando al grupo de la referencia del
   embarque viejo, o a la hoja. **La navegación no se tocó.**

### Decisiones

1. **La clave del grupo es la referencia de embarque, no el contenedor.** `lower(btrim(vehicle_transport.booking_reference))`, igual en SQL y en TS. Producción no tiene contenedores USA
   (A3 los dejó vacíos al copiar el embarque), así que con el contenedor como clave su único embarque no agruparía; y un número de contenedor se reusa en cada viaje (C4), mientras un
   booking / BL nombra un viaje. El contenedor se ve por vehículo dentro del grupo. Un embarque nace cuando un vehículo recibe la referencia y desaparece cuando ninguno la tiene: no hay
   «embarque planificado vacío» (los dos `planned` sin vehículos de la seed no aparecen).
2. **«En curso» = fase no final y fuera de la papelera**, el criterio de C4: «Editar transporte» y «Marcar llegó» tocan sólo esos. Un vehículo terminado se ve en el grupo pero no se toca:
   reescribir un viaje ya entregado cambiaría su historia en silencio.
3. **Meter un vehículo copia SÓLO la referencia** (la decisión del dueño). Si su naviera o sus fechas difieren del resto, la página las muestra como «Varía» y «Editar transporte» las
   unifica. Sacar es vaciar la referencia de la fila que existe (no se crea una fila vacía). Las dos son escrituras directas de `vehicle_transport`: no hizo falta una RPC, porque las
   reglas ya viven en sus triggers —H9 rechaza poner, cambiar o vaciar la referencia fuera de la ventana y H2 protege lo que la fase pide—. Pasar de un embarque a otro es cambiar la
   referencia: la pantalla lo avisa antes («pasa de X a Y»).
4. **El buscador de «Agregar vehículo» ofrece fases con la marca encendida, activas y no finales.** Lo de «no final» lo agregó este paso: un vehículo terminado no recibiría ni la
   edición del transporte ni «Marcar llegó». La base decide igual.
5. **«Editar transporte» no cambia la referencia ni el contenedor** (22023): la referencia es la clave del grupo (renombrarla lo partiría o lo fusionaría) y el contenedor es de cada
   vehículo. Es el espejo de C4, donde el contenedor es la clave y la referencia viaja en el parche.
6. **H9 traba el embarque entero aunque el cambio no toque la referencia**, como C4 (su decisión 4): editar el grupo toca a todos sus vehículos en curso, y el dueño pidió rechazar
   nombrando al que está fuera de la ventana, sin escribir ninguno. Va después del `PT409`.
7. **H2 lo hacen cumplir los triggers de `vehicle_transport`**, no una copia en la RPC: cada `UPDATE` los dispara, y el primero que rechaza deshace la transacción entera (ningún vehículo
   queda escrito ni auditado; lo mide F39).
8. **Quien escribe también tiene que ver, por vehículo.** En USA la lectura del transporte es por vehículo (`can_access_vehicle_logistics`), así que la RPC rechaza (42501) si un
   vehículo en curso del grupo no lo ve quien edita. En China el candado era una clave (`china.unit.read`) porque la lectura es de flujo entero.
9. **En China la referencia (booking / BL) también la gobierna la marca de H9** —decisión del dueño posterior a H9, que la había dejado afuera (su decisión 9)—. Bastó el trigger: la ficha
   la deja de sólo lectura con el mismo aviso y «Revisar» cuenta `unit.booking_reference`.
10. **«Marcar llegó» es el lote de fase con los destinos que deja el grafo** (`offeredTargetStates` sobre `vehicle_state_transitions` desde las fases de los vehículos en curso) y la nota
    «Llegó en el embarque X, <fecha>» si no se escribe otra. `change_vehicle_state` no se tocó: `state_transition` idéntica.
11. **El prorrateo sigue firmando la nota con el formato de antes** («Prorrateo de flete del embarque <ref> (…)»): los prorrateos de antes del paso firmaban con la referencia de
    `shipments`, que A3 copió a `booking_reference`, así que la columna de flete los sigue reconociendo. El reconocimiento pasó a ser **exacto** (`«X-1»` ya no se queda con el flete de
    `«X-12»`). El documento común va bajo `shipments/ref/<referencia saneada>/…`, que la política de logística de `vehicle-files` ya cubre.
12. **Congelar con `REVOKE` y `DROP POLICY`, sin trigger de bloqueo.** Un trigger también frenaría a `postgres`: la seed (que no se toca) y las acciones de las FK (el `CASCADE` al purgar un
    vehículo, el `SET NULL` de un puerto o una empresa). **Antes de revocar a `service_role` se confirmó** que ningún código del servidor, script, función edge ni cron escribe esas tablas
    con esa clave: las únicas escrituras eran las acciones de la app (como `authenticated`) y la seed, las migraciones y las sondas (como `postgres`).
13. **Los enlaces viejos leen `shipments`, no la proyectan.** `legacyShipmentHref` lee la referencia del embarque congelado para llegar al grupo equivalente; ninguna pantalla muestra
    datos de `shipments`.

### Los embarques de la seed

La seed (`05_logistica_ops.sql`) corre después del backfill de A3 y **repite el mismo `INSERT … DISTINCT ON`**, así que sus embarques sí llegan a `vehicle_transport`: 5 grupos
(`MSCU-2026-0431`, `-0468`, `-0512`, `HLCU-2026-1120`, `-1188`). Los dos `planned` sin vehículos (`MSCU-2026-0530`, `-0545`) no aparecen. La seed no se tocó.

### Lo que se vio y no se tocó (anotado en la auditoría)

- **H12**: la papelera sigue leyendo `shipment_vehicles` congelada —el aviso «Este vehículo está en un embarque activo» de `trash_preview` y la exclusión de candidatos automáticos (U7) de
  `trash_bulk_candidates`—: un vehículo que estaba en un embarque al congelarse lleva ese aviso para siempre. Moverlo a `booking_reference` cambia `trash-parts` y
  `trash-bulk-candidates` de `test/sql-parity`. También la alerta `shipment_eta_due`, los filtros `?embarque=` y las columnas `shipment_*` de la bandeja.
- **H11**: la clave `logistics.shipment.write` ya no controla ninguna escritura y sigue en la matriz de Roles («Gestionar embarques»); quitarla toca cuatro listas de `rbac-smoke`.
- **H8** (la declaración) y la navegación.

### Los tests existentes que cambiaron (con visto bueno)

- **Borrados, con el código que cubrían**: `logistica/actions/shipments-actions.test.ts` (fechas a medianoche de Bolivia en `shipments`, el borrado en lote),
  `logistica/lib/shipment-card-hint.test.ts` (la pista por `status`) y `logistica/lib/shipment-journey.test.ts` (el riel de 4 pasos). Su objeto desapareció.
- **Cambiados por la referencia de China**: `configuracion/lib/container-window.sql-parity.test.ts` («China: el contenedor Y la referencia…», antes «SÓLO el contenedor»),
  `china/components/ficha/unit-transport-card.test.tsx` (la referencia de sólo lectura con el mismo aviso; también su constante `HINT`, que ahora nombra la referencia),
  `configuracion/lib/flow-model-contenedor.test.ts` (en China la referencia cuenta para «Revisar»), `configuracion/components/flujos/flujos-screen-contenedor.test.tsx` (la fila de China
  del inspector dice `booking / BL`; **no estaba en la lista del plan**, cae en «los de China» del visto bueno), `e2e/contenedor-ventana.spec.ts` (el test de China guarda las notas en vez
  de la referencia, y mira la referencia de sólo lectura) y el control de F38 de `verify:leaks` (la naviera de la unidad pasa, la referencia se rechaza).
- **La baseline de `rbac-smoke`** (abajo).

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal): las migraciones 135 y 136 y la seed aplicadas sin tocar la seed. `pnpm gen:types` y `pnpm gen:sql-snapshot`
  regenerados; `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings.
- **Tests:** `pnpm test` verde (**5585**; el único skip es el generador opt-in del golden de tarjetas). Nuevos: `logistica/lib/shipment-groups.sql-parity.test.ts` (la hoja `INVOKER`, la
  RPC: gate, claves, las cuatro lecturas del grupo vivo y en curso, el candado de «ver», `PT409`, H9 antes de escribir, H2 por los triggers, la auditoría; las tablas congeladas con
  sólo políticas de lectura; el trigger de China), `shipment-groups.test.ts`, `shipment-group-transport.test.ts`, `shipment-group-actions.test.ts` y
  `shipment-group-detail-client.test.tsx`.
- **`pnpm verify:leaks`: 607 OK · 0 FAIL** (los 552 de antes, +1 por el control de F38 partido en dos, y **F39**). Se probó **rompiéndolo a propósito**, dentro de una transacción: con el
  `INSERT` de `shipments` reabierto (grant + política) fallan 6; sin la comprobación de H9 en la RPC, 4; con los triggers de H2 de `vehicle_transport` apagados, 4.
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de cualquier e2e: 24 líneas de `rls_sweep` (escrituras de las dos tablas para los cuatro actores autenticados → `no_grant`) y
  `policies_public` 362 → 356; 6 políticas menos en `baseline-policies.sql`; `state_transition` y `state_catalog` sin una línea de diferencia. Baseline nueva con su fila en el historial
  de `docs/rbac/README.md`.
- **e2e:** **la suite completa, 235 de 235** (22,4 min, una sola corrida limpia, sin reintentos; los 231 de H9 más los 4 de `embarques-grupo.spec.ts`), sobre un `db reset` limpio con kong
  reiniciado. Nuevo: `e2e/embarques-grupo.spec.ts` —meter un vehículo desde el buscador carga su referencia; «Editar transporte» cambia el puerto de destino de los dos vehículos en curso
  (dos filas de auditoría, el contenedor intacto) y, con la fase sin la marca, la página traba la edición nombrándolos; «Marcar llegó» ofrece sólo la fase a la que el grafo deja ir (no la
  otra activa), mueve a los dos por `change_vehicle_state` y deja «Llegó en el embarque X, <fecha>» en el historial; y un enlace viejo a `/logistica/embarques/<id>` llega al grupo de la
  referencia de ese embarque (un id inexistente, a la hoja)—.

## 2026-10-05 — El paso de Nacionalización: la declaración atada a las fases y a los requisitos (H8, H13)

**Problema** (`docs/auditoria-coherencia.md`, H8 —sondas c0–c4— y H13). La declaración (`customs_declarations` y su tabla puente) no aparecía en ninguna fase, requisito ni clave de
dato: se declaraba en cualquier fase (c1), se entraba a «En nacionalización» sin declaración (c3), y se salía sin pagar (c4) porque «pagada» sólo existía en
`logistics_customs_tax_status()` y nadie la consultaba al mover. Y «pagada» dependía de dos UUID fijos del seed sobre catálogos que se editan (H13). Datos de producción, consultados por el
dueño el 2026-10-05: 1 declaración, 1 vehículo, 0 tributos por vencer.

### Las decisiones del dueño (2026-10-05)

1. **La declaración se mantiene como entidad** (una DUI, varios vehículos; número, aforo, aceptación, plazo de tributos, despachante y recinto son de la DUI), pero queda atada a las fases
   y a los requisitos. No se pasó al modelo «dato del vehículo» (N-A de §2.4 de la auditoría).
2. **China sigue nacionalizando con fase + documento**; sus datos de DUI quedan fuera de alcance (anotado en la auditoría).
3. **Un interruptor por fase en USA, como el de H9**, dice en qué fases se puede meter o sacar un vehículo de una declaración; la base lo impone y nace encendido. El buscador ofrece sólo
   vehículos en fases encendidas, activas y no finales.
4. **Dos claves de dato para pedir en cualquier fase USA**: «Tiene DUI» (está en una declaración con número) y «Tributos pagados», evaluadas por el mismo motor que las demás.
5. **«Tributos pagados» = la DUI del vehículo pagada ENTERA** (`logistics_customs_tax_status = 'pagado'`), no por vehículo: la aduana libera por DUI, y con pago parcial no sale ninguno.
6. **H13: la categoría de gasto y el tipo de documento se marcan desde su catálogo**, como «Se usa como» en Contactos; las marcas iniciales son las de hoy. Para las categorías de gasto, que
   no tenían pantalla, **una lista mínima «Categorías de gasto» con «Se usa como», sin alta, renombre ni borrado**. La marca del tipo de documento sólo decide cómo se archiva el comprobante.
7. **La lista de declaraciones** sube las que tienen algún vehículo en curso (fase no final, fuera de la papelera) en una fase encendida; las que tienen todos sus vehículos terminados van
   aparte, como `?terminados` en Embarques.
8. **«Revisar» avisa** si una fase USA pide «Tiene DUI» o «Tributos pagados» y entre los roles que pueden mover hacia ella hay alguno sin acceso a la logística del vehículo.
9. **La navegación y el aviso de plazo de tributos no se tocan**: vuelven en el paso de la revocación de la política del 2026-09-23.

### Qué se cambió

1. `20261005150000_expense_category_log_action.sql` — el valor `expense_category_updated` de `log_action`, solo en su archivo (55P04).
2. `20261005160000_customs_declaration_by_phase.sql`, una transacción:
   - **La ventana**: `vehicle_states.allows_customs_declaration boolean NOT NULL DEFAULT true`; `set_phase_customs_window(fase, permitir, updated_at esperado)` (`DEFINER`, gate
     `logistics.state_config.write`, `PT409`, sin cambio no audita, fila `state_updated`); los triggers de fila `trg_customs_declaration_vehicles_window` (meter, sacar —`removed_at` o
     `DELETE`— y pasar a otra declaración) y `trg_customs_declarations_delete_window` (borrar la declaración saca a sus vehículos en `CASCADE`, que no pasa por el de la composición).
   - **Las claves**: `customs.dui` y `customs.taxes_paid` en `_vehicle_state_requirement_fields()` (las nueve filas de antes, iguales); `_vehicle_field_is_set` (en producción) gana dos
     `WHEN` que delegan en `_vehicle_customs_fact` (sus nueve ramas, iguales; sigue `INVOKER`); `_vehicle_customs_truth` (la verdad, sin regla de acceso, sólo para el motor);
     `_vehicle_customs_fact` (`DEFINER`: `can_access_vehicle_logistics` Y la verdad); `vehicle_customs_facts(ids)` para la ficha.
   - **La permanencia**: triggers de SENTENCIA, antes y después, sobre `customs_declaration_vehicles` (todo), `customs_declarations` (`dui_number`, borrado), `vehicle_expenses`
     (`deleted_at`, categoría, vehículo, borrado) y `expense_categories` (`purpose_key`, borrado), con `_customs_keep_snapshot` / `_customs_keep_check`.
   - **H13**: `purpose_key` con `CHECK` y un índice único parcial en `expense_categories` (`customs_taxes`) y `document_types` (`customs_tax_receipt`); la migración marca `e2…011` y
     `e1…010` (en un `db reset` corre antes que el seed, que las marca él: `02_catalogos.sql`); `_customs_tax_category_id()`; `set_expense_category_purpose` y
     `set_document_type_purpose` (`DEFINER`, `logistics.catalog.write`, otra con la marca 23505 nombrándola, auditadas).
   - **`logistics_customs_tax_status`** (fijada por `test/sql-parity`): misma firma, mismas columnas y el mismo `CASE`; el literal de la categoría pasa a ser
     `_customs_tax_category_id()`, y un vehículo en la papelera no cuenta como vehículo de la DUI también leída como `postgres` (decisión 6 de abajo).
   - **`customs_declaration_list(...)`** (`INVOKER`): la hoja agrupada y paginada.
3. La app: el inspector de la fase USA gana la sección «Declaración de aduana»; `/configuracion/flujos` gana «Categorías de gasto» (con «Se usa como») y «Se usa como» en el catálogo de
   documentos; «Revisar» gana el aviso `aduana-sin-acceso` (`configuracion/lib/customs-access-check.ts`, con los permisos de cada rol en `FlowRoleGrants.logisticsAccess`); el espejo TS
   de las claves (`flow-fields.ts`, `vehicle-field-status.ts`, `vehicle-field-facts.ts`, que lee `vehicle_customs_facts`); «Registrar pago», el modal y la readiness leen la categoría y
   el tipo MARCADOS (el vocabulario vive en `configuracion/lib/catalog-purpose.ts`; las constantes `TRIBUTOS_EXPENSE_CATEGORY_ID` y `TAX_RECEIPT_DOCUMENT_TYPE_ID` desaparecieron);
   el buscador de la declaración (`searchCustomsDeclarationVehicles`); y `/logistica/declaraciones` en tres apartados con `?terminadas=1`.

### Decisiones de este paso

1. **Sin oráculo, sin tocar `change_vehicle_state`.** Quién ve la declaración, su composición y sus gastos lo decide la misma regla en las tres tablas: `logistics.read.all` o
   `can_access_vehicle_logistics(vehículo)`. La RPC de cambio de fase corre como `postgres` pero `auth.uid()` sigue siendo quien mueve, así que `_vehicle_customs_fact` le da «no
   cumplida» SIEMPRE a quien no ve la logística del vehículo: la respuesta es la misma con la DUI pagada que sin declaración (F40 lo mide comparando las dos respuestas). El precio: esa
   persona nunca entra a una fase que pida estas claves; es lo que avisa «Revisar» (decisión 8 del dueño). Cambiar el cuerpo de `change_vehicle_state` habría reabierto tres tests de
   «sólo inserciones».
2. **Quien sí ve recibe el veredicto de la DUI ENTERA**, aunque no vea a los demás vehículos de esa DUI (`_vehicle_customs_fact` es `DEFINER`). Es un bit sobre su propio vehículo —«su
   DUI está pagada»—, sin montos, fechas ni nombres de los otros; es lo que necesita la aduana y lo que contesta la RPC.
3. **La permanencia no usa los triggers genéricos de H2**, por tres razones: borrar una declaración arrastra a sus vehículos en `CASCADE` (`pg_trigger_depth() > 1`, que H2 no mira), un
   pago o un vehículo más cambian el veredicto de TODA la DUI (no sólo el de la fila que se escribe), y `delete_vehicle_expense` (`DEFINER`) no mira el acceso de quien borra. Por eso es de
   SENTENCIA, sobre los vehículos parados en una fase que pide alguna de las dos claves, y con la VERDAD (no con la regla de acceso de quien escribe). Cambiar de fase no es perder (compara
   sólo si el vehículo sigue en la misma fase), y lo que ya estaba fuera de regla se sigue editando.
4. **Desmarcar la categoría de tributos o pasarle la marca a otra** pasa por esa permanencia: se rechaza si deja a alguien de una fase que pide «Tributos pagados» sin cumplirla. Marcar otra
   cuando ya hay una se rechaza nombrándola (hay que desmarcar primero, como en Contactos): así desmarcar y marcar son dos pasos y la permanencia mide cada uno. Borrar la categoría marcada
   con gastos ya lo impide la FK (cuenta también los borrados suaves); sin gastos, se borra y ningún vehículo cambia. Sin categoría marcada, ninguna DUI con vehículos está pagada, nadie
   cumple «Tributos pagados» y el modal de «Registrar pago» lo explica y no deja guardar.
5. **El tipo del comprobante no decide nada.** Desmarcarlo o borrarlo (el catálogo ya sólo deja borrar tipos huérfanos): «Registrar pago» guarda el gasto con su comprobante
   (`receipt_storage_path`) y omite la copia como documento, como ya hacía si el tipo no existía.
6. **Un vehículo en la papelera no es vehículo de la DUI**, tampoco cuando el motor lee `logistics_customs_tax_status` como `postgres`. Con RLS ya no contaba (la RESTRICTIVE de
   `customs_declaration_vehicles`); sin el filtro explícito, un vehículo en la papelera sin pagar dejaba la DUI «parcial» para la RPC mientras `/logistica/declaraciones` la mostraba pagada.
7. **La ventana mira la composición, no los datos de la DUI**: número, aforo, plazo, despachante y recinto se siguen editando en cualquier fase (los protege, si una fase los pide, la
   permanencia). La regla del canal de aforo de las acciones (`addVehicleToCustomsDeclaration`) sigue como estaba.
8. **Los tres apartados de la hoja**: «en fase» (algún vehículo en curso en una fase encendida), «las demás» (en curso en fases apagadas, sin fase, o sin vehículos —una DUI recién creada
   tiene que verse para poder llenarla—) y «terminadas» (todos sus vehículos en fases finales), sólo con `?terminadas=1`. Las tiles siguen contando todo el alcance. Con todo encendido
   (como nace) la hoja se ve como antes salvo las terminadas.
9. **«Revisar» mira roles, no personas**: avisa si un rol que puede mover hacia la fase (dueño y admin siempre, el asesor si la regla lo nombra, los adicionales concedidos ahí y los que
   tienen `logistics.state.transition.any`) no tiene `logistics.read.all`. Un asesor ve la logística de sus vehículos, así que el aviso dice «con los vehículos cuya logística no ve».

### Qué queda fuera de regla con la seed

**Nada nuevo**: ninguna fase pide las claves nuevas y la ventana nace encendida en todas (los 21 de H3 siguen igual). Si mañana se pidiera «Tiene DUI» desde «RUAT en trámite» en
adelante, quedarían 2 (el de RUAT sin número y el de «Pago parcial», que está en una declaración sin número). En producción tampoco cambia nada mientras nadie lo configure.

### Lo que se vio y no se tocó (anotado en la auditoría)

- **Las claves de transporte dan un bit a quien mueve sin ver** (H17): `change_vehicle_state` evalúa `transport.*` como `postgres`, así que quien mueve un vehículo cuya logística no ve
  aprende si tiene naviera, contenedor o fechas por el mensaje de rechazo. Las claves de aduana no lo tienen (decisión 1); las de transporte siguen como estaban.
- **China**: sus datos de DUI (decisión 2 del dueño).

### Los tests existentes que cambiaron (con visto bueno)

- `logistica/lib/customs-tax-paid.sql-parity.test.ts`: «el id aparece en UNA sola función» pasa a «ninguna función escribe el id; la marca se lee en UNA (`_customs_tax_category_id`) y
  `logistics_customs_tax_status` la delega; «Tributos pagados» le pregunta el veredicto»; «el id sólo en `lib/tax-payment.ts`» pasa a «en ningún archivo de `logistica/`».
- `test/sql-parity/manifest.ts`: las sondas de la marca y de `_customs_tax_category_id` (la del id viejo queda, para afirmar que no aparece), y las funciones, políticas y triggers nuevos.
- `logistica/actions/customs-actions.test.ts`: la categoría marcada en vez de la constante, más los casos «sin marca», «otra categoría» y «sin tipo marcado».
- `configuracion/lib/phase-out-of-rule.sql-parity.test.ts`: el permiso de H3 también es igual a la lectura de `customs_declaration_vehicles` y `vehicle_expenses`.
- Las fixtures que arman una fase USA completa (19 archivos): `allows_customs_declaration: true`. En tres de ellos (`flujos-screen-fuera-de-regla`, `state-requirements-section`,
  `flow-model.test`), además, `purpose_key: null` en la fixture de un tipo de documento, por la misma razón (el tipo lo pide): no estaba en la lista del plan.
- `test/sql-parity/trash-readers.ts`: `_customs_keep_check` y `customs_declaration_delete_window` clasificadas (`filtra`).

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal): las dos migraciones y la seed (que marca las dos filas de hoy) aplicadas. `pnpm gen:types` y
  `pnpm gen:sql-snapshot` regenerados; `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings.
- **Tests:** `pnpm test` verde (**5662**; el único skip es el generador opt-in del golden de tarjetas). Nuevos: `logistica/lib/customs-by-phase.sql-parity.test.ts` (la ventana, las
  claves y su delegación, la verdad y la regla de acceso, la permanencia de sentencia, las marcas, los grants), `configuracion/lib/customs-access-check.test.ts` (el aviso de «Revisar»)
  y `logistica/lib/vehicle-field-status-customs.test.ts`.
- **`pnpm verify:leaks`: 679 OK · 0 FAIL** (los 607 de antes y **F40**, 72). F40 mide como dueño y como admin: c1 (meter, sacar, pasar de declaración y borrar la declaración fuera de
  la ventana), c2/c3 (entrar sin declaración, con la DUI sin número, con la DUI parcial), el oráculo (el asesor que no ve recibe la misma respuesta con la DUI pagada que sin
  declaración; `_vehicle_customs_fact` directo da false; `_vehicle_customs_truth` no la ejecuta), la permanencia (sacar, borrar la fila, vaciar o blanquear el número, anular el pago
  por la RPC, recategorizarlo, borrarlo, sumar uno sin pagar, borrar la declaración, desmarcar la categoría por la RPC y por la API), los controles que deben pasar, las RPC (42501,
  `PT409`, sin cambio no audita, 23505, 22023) y anon. Se probó **rompiéndolo a propósito**, dentro de una transacción: con los triggers de la ventana apagados fallan 34; con
  `_vehicle_customs_fact` sin la regla de acceso, 3 (el oráculo); con los triggers de permanencia apagados, 27.
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de cualquier e2e: sin diferencias (`baseline.csv` y `baseline-policies.sql` idénticos; `state_transition` idéntica).
- **e2e:** **la suite completa, 236 de 236** (21,3 min, una sola corrida limpia, sin reintentos; los 235 de antes más `e2e/nacionalizacion-requisitos.spec.ts`), sobre un `db reset`
  limpio con kong reiniciado. Una primera corrida se cortó a los 88 tests porque `flujos-roles-ui.spec.ts` («en teléfono (390 px)») encontró que el botón nuevo «Categorías de gasto»
  desbordaba la barra a 390 px; la barra pasó a `flex-wrap` y la suite se corrió entera de nuevo. Nuevo: `e2e/nacionalizacion-requisitos.spec.ts` —se pide «Tributos pagados»
  (bloqueante) desde el inspector, la ficha logística de un vehículo con la DUI con número y sin pagar frena el destino con ese motivo, y pagada la DUI entera el destino se libera—.

## 2026-10-05 — H10 de la auditoría de coherencia: una espera que se apaga desde el otro flujo

**Problema** (`docs/auditoria-coherencia.md`, H10; sondas d5, d6, d7 y ed4). Una espera de un vehículo USA o de una unidad China a sus repuestos **no aplica** cuando el proyecto de repuestos se cerró (`part_projects.closed_at`) o cuando
sus repuestos pasaron a stock (`part_items.surplus_at`): `docs/flujos-por-origen.md` §3.3 y §3.4, escrito a propósito. Quien tiene `parts.project.write` destraba así a una entidad de logística o de China **sin ninguna clave suya**, y
la entidad no se entera: ninguna pantalla lo decía, y nada quedaba en su bitácora. Un repuesto que aparece después de cumplida la espera (d7) tampoco frena —la espera se evalúa sólo al entrar a la fase (§3.2)— y tampoco se veía.
Cerrarlo costó **M**, no la **S** que decía la auditoría: son una migración con triggers y lectores, tres pantallas y una red de tests.

### Lo que NO se hizo: ninguna espera cambió de veredicto

Cerrar y pasar a stock se siguen permitiendo con `parts.project.write`, sin otra clave y **sin que la base pida confirmar** (la confirmación es de la pantalla: un `PATCH` directo no la pasa, y para eso está la bitácora). Las tres RPC de cambio
de fase (`change_vehicle_state`, `change_china_unit_state`, `change_part_item_state`), `vehicle_waits`, `china_unit_waits`, `_vehicle_parts_wait_facts`, `_china_unit_parts_wait_facts`, `mark_part_item_surplus` y `trash_vehicles` **no se redefinen**
(un test lo fija leyendo la migración). `state_transition` de `rbac-smoke` es idéntica y la seed no cambia.

### Decisión 1 — la fila va en la bitácora de auditoría, no en el historial de fases (el pedido decía «el historial que ya muestra la ficha»)

El pedido pidió que «el historial de esa entidad» registrara quién, qué hizo y cuántos repuestos quedaron sin llegar, anclado en «el historial que ya muestra la ficha». Ese historial es `vehicle_state_history` /
`china_unit_state_history`, y un precedente existe: `mark_part_item_surplus` deja una fila «sin cambio de fase» (`from = to`, con nota) en el historial **del repuesto**. Para el vehículo y la unidad **no se hizo**, y se avisa porque es lo único
en que la entrega se aparta de la letra del pedido: **esa tabla es también el reloj de la fase**. `logistics_chain_summary.state_entered_at` (los días en la fase de la cadena) y `days_in_state` de las dos alertas de demora (USA y China) son
`max(changed_at)` de las filas que llegan a la fase actual; una fila nueva los reiniciaría **justo cuando alguien le destraba la espera a la entidad**, es decir, escondería la demora que el atajo acaba de causar. Evitarlo era tocar esos lectores
—otros huecos— o aceptar el efecto. La fila va en **`audit_logs`** (la «bitácora» de este repo: `actividad`, `china_quote_units_set`, `china_container_transport_updated`), con `target_table = 'vehicles' | 'china_units'` y `target_id` = la entidad,
que no es el reloj de nadie y no se borra. La sonda lo mide: una entrada de historial con fecha fija, antes y después de cerrar: mismas filas, misma fecha, misma fase (y un test fija que la migración no escribe en esas dos tablas).
Si el dueño prefiere la fila **en** el historial de fases, el costo es adaptar los cuatro lectores del reloj para que ignoren las filas `from = to`; no se hizo por el costo y porque no estaba pedido.

### Decisión 2 — qué es «una espera que se levanta» (la misma definición en la bitácora y en la confirmación)

`_parts_wait_lift_rows` (interna): la entidad está **en curso** (fase actual no final; un vehículo, vivo); la espera es **bloqueante** y su fase, **activa**; la entidad **todavía no llegó** a esa fase
(`_vehicle_reached_state` / `_china_unit_reached_state` = `pending`: a una fase que ya pisó no le importa); **hoy frena** (`_*_parts_wait_facts`: aplica y tiene repuestos pendientes); y la acción la deja sin frenar. Cerrar el proyecto hace que
no aplique; pasar a stock un repuesto sólo la levanta si **ese** era el único pendiente (quedan 0 pendientes). Pasar a stock uno de dos pendientes, o uno que ya llegó, no levanta nada y **no escribe**. Una espera que sólo avisa no frenaba y no se registra.
Los números de la fila son los de **antes** de actuar («0 de 2»), por eso los tres triggers son `BEFORE UPDATE OF` (`part_projects.closed_at`, `part_items.surplus_at`, `vehicles.deleted_at`): cubren toda puerta —el cierre es un `UPDATE`
directo, sin RPC— y, si la sentencia se rechaza, la fila se va con ella.

La fila: `flow_wait_lifted` (valor de `log_action` en su propio archivo, 55P04), una **por entidad**, con `new_data` = `{cause: project_closed | parts_to_stock | vehicle_trashed, project_id, label, waits: [{state, waits_for, total, arrived,
ended, pending}], closed_at | item_id + note}`. `actor_id` es quien actuó.

### Decisión 3 — la confirmación es de la pantalla y no pide otra clave

`part_wait_lift_preview(project, item?)` calcula lo mismo antes de actuar (gate `parts.project.read`; `42501` sin ella; un repuesto de otro proyecto, `23514`). Repuestos la usa en **Cerrar proyecto** (el diálogo de siempre, más la lista
«Destraba al vehículo X, que espera «Instalado» para pasar a «Chapería finalizada»: llegaron 0 de 2.») y en **Pasar a stock** (después de la nota, sólo si ese repuesto era el que faltaba). Sin nadie a quien destrabar, **el diálogo es
exactamente el de hoy**. Si la consulta falla, la pantalla no sigue (`toast` con el error): preferimos no actuar a actuar sin ver. `useConfirm` ganó un `details?: string[]` opcional y aditivo.

### Decisión 4 — el panel de la ficha

`vehicle_wait_status` y `china_unit_wait_status` (DEFINER; gate `can_access_vehicle_logistics` / `china.unit.read`; acotados a los ids de la página) devuelven, por espera de una fase **activa que la entidad todavía no pisó**: si frena, si ya se
cumple, o si **no aplica y por qué** (`closed`, `all_stock`, `no_project`, `no_parts`), con quién y cuándo; y, por espera bloqueante de una fase **que ya pisó o pasó** que hoy tiene repuestos pendientes, la fila de **d7**. El texto de d7 es
neutral a propósito («hoy faltan N de M: se agregó o volvió un repuesto que todavía no llegó. No lo frena»): sirve igual para un repuesto nuevo, uno que volvió del stock, un proyecto reabierto y una espera configurada después de entrar.
`vehicle_waits` y `china_unit_waits` (los que lee la cadena, la bandeja y el «Falta …») **no se tocaron**. No devuelven vehículos en la papelera ni entidades en una fase final, ni descripciones, precios o proveedores.
El «quién» sale de la bitácora (`closed_by_name`) y de `part_item_surplus_marked` (el último repuesto a stock): **un cierre que no destrabó a nadie no se audita**, así que ahí el panel dice la fecha y no la persona.

**El panel no muestra todo lo que la base devuelve** (se ajustó la pantalla, no un test). La primera versión listaba toda espera configurada por delante de la entidad: también «se cumple», «sólo avisa» y «sin proyecto». La suite completa lo
cazó: `e2e/flujos-esperas-toleradas.spec.ts` (E1, **existente**) mide que una espera insertada a mano **no cambia ninguna pantalla —la ficha de un vehículo entre ellas—** cuando no tiene efecto, y la ficha mostró un «se cumple» por cada fase de la cadena. Ese test **no se
tocó**: el pedido sólo exige explicar «cerrado» y «a stock» y avisar d7, y un panel que se llena en cuanto hay esperas configuradas deja de verse igual que sin ellas. Hoy `buildWaitEntries` (`src/lib/entity-waits.ts`) deja sólo: lo que **frena**,
el **d7**, y el «no aplica» de una espera **bloqueante** por **cierre** o por **stock** (`classifyWaits` sigue clasificando las cinco clases). Quedan afuera lo cumplido, lo que sólo avisa y «sin proyecto» / «sin repuestos»: la entidad que nunca tuvo qué
esperar no tiene nada que explicar. Los lectores de la base siguen devolviendo todo (la sonda lo mide); el recorte es de TypeScript.

### Decisión 5 — el atajo en el otro sentido: existe una vez (la papelera de un vehículo USA), y no para China

Se buscó qué cosa del vehículo o de la unidad apaga la espera de un repuesto. Una fase de Repuestos espera «el vehículo en X» (`part_state_requirements.wait_vehicle_state_id`) y **no aplica** si el vehículo no se puede leer
(§3.3: «USA en la papelera, o purgado»). Entonces:

- **Mandar un vehículo USA a la papelera sí lo apaga.** Se lo trató igual: un trigger `BEFORE UPDATE OF deleted_at` deja en la bitácora **del vehículo** una fila `vehicle_trashed` (por fase de Repuestos que esperaba y fase del vehículo
  esperada, cuántos repuestos); `vehicle_trash_wait_preview` alimenta una frase en la **confirmación de la papelera** («2 repuestos de «Listo» dejan de esperar que el vehículo llegue a «Chapería finalizada» mientras esté en la papelera»);
  y la ficha del proyecto de repuestos dice que las esperas al vehículo no aplican mientras no se pueda leer. La frase sólo se agrega a los vehículos que se pueden mandar (en uno bloqueado no hay nada que apagar). No hay casilla nueva: la de reconocer advertencias que ya existía lo cubre (un vehículo con repuestos en curso siempre trae
  `repuestos_en_curso`). `trash_preview`, `trash_vehicles` y el fingerprint no se tocaron: es una llamada aparte, y si falla la vista previa sigue igual. Un lote automático (`kind = 'bulk'`) excluye los vehículos con repuestos en curso, así que
  nunca llega a este trigger.
- **China: no existe.** `china_units` no es raíz de la papelera y `delete_china_unit` rechaza borrar una unidad con proyecto (`23514`; §2.5).
- Desvincular el proyecto (`part_projects.vehicle_id` → `NULL`) también apaga la espera, pero lo hace **Repuestos**, no el vehículo; no entra en «el otro sentido». La purga (la FK `SET NULL`) llega 30 días después de la papelera, ya registrada.
  Restaurar tampoco se registra: las esperas vuelven a aplicar solas.

### Lo que se vio y no se tocó

- **Reabrir un proyecto no se audita** (las esperas vuelven a aplicar solas, y d7 lo muestra si quedó un repuesto pendiente). **`part_projects` no tiene `closed_by`** ni auditoría de cierre en general: un cierre que no destraba a nadie sigue sin
  rastro. No estaba pedido.
- **H18 (nueva, sin evaluar): `catalog_vehicles` y `office_vehicles` tienen los `GRANT` de tabla que `vehicles` tenía antes de H15** (`INSERT`/`UPDATE` de tabla; 39 y 51 columnas escribibles, todas). Va con H16 y H17 en el paso de
  seguridad. Es lo que H15 ya había anotado; se lo sube a la lista de huecos de la auditoría.
- **H1–H9 y H11–H17 no se tocaron.**

### Los tests y controles existentes que cambiaron

**Ninguno.** Sólo hubo que agregar: `trash-readers.ts` (seis funciones clasificadas, como exige la Red 2), `manifest.ts` (las diez funciones de H10) y la etiqueta de la bitácora
(`ACTION_LABEL` / `ACTION_TONE`, exhaustivos por diseño).

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal): las dos migraciones aplicadas. `pnpm gen:types` y `pnpm gen:sql-snapshot` regenerados; `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings.
- **Tests:** `pnpm test` verde (**5807**; el único skip es el generador opt-in del golden de tarjetas). Nuevos: `repuestos/lib/parts-wait-lift.sql-parity.test.ts` (34 casos sobre la sonda
  `test/sql-parity/parts-wait-lift-probe.ts`: **cierra el proyecto y pasa repuestos a stock con un vehículo y una unidad esperando y encuentra la fila en su bitácora**; la fase y el historial de fases intactos; antes de cerrar la RPC de
  cambio de fase rechaza, después pasa, al reabrir rechaza otra vez; la vista previa da los mismos números que la fila; los cuatro motivos de «no aplica»; d7; la papelera; los gates; el ACL de las diez funciones; los tres triggers),
  más los de `actividad` (`flow-wait-lift`), `entity-waits`, `use-confirm`, `wait-lift`, las dos actions y los tres componentes.
- **`pnpm verify:leaks`: 713 OK · 0 FAIL** (los 679 de antes y **F41**, 34). F41 mide: la vista previa (42501 sin `parts.project.read`, 23514, uno de dos pendientes no destraba); que la bitácora **no se fabrica por la API** (ni el asesor ni el
  dueño); que un asesor sin `parts.project.write` no cierra nada ni escribe; que el admin cierra y queda la fila con él, la causa y los números de antes, sin mover la fase ni el historial; que reabrir no escribe; el stock (el primero no, el último
  sí); China; que sólo owner y admin leen la fila; el gate del panel (un asesor que no registró el vehículo no ve ni cuántos repuestos; el que sí lo registró, el suyo y no el ajeno aunque lo pida junto); que ningún lector tiene una columna de
  descripción, precio, proveedor, nota o cliente, ni la filtra en una celda; la papelera; y que `authenticated` no ejecuta las internas ni los triggers y `anon` ninguna de las diez.
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de cualquier e2e: sin diferencias (`baseline.csv` y `baseline-policies.sql` idénticos; `state_transition` idéntica; cero residuo de filas).
- **e2e:** `e2e/espera-destrabada.spec.ts` (7): la confirmación de cerrar con la lista y el «0 de 2», cancelar no cierra, confirmar cierra y la ficha explica «No aplica: el proyecto de repuestos se cerró el … por …»; el diálogo de siempre cuando el
  repuesto ya llegó; la unidad China; pasar a stock de a uno (el primero sin preguntar, el último con confirmación); D7; y la papelera (la frase en la confirmación, la fila y la nota del proyecto). **La suite completa, 242 de 242** (22,0 min, una sola corrida limpia, sin reintentos; los 235 de antes más `e2e/espera-destrabada.spec.ts`, y el test de setup), sobre un `db reset` limpio con kong reiniciado. **Una primera corrida dio 241 de 242**: falló el
  test existente `flujos-esperas-toleradas.spec.ts` (ver la «Decisión 4»), y se corrigió el panel, no el test; la segunda es la que vale.

## 2026-10-05 — Se revoca la política del 2026-09-23: embarques y declaraciones vuelven a verse (H12, H14)

**Qué se decide.** La política «Embarques y Declaraciones no son secciones visibles de la aplicación» (2026-09-23) queda **revocada**. Los dos modelos nuevos —embarques como vista sobre el
transporte (paso de Embarques, 2026-10-05) y declaraciones atadas a las fases y a los requisitos (paso de Nacionalización, 2026-10-05)— ya son coherentes con la configuración, así que lo que
se escondió mientras no lo eran vuelve. Es el último paso de la auditoría de coherencia (`docs/auditoria-coherencia.md`, §3, H12 y H14, ambos **cerrados**).

**Esa política nunca tuvo entrada en este archivo.** Vivía sólo en `src/features/logistica/README.md` (líneas 18–33 entonces) y salió entera en un commit, `015e6cab` (2026-09-23, 76 archivos,
+579 −2193, sin migraciones). `DECISIONES.md` salta del 2026-09-21 al 2026-10-01. Esta entrada es, a la vez, la revocación y el único lugar donde la política queda anotada.

### Las decisiones del dueño de hoy

- **Vuelven**: el menú de Logística, los enlaces de ida y vuelta y «Pertenece a».
- **No por ahora**: Bandeja, Medición, Dashboard, el explicador del flujo y Contactos. Siguen sin proyectar embarques ni declaraciones, pero ya no por una política: por decisión del dueño, y «por ahora».
  Sus README lo dicen así.
- **Vuelve el aviso de plazo de tributos** (`customs_tax_due`), sin el filtro de `notification-visibility` en las tres vías (campanita, listado y push).
- **Se borra el aviso de llegada estimada de embarque** (`shipment_eta_due`).
- **Logística se abrirá por clave en el paso siguiente.** En éste la sección sigue por rol (`(logistica)/layout.tsx`), las RPC de cambio de fase no se tocan y `state_transition` queda idéntica.
- **Los destinatarios del aviso de tributos —dueño y admin, por rol— se revisan en el paso que abre Logística por clave.** Hoy `notify_customs_tax_due` manda a `profiles.role in ('admin','owner')`,
  activos y no bloqueados; cuando la sección entre por clave, quién recibe el aviso tiene que salir de la misma clave y no del rol. Queda anotado acá y en el README de logística («Alertas»).

### Qué volvió, y cómo

- **El menú** (`LogisticsSidebar` y el cajón móvil): un grupo «Se agrupan en» con «Embarques» (la vista del paso de Embarques) y «Declaraciones», que lleva «N vencidas» —en rojo— sólo si hay
  (`getOverdueDeclarationsCount`, la misma definición de «pagada»).
- **Los enlaces de ida y vuelta**: la ficha de logística tiene otra vez la tarjeta «Pertenece a» (el grupo de embarque por referencia y la declaración activa con su plazo), la ficha `/vehiculos/usa/[id]`
  las filas «Embarque» y «Declaración», y «¿Dónde está?» la fila «Pertenece a». Desde la hoja del grupo y desde la declaración se vuelve a la ficha del vehículo.
- **La cadena**: la columna «Pertenece a» y los filtros «Embarque», «Declaración» y «Canal de aforo» como controles. «Declaración» es un control nuevo: antes de `015e6cab` sólo existía el parámetro.
- **El aviso de tributos** (`20261005190000`): se programa por migración (`cron.schedule` hace upsert por nombre, así que da igual si en producción el job seguía programado) a las 12:40 UTC.

### Decisión 1 — `p_shipment_id` recibe una referencia, y no se renombra

`?embarque=` filtra por la **referencia** de embarque (`vehicle_transport.booking_reference`, sin distinguir mayúsculas ni espacios), que es la clave del grupo. El argumento de la RPC se sigue llamando
`p_shipment_id`: **renombrarlo cambia la firma** de `logistics_chain_scope` y de las dos que se lo pasan (`logistics_chain_summary` y `logistics_document_coverage`), y con ella los tipos generados, las
llamadas de TypeScript y las pruebas que fijan esa firma, a cambio de un nombre. El costo es un nombre que miente; se paga con tres cosas: el `COMMENT` de `logistics_chain_scope` lo dice en la primera
línea de lo que cambió, el comentario de la función lo repite junto al predicado, y esta entrada. Ya no se castea a uuid.

Para eso las dos vistas, `logistics_vehicles` y `logistics_vehicles_scoped`, ganan **una columna al final**, `shipment_reference` (18 en vez de 17: las dos tienen que proyectar siempre las mismas). Una URL
vieja con el id de un embarque (`?embarque=<uuid>`) se traduce a su referencia leyendo `shipments.reference` —la tabla congelada se sigue leyendo para esto, y sólo para esto— o se ignora si ese embarque no
existe; la traducción vive en el servidor, en un solo punto, porque `parseLogisticsFilters` es puro.

**`logistics_vehicles.active_shipment_id` queda como resto sin lector.** Sigue saliendo de `shipment_vehicles` (congelada) y, después de este cambio, **ningún archivo de `src/` lo lee** (ni el `select`
ni los `.eq`/`.is` de la lista, las carpetas y Medición, ni el campo del tipo de fila; verificado con `grep`). Estrictamente no es «nadie»: la une con `shipments` `logistics_admin_operations_facts` (SQL),
pero Dashboard sólo lee de esa función `document_type_id` y sus otros campos, y **ninguna columna `shipment_*` de ella tiene lector en `src/`**; el script `verify:chain-scale` ejercita la función. No se
borra la columna, por lo pedido: borrarla cambia las dos vistas y obliga a decidir qué hace esa función.

### Decisión 2 — «Fuera su tipo» no se pudo cumplir: el valor del enum se conserva

El pedido era borrar la función del aviso de llegada estimada, su cron y **su tipo**. Lo último no se puede: `shipment_eta_due` es un valor del enum `notification_type`, y Postgres no quita un valor de un
enum sin recrear el tipo y reescribir la columna de la tabla que más crece del proyecto; además la seed (`07_actividad.sql`) inserta una fila de ese tipo y la seed no cambia, y el pedido mismo exige que las
notificaciones viejas de ese tipo «sigan sin mostrarse», o sea que existan. Se borró `notify_shipment_eta_due()` y se desprogramó su job (por nombre y por comando: en producción no se sabe si estaba
programado ni con qué nombre); el valor, su etiqueta (`notificationTypeLabel`, exhaustivo por diseño) y el filtro por tipo quedan como legado. `app_settings.logistics_eta_warn_days` y el argumento
`p_eta_warn_days` de la Bandeja quedan sin uso (cambiar esa firma es otro paso). Las filas que apuntan a `shipments` también se siguen ocultando; las que apuntan a `customs_declarations` ya no.

### Decisión 3 — El aviso de tributos no miraba el pago, y ahora sí

El cuerpo vigente de `notify_customs_tax_due` (20260918130000) no miraba si la DUI estaba pagada: habría insistido todos los días por una ya pagada. Leer «la misma definición de “pagada” que el paso 6»
es un **cambio de comportamiento**, no un cambio de lector: la función salta las declaraciones que `logistics_customs_tax_status()` da por `pagado`, con un `coalesce` a `sin-pago` (una DUI nunca se da por
pagada por ausencia de dato). El aviso abre la declaración: `refHref` y los dos service workers resuelven `customs_declarations` a `/logistica/declaraciones/[id]` (antes ese `ref_table` no tenía destino).

### Decisión 4 — Los restos de H12

- **Columnas de `logistics_inbox_facts` sin lector, fuera**: `customs_overdue`, `customs_declaration_id`, `customs_dui_number`, `customs_tax_due_date`, `shipment_pending`, `shipment_id`, `shipment_reference` y
  `shipment_eta`. Cambia el tipo de retorno, así que son `DROP` + `CREATE`, y arrastran a `logistics_inbox_summary` (de cinco hechos a tres) y a `logistics_inbox_rows`. **Las firmas de entrada no cambian**
  (incluido `p_eta_warn_days`, que ya nadie usa). El badge y la Bandeja no cambian: leían sólo `in_chain`, `has_next` e `is_blocked`.
- **La papelera deja de leer `shipment_vehicles` para decir «en un embarque»**: `_trash_preview` (la advertencia `embarque_activo`) y `trash_bulk_candidates` (U7). «En un embarque» pasa a ser **tener
  referencia de embarque en `vehicle_transport` y estar en curso** (fase no final). El código y el texto de la advertencia no cambiaron. Se medía en dos puntos que podían moverse —el golden
  `trash-parts.pre-b11.json` y `emptyOnFreshSeed` de la sonda de candidatos— y **no se movió ninguno**, aunque 27 de los 70 vehículos de la seed ya traen referencia.
- **No se tocó**: `_trash_purge_one` (cuenta las filas que el `CASCADE` borra al purgar: no dice «en un embarque») ni `web.portal_snapshot` (el portal público).
- **H14**: ningún 308 cae en una ruta oculta, porque no hay ruta oculta; los destinos de los cinco 308 existen y los mide `e2e/menu-embarques-declaraciones.spec.ts`.

### Lo que se vio y no se tocó

- **`logistics_admin_operations_facts` (Dashboard) todavía une `shipments` por `active_shipment_id`** y `web.portal_snapshot` lee `shipment_vehicles`: dos lectores de la entidad congelada que la revocación
  no alcanza (Dashboard sigue sin proyectar embarques «por ahora»; el portal público es otra superficie).
- **`logistics.shipment.write` sigue nombrada en la matriz de Roles** y ya no controla ninguna escritura (H11, pendiente: quitarla toca cuatro listas de `rbac-smoke`).
- **`public/sw.js` resuelve un aviso de `vehicles` a `/vehiculos/<id>`** y `src/app/api/sw/route.ts` a `/vehiculos/usa/<id>`: el service worker de desarrollo y el de producción difieren en ese destino desde antes de
  esta entrada. `service-workers.test.ts` no lo mide (sólo mide `china_units` y los casos nuevos).
- **`CLAUDE.md` ya no cita `getVehicleActiveShipment`** como ejemplo de lo que `vehiculos` consume de `logistica` (el hueco que anotó la auditoría estaba corregido).

### Los tests y controles existentes que cambiaron

- `logistica/lib/logistics-ui-visibility.test.ts`: de «el menú **no** tiene Embarques ni Declaraciones y el panel de filtros es exactamente fase/antigüedad/documentos» a lo contrario (el menú los tiene, con el
  badge de vencidas; el panel suma Embarque, Declaración y Canal de aforo).
- `notificaciones/lib/notification-visibility.test.ts`: `customs_tax_due`/`customs_declarations` pasa de oculto a **visible**; `shipment_eta_due` y lo que apunta a `shipments` siguen ocultos (legado).
- `app/api/push/webhook/route.test.ts`: el caso de `shipment_eta_due` pasa sin tocar; sólo cambió el nombre, y se sumó el caso del push de tributos.
- `test/sql-parity/trash-readers.ts` (la Red 2): `_trash_preview` y `trash_bulk_candidates` cambian `shipment_vehicles` por `vehicle_transport`; se borra la entrada `notify_shipment_eta_due`.
- `trash-parts-probe.ts` y `trash-bulk-candidates-probe.ts` (y sus tests): `w_ship` y `u7` se fabrican con la referencia en `vehicle_transport`; assert y golden intactos. Controles nuevos: referencia con el vehículo
  en una fase final, referencia en blanco y una fila congelada sin referencia **no** son «en un embarque».
- `trash-children-probe.ts` (y su test): un solo notificador de cron (tributos) en vez de dos; la categoría de gasto del fixture ya no puede ser la marcada de tributos (la DUI se daría por pagada).
- `logistica/lib/customs-tax-paid.sql-parity.test.ts`: quien delega «pagada» deja de ser `logistics_inbox_facts` y pasa a ser `notify_customs_tax_due` (y `logistics_customs_overdue_count`).
- `scripts/verify-inbox-partition.ts` (oráculo de tres hechos; se retira la regresión 5b), `scripts/verify-chain-scale.ts` (el filtro por referencia) y `scripts/rbac-smoke.sql` (la fila de la función borrada;
  `baseline.csv` una línea menos, con su fila en el historial de `docs/rbac/README.md`).
- `logistica/lib/chain-groups.test.ts`: el fixture cambia `activeShipmentId` por `shipmentReference`, sin cambiar lo que mide.

### Verificación

- `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal), kong reiniciado: la migración `20261005190000` aplicada (el job `logistics-customs-tax-due` queda programado, `notify_shipment_eta_due`
  borrada, `logistics_vehicles` con 18 columnas). `pnpm gen:types` y `pnpm gen:sql-snapshot` regenerados; `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings.
- **Lo que podía obligar a parar no se movió**: el golden `trash-parts.pre-b11.json` y `emptyOnFreshSeed` de la sonda de candidatos pasan sin tocarse (27 de los 70 vehículos de la seed ya traen referencia de embarque).
- **Tests:** `pnpm test` verde (**5859**; el único skip es el generador opt-in del golden de tarjetas). Nuevos: `logistica/lib/customs-tax-notice.sql-parity.test.ts` (12, sobre la sonda
  `test/sql-parity/customs-tax-notice-probe.ts`: **el aviso inserta y se ve** —sin pagar, vencida hace poco, parcial y venciendo hoy avisan a cada destinatario; pagada, lejana y vencida hace más de 30 días no;
  una segunda corrida no duplica; el texto; `ref_table` pasa `isNotificationVisible` y `refHref` abre la declaración—, y lo retirado: la función ya no existe, ningún job la llama, el valor del enum se conserva, la ACL),
  `logistics-filters.test.ts`, `belongs-to.test.ts`, `legacy-shipment-param.test.ts`, y los casos nuevos de `notification-href`, `service-workers` y el push de tributos.
- **`pnpm verify:leaks`: 734 OK · 0 FAIL** (los 713 de antes, los 21 de **F42**). F42 mide: que `shipment_reference` no le muestra a un asesor la referencia de un vehículo que no ve; que el filtro por
  referencia no es un oráculo (el asesor que pide la de un vehículo ajeno cuenta cero, el dueño la encuentra sin distinguir mayúsculas ni espacios, un uuid viejo no rompe nada); que el aviso de tributos llega a
  dueño y admin y a ningún asesor, no avisa por una DUI pagada y nadie lo ejecuta por la API; que lo retirado no queda; y la advertencia `embarque_activo` de la papelera.
- **`rbac-smoke --check`** sobre `db reset` limpio, antes de cualquier e2e: **una línea menos** en `baseline.csv` (`notify_shipment_eta_due`, la función borrada), con su fila y su sección en el historial de
  `docs/rbac/README.md`; `baseline-policies.sql` idéntico; **`state_transition` idéntica**; cero residuo de filas. `verify:inbox` y `verify:chain-scale` en verde (el primero con el oráculo de tres hechos, el
  segundo con el filtro por referencia).
- **e2e:** `e2e/menu-embarques-declaraciones.spec.ts` (6): el menú tiene «Embarques» y «Declaraciones»; **menú → una declaración → un vehículo → de vuelta a la declaración por la fila «Declaración» de la ficha, y lo
  mismo con un embarque**; «Pertenece a» de la ficha de logística lleva a los dos destinos; La cadena trae la columna y filtra por la referencia (en minúsculas); los 308 de compatibilidad llegan a una ruta que existe (H14).
  **La suite completa, 248 de 248** (23,0 min, una sola corrida limpia, sin reintentos; los 242 de antes más los 6 nuevos), sobre un `db reset` limpio con kong reiniciado.

## 2026-10-05 — La sección Logística se abre por clave (H11)

**Qué se decide (el dueño).** `(logistica)` deja de entrar por ROL (dueño y admin) y entra por CLAVE: alguien con un rol adicional —por ejemplo «Encargado de logística», sobre un asesor— trabaja La
cadena, Embarques y Declaraciones según sus claves, y no ve ni toca nada más. **Revierte la decisión abierta #7 de `docs/flujos-por-origen.md` §14**, que se había respondido «no se abre». Cierra H11
de `docs/auditoria-coherencia.md`. Migración `20261005200000_logistics_section_by_key.sql`.

### El mapa de claves

- **`logistics.section.read`** («Entrar a la sección Logística»), clave nueva, para dueño y admin. Sola, abre Bandeja del día, La cadena, ¿Dónde está?, Embarques, Declaraciones y Archivos **en modo
  lectura y dentro del alcance**. Embarques, Declaraciones y Archivos entran con ella y no con su clave de escritura —ajuste del dueño al plan—: «Pertenece a», en La cadena y en la ficha, enlaza al
  embarque y a la declaración, y **ningún enlace de la sección puede llevar a una pantalla que quien mira no puede abrir**.
- **Las claves de escritura habilitan las acciones, no la entrada**: `transport.write` (editar el transporte, crear un embarque, sumar o sacar vehículos), `customs.write` (declaraciones),
  `document.write`, `expense.write`, `margin.read`, y mover por `state.transition.any` (o por las listas de roles de cada fase, como siempre).
- **Medición** pide además `logistics.read.all`: son agregados de toda la operación. Sin la clave, el ítem no aparece y la página da 404.
- **El alcance** es el de `can_access_vehicle_logistics`: los vehículos propios, o todos con `logistics.read.all`. Un asesor sin claves de logística sigue sin ver la sección.
- **La entrada y el menú usan las claves EFECTIVAS** (con la perspectiva), como China y Repuestos; **el alcance, las REALES**, como la base. El ítem «Logística» del menú principal pasa de `roles` a
  `permission`.

### Lo que confiaba en «sólo entran dueño y admin», y cómo se cerró

- **El alcance en TypeScript iba por rol** (`logisticsRelationFor(role)`: `role === 'advisor'` ⇒ propios). Un aditivo con `read.all` quedaba recortado en La cadena y no en las tablas. Pasa a la clave.
- **`logistics_chain_scope` (INVOKER) tomaba el booleano `p_scoped` del cliente**: con `false`, los conteos de toda la cadena para cualquiera. Ahora «todos» lo da `read.all`: el booleano sólo puede
  pedir menos. **Sin identidad** (`postgres`, `service_role`: el servidor, una sonda, un cron) vale el booleano como antes: no hay a quién recortar y la RLS tampoco aplica (`flow-waits-probe` corre así).
  Lo heredan La cadena, la Bandeja, las tareas de Archivos y la cobertura de Medición.
- **Tres DEFINER con la clave como único gate**: `get_vehicle_margin`, `delete_vehicle_document`, `delete_vehicle_expense`. Suman `can_access_vehicle_logistics`; fuera del alcance contestan lo mismo que
  sin la fila («Sin permisos» / «… no encontrado»).
- **Las políticas de escritura de `vehicle_transport`, `vehicle_expenses`, `vehicle_documents` y `customs_declaration_vehicles` eran sólo la clave**: el `INSERT` aceptaba cualquier `vehicle_id`. Suman
  `can_access_vehicle_logistics(vehicle_id)` (se ALTERAN, no se reemplazan).
- **Editar o borrar una DUI** exige ver todos sus vehículos vivos (`customs_declaration_in_full_scope`, DEFINER porque desde la política la tabla puente ya viene recortada): número, plazo y despachante
  son de la DUI. Mismo criterio que `set_vehicle_shipment_transport` para el transporte de un grupo.
- **La ficha `/logistica/vehiculo/[id]` no miraba el alcance**: cabecera, historial y `StateChanger` de cualquier vehículo. Da 404 sin `can_access`.
- **Los buscadores de «Agregar vehículo»** (embarque, declaración) leían `vehicles`, de lectura abierta: ofrecían vehículos ajenos. Sin `read.all` buscan en `logistics_vehicles_scoped` (el servidor les
  baja `scopedSearch`: el lint prohíbe consultar permisos desde el navegador). Y los lotes de fase de embarque y declaración verifican el alcance de cada id en el servidor antes de llamar a
  `change_vehicle_state` (ver H20).
- **«Avanzar»** en Bandeja y La cadena iba por rol: suma `logistics.state.transition.any`. Los comentarios que decían que esa clave no existía se corrigieron.
- **`/api/logistica/chain`** no pasa por el layout: repite el gate de la sección.
- **Contactos**: `contact_companies` se lee por rol (dueño y admin), y el rol adicional veía vacíos los desplegables de despachante y proveedor y el nombre del despachante. Dos DEFINER de sólo id y
  nombre: `logistics_contact_options()` (las compartidas, con `customs.write` o `expense.write`) y `logistics_contact_names(ids)` (el nombre de una empresa que figura en algo que quien llama ve). La
  política del directorio no se tocó. El enlace «Administrar navieras» de Declaraciones (a `/configuracion/contactos`, por rol) sólo se ofrece a dueño y admin.
- **Los enlaces de entrada**: la ficha `/vehiculos/usa/[id]` enlaza a `/logistica` (detalle, grupo, declaración) con la clave de la sección **y** el vehículo al alcance.

### El aviso de plazo de tributos

Los destinatarios pasan de «dueño y admin, por rol» a **quien tiene `logistics.customs.write`, `logistics.section.read` y ve esa DUI** (`read.all`, o alguno de sus vehículos vivos a su alcance: el
mismo criterio que la política de lectura de la DUI), activo y no bloqueado. **La sección es parte de la regla, y no estaba en el pedido literal** («la clave de declaraciones con alcance sobre esa
DUI»): el aviso enlaza a `/logistica/declaraciones/[id]`, y sin la clave de la sección ese enlace no abre. Con el mapa de arriba, `customs.write` sin la sección no tiene pantalla donde usarse. Como el
cron corre sin identidad, «tiene la clave» y «a su alcance» de OTRO usuario los resuelven dos internas nuevas, `_user_has_permission` y `_user_can_access_vehicle_logistics`, sin `EXECUTE` para la
aplicación; su paridad con `has_permission` y `can_access_vehicle_logistics` bajo la identidad de cada usuario la mide F43. En el seed los destinatarios no cambian (dueño y admins).

### `logistics.shipment.write` se retira

Desde el paso de Embarques no controlaba nada (`shipments` y `shipment_vehicles` congeladas; ninguna política ni función la nombra, y en TypeScript sólo estaba en `PermissionKey`). Se borran sus
concesiones —también las de roles adicionales en producción— y la fila del catálogo. Sale de las cuatro listas de `rbac-smoke.sql`.

### El bloque «Flujos» de `/configuracion/roles`

Suma una tabla «Logística» (H11, la parte S): **Sección** (si entra, a qué pantallas, y el alcance), **Transporte**, **Embarques** y **Declaraciones** (qué ve en la sección y qué edita). La nota deja
de decir «por rol». Lo calcula `describeRoleInFlows` con las mismas claves que el layout, el menú y la base; lo miden `role-flows.test.ts`, el e2e y F43.

### Cómo se mide

- **F43 de `pnpm verify:leaks`**: un rol adicional sobre un asesor con las 2⁸ combinaciones de las ocho claves de la sección, contra 25 lectores y escrituras (tablas, La cadena, Bandeja, Archivos,
  Medición, Embarques, Declaraciones, contactos, los tres DEFINER, los `INSERT`/`UPDATE`, el aviso de tributos y la paridad de las dos internas); y, por cada usuario del seed, que «propios» de La cadena
  sea exactamente `can_access_vehicle_logistics` (si no, una fila enlazaría a una ficha que da 404).
- **`e2e/logistica-por-clave.spec.ts`**: el dueño crea el rol en `/configuracion/roles` con sólo la clave de la sección; el asesor ve lo suyo en las cinco pantallas sin ningún botón que escriba, no ve
  Medición ni la ficha ajena; con la clave de transporte, sumada desde la misma pantalla, edita el transporte de su embarque. Un asesor sin claves no ve la sección.
- **Tests que cambiaron** (aprobados en el plan): `role-flows.test.ts` (la nota por clave y la tabla nueva), `customs-tax-notice.sql-parity.test.ts` y su sonda (destinatarios por clave y alcance, con
  dos roles adicionales), las etiquetas de F42 sobre el aviso, `trash-readers.ts` (tres DEFINER nuevos clasificados) y `rbac-smoke.sql` con su baseline (historial en `docs/rbac/README.md`).
  `state_transition` idéntica.

### Lo que se vio y no se tocó

- **H20 (anotado, sin arreglar; va al paso de seguridad con H16, H17 y H18)**: `change_vehicle_state`, en la rama de `logistics.state.transition.any`, no mira el alcance: con la clave se mueve por la
  API cualquier vehículo por id. La sección no lo ofrece y sus lotes lo verifican en el servidor; la base, no.
- **La lectura del bucket `vehicle-files`** sigue abierta por bucket (decisión ya tomada, `DECISIONES.md`, B6).
- **La política de lectura de `vehicle_transport` para Repuestos** (`parts.project.read` y el vehículo con proyecto) hace que un rol con esa clave y la de la sección vea en Embarques vehículos fuera de
  su alcance de logística. Es lo que la base le deja leer; sus filas enlazan a `/vehiculos/usa/[id]`, que abre, y «Editar transporte» del grupo queda trabado si no ve a todos.
- **`advisorName`** de La cadena sale vacío para un lead ajeno (`lead_advisors` se lee por rol): con `read.all`, la columna no dice el asesor de un vehículo que no es suyo.
- **El drawer de una cotización** sigue enlazando a `/logistica/vehiculo/[id]` por rol (dueño y admin): no tiene las claves de quien mira, y abrirlo a otros pediría pasárselas por cada uno de sus seis
  montajes. Para dueño y admin el enlace abre; a un asesor con la clave no se le ofrece (de menos, nunca roto).
- **H19** (el portal y el Dashboard leen el embarque congelado) sigue abierto.

## 2026-10-05 — H19: el bloque «Embarque» del portal sale del transporte y de una fase; el Dashboard deja de leer el embarque congelado

`docs/auditoria-coherencia.md` H19; migración `20261005210000_portal_embarque_from_transport.sql`.
`shipments` y `shipment_vehicles` están congeladas desde el paso de Embarques (`20261005140000`) y dos
lectores fuera de `/logistica` las seguían leyendo: el portal del cliente (`web.portal_snapshot`) y el
Dashboard del admin (`logistics_admin_operations_facts`). El cliente veía para siempre las fechas del
momento del congelamiento —un embarque congelado `in_transit` decía «Llegada estimada: …» aunque la fecha
pasara y el vehículo llegara—, o no veía el bloque si su vehículo entró a un embarque después.

### Las decisiones del dueño

1. **«Llegó» sale de una fase, por una regla del flujo USA** —«Para el cliente, el vehículo llegó al entrar
   a: [fase]»—, en el bloque «Reglas» de `/configuracion/flujos` (`flow_settings.client_arrival_state_id`,
   `set_flow_client_arrival`). Se eligió la regla (opción C del plan) sobre una marca por fase (A) y sobre
   reusar «Cuenta como llegada para repuestos» (B): la llegada es una sola fase por flujo y una regla lo
   dice sin tener que impedir dos marcas, y repuestos y cliente pueden querer fases distintas. Si la fase se
   borra (FK `SET NULL`) o se jubila (`trg_vehicle_states_client_arrival_retired`, que audita) la regla
   queda vacía y el portal se comporta como sin marca. «Revisar» avisa si está vacía y hay vehículos con
   referencia de embarque. La seed no elige ninguna.
2. **`passed` y `ended` → sin bloque.** Un vehículo que pasó la fase sin entrar a ella, o que terminó en una
   fase final sin pisarla, no muestra «Embarque»: el contrato del sitio no puede decir «llegó» sin fecha, y
   dejar la llegada estimada sola era el mismo dato viejo que se cierra. No se inventa una fecha con la
   entrada a una fase posterior: rompería la regla de `flujos-por-origen.md` §3.3 («la fecha nunca sale del
   orden»).
3. **`logistics_vehicles.active_shipment_id` se borra** (el «resto sin lector» de H12): las dos vistas se
   recrean como en `20261005190000` y quedan en 17 columnas; ya no heredan los privilegios `Dxtm` de `anon`.
4. **El Dashboard pierde las diez columnas de embarque y declaración** de `logistics_admin_operations_facts`:
   las seis `shipment_*` leían la tabla congelada y las cuatro `declaration_*` no tenían lector.
   `getAdminOperations` nunca proyectó ninguna; el panel no cambió y nada pasó al modelo nuevo.

### El bloque, campo por campo (el contrato no cambia)

Hay bloque si el vehículo tiene referencia de embarque (`booking_reference` no vacía): es «estar en un
embarque», como antes `shipment_vehicles.removed_at IS NULL`. `zarpe` = `departed_at`, `eta` = `eta`,
`arribo` = la primera entrada a la fase de la regla en el día de Bolivia (`_vehicle_reached_state`, sólo si
da `arrived`). `estado` = `arrived` con arribo, si no `in_transit` con zarpe hasta hoy, si no `planned`;
`closed` ya no sale (el sitio no lee `estado`). Las fechas pasan de `timestamptz` a `date`; el sitio formatea
en UTC y el texto es el mismo. El portal no ganó ningún campo: lo fija la sonda sobre todo el seed. Detalle
en `docs/web-publica.md`.

### Despliegue: dos pasos que van juntos

- **Antes de desplegar: correr `scripts/medicion-a3-vehicle-transport.sql` en producción** (ya es el
  paso 2.2 de `docs/despliegue-repuestos.md`). Producción todavía no tiene `vehicle_transport`: A3 y el
  congelamiento entran en el mismo despliegue, y el zarpe y la llegada estimada que el portal muestra desde
  H19 son los que copia el backfill de A3 desde el embarque activo de cada vehículo. Su resultado 2
  (vehículos con más de un embarque activo) tiene que dar 0; si no, el backfill se queda con el más reciente
  y el cliente ve las fechas de ése. El backfill **no** copia `arrived_at`: la llegada sale sólo de la regla.
  (En el plan se habló de ediciones del embarque entre el 1 y el 5 de octubre que no llegaban al
  transporte: eso pasó sólo en bases locales, donde A3 se aplicó antes del congelamiento; en producción no
  hay tal ventana.)
- **Justo después de desplegar: elegir en «Reglas» la fase de llegada para el cliente**
  (`/configuracion/flujos` → USA → Ajustes del flujo → «Llegada para el cliente»). Hasta entonces la regla
  está vacía y el portal muestra «Salió el X. Llegada estimada: Y.» donde hoy dice «Llegó a destino el…»
  (medido sobre todos los leads del seed antes y después del reset). Hasta que alguien la elija, «Revisar»
  lo avisa en la pantalla de flujos.

### Cómo se mide

- **`test/sql-parity/portal-embarque-probe.ts`** y su test: antes (la subconsulta de `20260912190000` sobre el
  embarque congelado, evaluada en línea) y después en los tres casos de la auditoría —congelado en tránsito
  que ya llegó o cuya llegada estimada se editó desde el grupo, sacado del grupo, entrado después con y sin
  fechas—, más `passed`, `ended` y «sin regla»; la puerta de la regla (clave, sólo USA, fase activa,
  `PT409`, idempotente, auditoría por nombre) y que jubilar la fase la vacía. Además, del catálogo: el
  Dashboard no nombra embarque ni declaración, y en `public` sólo `_trash_purge_one` nombra
  `shipment_vehicles` (un lector nuevo es rojo).
- **Tests que cambiaron** (aprobados): `trash-readers.ts` (el portal nombra `vehicle_transport` y no
  `shipment_vehicles`); `flow-rules.sql-parity.test.ts` y dos de `flow-transport.sql-parity.test.ts` (la fila
  de `flow_settings` suma `client_arrival_state_id: null`); `scripts/verify-chain-scale.ts` §7e (se van los
  checks `shipment_id` y `declaration_id`: las columnas ya no existen); y F42 de `pnpm verify:leaks` (las dos
  vistas proyectan 17 columnas, no 18). `rbac-smoke --check` idéntico, `state_transition` incluida.

### Una intermitencia a vigilar (no es de H19)

En la primera corrida completa de la suite e2e de este paso (249 de 250, 25,9 min) falló
`e2e/vitrina-asesor.spec.ts:70` («un asesor que NO creó el vehículo › publica uno USA y uno China, y el precio
público se recalcula…»): en `e2e/vitrina-asesor.spec.ts:55` no apareció el toast «Publicado en el sitio» en
5 s; la captura muestra el interruptor «Publicar en el sitio» marcado y deshabilitado (la acción todavía en
curso, en el vehículo China) y el test tardó 1,3 min. Corrido solo pasó 9 de 9, y en la segunda corrida
completa, tras un `db reset` limpio, la suite pasó 250 de 250 y ese test tardó 14,5 s. No se subió ningún
tiempo de espera ni se lo marcó como intermitente en el código: si vuelve a fallar, mirar por qué la
publicación de un vehículo China puede quedar pendiente más de 5 s con la suite cargada.

### Una imprecisión de la fila de la auditoría

H19 decía «27 vehículos en 7 embarques congelados». En el seed hay 7 embarques congelados, pero sólo 5
tienen vehículos: los 2 `planned` están vacíos. Los 27 vehículos están en esos 5.

## 2026-10-05 — Los seis arreglos de pantalla que H3–H19 dejaron anotados

**Qué se hace.** Seis pendientes que los pasos de la auditoría de coherencia dejaron escritos «sin arreglar» (`H3`, `H9`, la revocación del 2026-09-23 y `H11`), todos de **pantalla**. Criterio común (el del dueño): **ningún control trabado sin decir por qué, y ningún conteo que contradiga a la lista de al lado.** Restricciones cumplidas: ninguna regla de la base cambia (ni una migración, ni una política, ni una función), `state_transition` idéntica, la seed no cambia, **ninguna aserción de un test existente cambió** (el único archivo de test existente tocado es `service-workers.test.ts`: se agregó el caso `vehicles` y se reescribió su comentario de cabecera, que decía justamente que ese caso no se fijaba; 3 líneas de comentario reemplazadas, ninguna aserción).

### Lo que el documento decía y el código no

- **#6 (Embarques): «Editar transporte» no queda _trabado_.** DECISIONES (H11) dice que «queda trabado si no ve a todos». En el código el botón **estaba habilitado** y la base rechazaba **al guardar** (`set_vehicle_shipment_transport`, 42501, con un mensaje que sí explica: «tiene N que no podés ver, y editarlo entero los tocaría»). O sea: la causa se decía, pero tarde. El arreglo pedido es el mismo —que la pantalla lo diga antes— y la elección de abajo no depende de la diferencia, así que se siguió y queda anotada.
- **#1 (Inspector): «Fuera de regla» no está _vacío_, no se monta.** `OutOfRuleSection` devuelve `null` sin nadie fuera de regla. Para decir lo pedido hubo que montarlo vacío cuando quien mira no ve a todos.
- Los dos service workers y el enlace del drawer de cotización estaban tal como el documento los describe (el de desarrollo abría `/vehiculos/{id}`, una ruta que **no existe**).

### 1. Inspector: «N están acá» junto a un «Fuera de regla» que no dice que no ve

El bloque sólo trae lo que quien mira ve; sin él, «5 unidades están acá» y nada debajo se leía como «las 5 cumplen». Ahora, si **no ve a todos los de la fase**, el bloque se monta aunque no haya a quién nombrar y lo dice (`outOfRuleUnseenNote`): sin la clave de leer el flujo, «Hay 5 unidades acá que no ves con tus permisos: esta lista no puede decir si cumplen…» (el 5 es **el mismo** de «están acá»); en USA, donde el gate es por vehículo, «puede haber más vehículos acá que no ves», **sin número**. No nombra ni cuenta de más.
**De dónde sale «no ve a todos»** (`getOutOfRuleVisibility`): del **mismo gate que el lector de la base**, con las claves reales —USA `logistics.read.all` (sin ella, «algo»), China `china.unit.read`, Repuestos `parts.project.read` (sin la clave, «nada»)—, **no de comparar conteos**: comparar «están acá» con «veo» sería un oráculo de cuántos hay de más. Contra eso: en USA un asesor que de verdad ve todos los de una fase igual lee «puede haber más» (dice «puede», no afirma).

### 2. «Revisar»: una línea por fase con entidades fuera de regla

`buildOutOfRuleChecks`: «“Embarcado”: 3 unidades fuera de regla», en rojo, una por fase (activas, finales y jubiladas: una entidad puede estar parada en cualquiera), y la línea **abre esa fase en el inspector** (`FlowCheck.stateId`; `FlowChecks` la dibuja como botón cuando hay quien abra la fase). **Sale de la misma lista que el inspector**, así que la cantidad es la de su título (un test lo compara con `outOfRuleHeadline`). **No hay un «todo bien» verde**: quien mira puede no ver a todos, y un verde diría «todos cumplen» (el mismo criterio que #1).

### 3. «Avanzar» no sabía de «Se puede asignar contenedor»

Si la fase siguiente pide el contenedor (o la referencia de embarque) y falta, y la fase actual tiene la marca apagada, la persona quedaba con el botón deshabilitado y el dato faltante a la vista, sin saber que **la causa era la fase actual** ni quién la cambia. Ahora la tarjeta lo explica (`containerAdvanceNotice`, `src/lib/container-window.ts`, el mismo texto en los tres flujos): la causa, las dos salidas —encender «Se puede asignar contenedor» en la fase actual (Configuración → Flujos) o pasarlo antes por una fase donde sí se asigne— y **quién puede encenderla**: el dueño, un admin o quien tenga un rol con permiso de configurar el flujo (la clave de cada pestaña; dueño y admin la tienen por su rol).
Dónde: USA, «Para continuar» de `/logistica/vehiculo/[id]` (`decisionContainerNotice`, con `missingContainerStateIds`, una lista **estructurada** de las fases cuyo contenedor o referencia falta, aparte de las etiquetas ya redactadas); China, `UnitMoveCard` al elegir la fase; Repuestos, `ItemMoveForm` en el drawer (que no lista los requisitos de la fase destino: éste es el único adelanto que da, y sólo para esta causa). La marca se lee de **la fase actual**, no de la ventana de la tarjeta de transporte (que es `null` sin permiso de editarlo): la causa vale para cualquiera que mire. Es un adelanto: quien decide sigue siendo la base.

### 4. Los dos service workers, al mismo destino

`public/sw.js` abría `/vehiculos/<id>` y `/api/sw`, `/vehiculos/usa/<id>`. Va el correcto, el de `refHref`: `/vehiculos/usa/<id>` (la otra no es una ruta). `service-workers.test.ts` ahora fija el caso `vehicles` en las dos fuentes **y contra `refHref`**. Cierra la entrada de `docs/PLAN.md`. No se hizo lo «mejor aún» de esa entrada (una sola función de destinos para las tres): sigue siendo un cambio de más.

### 5. Drawer de cotización: el enlace a Logística por las claves de quien mira

Salía por rol (`isAdminOrOwner`). Ahora sale por la clave **efectiva** de la sección (`logistics.section.read`, como el layout) **y** el vehículo al alcance (`can_access_vehicle_logistics`, que decide la base), como la ficha `/vehiculos/usa/[id]`. **Por qué una ruta** (`GET /api/logistica/vehicle-access?id=`, `queries/vehicle-link-access.ts`, hook `useCanOpenVehicleLogistics`) y no pasar las claves: el drawer se monta en seis pantallas y la entrada anterior ya descartaba pasárselas a cada una; y el lint prohíbe resolver permisos desde el navegador. Mientras la respuesta no llega, o si falla, **no enlaza** (de menos, nunca roto) — el mismo criterio que la entrada de H11. Un test existente no se tocó: ninguno ejercitaba el `ResumenTab` de cotizaciones.

### 6. Embarques: una fila fuera de alcance traba «Editar transporte» — se deja la fila y se dice por qué

**Lo que se eligió: la pantalla NO esconde la fila y explica por qué no se puede editar el grupo.** Motivos, contra lo que H11 decidió:

- La base **le deja leer** esa fila a un rol con `parts.project.read` a propósito (T2: un repuesto viaja con su vehículo, y quien lo gestiona tiene que saber dónde está). H11 lo dejó anotado como «lo que la base le deja leer» y que sus filas enlazan a `/vehiculos/usa/[id]`, que abre. Esconderla desde la pantalla sería inventar una segunda regla de lectura encima de la de la base.
- **Esconderla no destraba nada**: `set_vehicle_shipment_transport` exige ver **todos** los vehículos en curso del grupo, así que con la fila escondida el botón seguiría trabado y, peor, **sin ninguna fila visible que lo explique**.
- **Esconderla rompe el criterio común**: la tarjeta del embarque dice «N vehículos» y la lista de al lado mostraría menos (conteo que contradice a la lista).
- No contradice «dentro del alcance» de H11: esa frase habla de la sección en modo lectura **de lo que la RLS devuelve**; el recorte por alcance lo hace la base, no la pantalla.
  Qué hace: el botón queda deshabilitado y un aviso nombra los vehículos en curso fuera de alcance (hasta tres, «y N más») y qué hacer (`groupScopeNotice`; lo calcula `outOfScopeInCourse`: los ids del grupo —conjunto cerrado y chico— contra `logistics_vehicles_scoped`, o ninguno con `logistics.read.all`). **Los vehículos que ni se ven** no están entre las filas y la pantalla no los puede contar (la RPC que los cuenta es `DEFINER` y no se agrega una función): de ésos habla el mensaje de la base al guardar, que ya los explicaba. `outOfScopeVehicles` es **opcional** en `ShipmentGroupDetail` (como H3 con `outOfRule`): ninguna fixture existente cambió.

### Lo que se vio y no se tocó

- **`FlujosData.outOfRule` y «están acá» siguen siendo dos lectores con dos gates** (como en H3): la nota de #1 lo dice, no lo unifica.
- **«Revisar» cuenta lo que quien mira ve**: la línea de una fase dice «3» aunque pueda haber más que no ve; el inspector de esa fase lo aclara (#1). No se agregó un aviso a la propia línea.
- **El mensaje de #3 nombra «quién» por rol y clave en general**, no por quién es la persona que mira (la tarjeta no recibe las claves, igual que el drawer de #5): no dice «podés encenderlo vos».
- **`.claude/settings.json`** tenía cambios sin commitear **antes** de este trabajo (hooks `Stop` y `Notification`): no son de este paso y no se incluyeron en el commit.

### Verificación

- **Tests:** `pnpm test` verde (**5932**, 405 archivos; el único skip es el generador opt-in del golden de tarjetas). Nuevos, **uno por arreglo o más**: #1 `phase-out-of-rule-unseen.test.ts` + `out-of-rule-section.test.tsx`; #2 `flow-model-fuera-de-regla.test.ts` + `flow-checks.test.tsx`; #3 `container-advance-notice.test.ts` + `unit-move-card-container.test.tsx` + `item-move-form-container.test.tsx` + `decision-card-container.test.tsx` + `decision-container-notice.test.ts`; #4 dos casos en `service-workers.test.ts` (×2 fuentes); #5 `vehicle-link-access.test.ts` + `route.test.ts` + `resumen-tab-logistics-link.test.tsx`; #6 `shipment-group-scope-notice.test.ts` + `shipment-group-out-of-scope.test.ts` + `shipment-group-out-of-scope.test.tsx`.
- **Se probó rompiéndolo a propósito:** con `public/sw.js` otra vez en `/vehiculos/${ref_id}` fallan los dos casos de `vehicles` de esa fuente; sin la condición `scopeNotice != null` del botón falla el test de «Editar transporte».
- `pnpm typecheck`, `pnpm run lint` y `pnpm build` en **0 errores y 0 warnings**; `prettier` aplicado a lo tocado.
- Sobre `supabase db reset` limpio con la CLI instalada (2.109.1, árbol principal): `pnpm gen:types` y `pnpm gen:sql-snapshot` **sin un byte de diferencia**; `rbac-smoke --check`: `baseline.csv` y `baseline-policies.sql` **idénticos**; `pnpm verify:leaks`: **786 OK · 0 FAIL**; `test/sql-parity` 431 verdes. `state_transition` idéntica (no hay migración).
- **e2e:** **la suite completa, 250 de 250** (24,3 min, una sola corrida, sin reintentos), sobre un `db reset` limpio con kong reiniciado. No se agregó un spec e2e: cada arreglo tiene su test de pantalla y los e2e existentes —entre ellos `fuera-de-regla`, `flujos-*`, `contenedor-ventana` y `logistica-por-clave`, que recorren las pantallas tocadas— pasan sin cambiar.

## 2026-10-05 — Cancelar la ventana de la nota no mueve nada; textos que se contradecían

Arreglos de pantalla que halló la guía del equipo (`docs/guia-equipo.md`, f013d363). Sin migración: ninguna regla de la base cambia, `state_transition` queda idéntica.

### 1. «Cancelar» en una ventana de texto opcional

`usePrompt().promptText` resolvía `null` tanto al cancelar como al enviar vacío, y los llamadores leían `null` como «sin nota»: «Cancelar» en «Cambiar estado» (`StateChanger`), en «Marcar llegó» y «Avanzar en lote» (`BulkStateChangeModal`) movía el vehículo igual. Lo mismo en `person-drawer`: cancelar el «Motivo del bloqueo (opcional)» bloqueaba a la persona.

**Lo que se eligió:** `promptText` distingue los dos casos. **`null` = canceló o cerró la ventana** (quien preguntaba no sigue); **`''` = confirmó sin escribir**. El texto sigue siendo opcional por otro camino: la opción `skipLabel` agrega un botón que sigue sin texto («Mover sin nota», «Bloquear sin motivo»). Los llamadores mandan `note || null` a la base, así que lo que llega a las RPC no cambió (la nota vacía de «Marcar llegó» sigue cayendo en «Llegó en el embarque …»).

**Se revisó el mismo patrón en el resto:** los otros `usePrompt` (`use-vehicle-documents`, «Motivo del rechazo») ya cancelaban; ahí un motivo vacío sigue sin rechazar (conserva su comportamiento). Los `useConfirm` devuelven booleano y todos lo comprueban; los paneles de llegada de China y Repuestos tienen su campo de nota en línea y su «Cancelar» sólo cierra.

### 2. La regla de la fase y las transiciones con lista propia

La pantalla ya decía qué entradas gobierna la regla de la fase; no decía, cuando ninguna, **cuántas** tenían lista propia ni **dónde** se editan (las 45 transiciones USA de la seed la tienen). Ahora, bajo «Regla de la fase» y en el editor de esa regla: cuántas transiciones de entrada tienen lista propia, que la regla no les aplica y que se editan una por una en «Transiciones de entrada».

### 3. Textos que se contradecían

- El subtítulo de Roles decía «desde Usuarios»; la pantalla es «Equipo».
- `rbac.role.write` es **«Crear y editar roles»** en la matriz (la fuente: `permissions.name`) y «Administrar roles» en tres avisos: se usa el de la matriz.
- El motivo por el que un rol de sistema no se borra ofrecía cambiar el color, que el formulario no permite en esos roles (`SYSTEM_COLOR_REASON`): ahora dice «el nombre visible y el orden».
- `supabase/seed/README.md` decía `pnpm supabase db reset`; ahora `supabase db reset`, la CLI instalada, como `CLAUDE.md`.

### Tests

#1 `use-prompt.test.tsx` + `state-changer.test.tsx` + `bulk-state-change-modal.test.tsx` (cancelar no llama a la RPC / a `onApply`; «Mover sin nota» manda `null`); #2 tres casos nuevos en `role-rule-section.test.tsx`; #3 y #4 `textos-coherentes.test.ts`; #5 `test/docs/guias-coherentes.test.ts` (los rótulos que cita la guía existen en `src/`). Ningún test existente cambió.

### Verificación

`pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0/0; `pnpm test` verde (5962). Sobre `supabase db reset` limpio con la CLI instalada (2.109.1): `gen:types` y `gen:sql-snapshot` sin diferencias, `rbac-smoke --check` idéntico a la baseline, `verify:leaks` 786 OK · 0 FAIL. **e2e:** la primera corrida completa dio 8 fallos, todos de este cambio: el botón de la nota se había renombrado a «Mover» y los specs existentes hacen clic en «Confirmar»; se devolvió el rótulo por defecto (sólo se agrega «Mover sin nota») en vez de tocar los specs. Segunda corrida completa: 249 de 250; el que falló (`vitrina-asesor.spec.ts:267`, papelera + «Publicar en el sitio», sin relación con estos archivos) pasa aislado (9 de 9) — no se repitió la suite entera.

## 2026-10-05 — Next 16.2.6 → 16.3.8: la pantalla no se actualizaba tras una action, sólo compilada

**Versión:** `next` y `eslint-config-next` pasan de 16.2.6 a **16.3.8** (la `latest` al 2026-10-05). React se queda en 19.2.4 (16.3 acepta `^19`). No hay paquetes `@next/*`.

**Por qué.** Corriendo la suite sobre la app compilada (`next start`) aparecieron dos defectos de la página de un proyecto de Repuestos que en dev no se ven:

- **A — la action guarda y la pantalla no cambia.** Alta por teclado, «Viaja con el vehículo»: la action devuelve `ok`, React renderiza el árbol nuevo (medido con un log en el render) y **nunca hace commit** (el log del `useEffect` no aparece). El disparador, por bisección: cualquiera de los dos `<Suspense>` de la página (cotizaciones y costos); sin ninguno, pasa. Es el problema conocido [vercel/next.js#98303](https://github.com/vercel/next.js/issues/98303) («un carril de transición queda suspendido y nunca se lo despierta», sólo en producción, reportado en 16.2.6 y 16.3.4) y [#87529](https://github.com/vercel/next.js/issues/87529) (`revalidatePath` + un `<Suspense>` con un componente asíncrono corto).
- **B — abrir el drawer mientras guarda una celda lo deja en «Cargando la línea de tiempo…».** La navegación a `?item=` quedaba revertida al terminar la action, y las «curas» de `ProjectWorkspace` pedían la URL sin `?item=`. Es lo que corrige [PR #95391](https://github.com/vercel/next.js/pull/95391) (16.3.0): «una navegación se revertía de forma espuria cuando una Server Action terminaba».

Antes, sobre 16.2.6 compilada, ×20: `repuestos-drawer-carrera:41` 20/20 fallos, `repuestos-proyecto:260` 19/20, `repuestos-viaja-con-vehiculo:113` 9/20, `:179` 14/20.

**El renombre que obliga ([PR #94623](https://github.com/vercel/next.js/pull/94623), 16.3.0).** Next les pasa a los `error.tsx` **`retry`** en vez de `unstable_retry`, sin alias (verificado en `dist/client/components/error-boundary.js` de los dos paquetes). `src/components/layout/route-error.tsx` lo leía con el nombre viejo: con 16.3.8 «Reintentar» habría llamado a `undefined` en todas las pantallas de error de ruta. Se renombró, y `route-error.test.tsx` lo fija de los dos lados: que el Next instalado pase `retry` (lee su `error-boundary.js`) y que el botón la llame. Ningún test lo cubría; con el código viejo, el del botón falla.

**Valores por defecto que cambian en 16.3** (no piden código; los cubre la suite): streams nativos de Node en el render, `optimisticRouting`, `varyParams`, `prefetchInlining` (menos pedidos de prefetch), `validateRSCRequestHeaders`, caché de disco en `next build` y `tsc` por CLI. Retirados o deprecados que la app no usa: runtime `edge`, `experimental.useCache`/`dynamicIO`, PPR legacy, `viewTransition`, `useNodeStreams`; `src/proxy.ts` ya es el nombre nuevo de middleware.

**Avisos de seguridad que trae 16.3.8:** SSRF en la optimización de imágenes; divulgación de información en las rutas de imágenes de metadata (`dynamicParams`); dos de envenenamiento de caché en páginas SSG/ISR auto-alojadas; fuga de contenido de Draft Mode por un `use cache` pendiente; fuga de caché entre valores de root params; divulgación en el endpoint MCP del servidor de desarrollo. Antes, 16.3.3 cerró dos de ejecución remota (Windows y AVIF en la optimización de imágenes).

**Despliegue:** entra con la tanda, como cualquier dependencia: no hay migración ni cambio de configuración. A no queda resuelto del todo por la versión —#98303 sigue reportado en 16.3.4—: el paso siguiente quita el disparador de la página (los dos `<Suspense>`).

### Verificación

`pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `pnpm test` verde (**5964**, 411 archivos). Sobre la app compilada y un `supabase db reset` limpio, los cuatro specs ×20: **0 fallos** (`drawer-carrera:41` 20/20, `proyecto:260` 20/20, `viaja:113` 20/20, `viaja:179` 20/20; cada repetición de `drawer-carrera` tarda 19–20 s, contra 36–38 s en dev). Suite completa compilada: **251 de 251** en 11,3 min (las 250 más `e2e/riesgo-leads-detalle.spec.ts`, la medición de `leads/[id]` que entra con el cambio de la suite).

## 2026-10-05 — Cotizaciones y costos del proyecto se esperan en la página, sin `<Suspense>` (revierte B7/B10)

**Qué cambia.** `/repuestos/proyectos/[id]` ya no manda las secciones «Cotizaciones» (B10) y «Compras y pagos» (B7) por streaming: pide sus lecturas (`listProjectQuotes`, `getProjectCosts`) en paralelo con la línea de tiempo del repuesto abierto y las dibuja directo. Se borran `ProjectQuotesLoader`, `ProjectCostsLoader` y sus dos fallbacks. Las condiciones no cambian: cotizaciones con `parts.quote.write` o `parts.cost.read`; costos sólo con `parts.cost.read`, y sin ella no se piden.

**Revierte** lo que B7 y B10 habían decidido («la hoja de repuestos no espera a las compras, los pagos y el margen; llegan después, por streaming»).

**Por qué.** Con esos dos `<Suspense>`, en la app compilada la respuesta de una action que revalida la página a veces no llegaba nunca a la pantalla. React renderizaba el árbol nuevo y no hacía commit. La bisección lo ató a esas dos secciones: con cualquiera de las dos falla, sin ninguna pasa (entrada anterior). Next 16.3.8 lo redujo a 0 en la medición, pero el problema conocido ([vercel/next.js#98303](https://github.com/vercel/next.js/issues/98303)) sigue reportado en 16.3.4, así que se quita el disparador en vez de confiar en la versión.

**Lo que cuesta.** En local, el documento de la página tardaba 97 ms de mediana hasta el primer byte (p90 133 ms) y el streaming de las dos secciones sumaba **8 ms** de mediana (p90 13 ms); son 62 cargas medidas en las trazas. Eso es lo que pasa a esperarse. En producción la base está lejos y el costo real será la consulta más lenta de esas dos lecturas. Por eso la prueba de humo de `docs/despliegue-repuestos.md` (§6, paso 8) pide medirlo y anotarlo aquí.

### Verificación

`pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `pnpm test` verde (5964). Sobre la app compilada (Next 16.3.8) y un `supabase db reset` limpio, ×20: `repuestos-drawer-carrera:41` 20/20, `repuestos-proyecto:260` 20/20, `repuestos-viaja-con-vehiculo:113` 20/20 y `:179` 20/20, `repuestos-costos` 80/80, `repuestos-cotizador` 420/420. **0 fallos**; no hizo falta B3 (abrir el drawer después de la action en vuelo).

## 2026-10-05 — La suite e2e corre sobre la app compilada

**Qué cambia.** `pnpm test:e2e` compila en `.next-e2e` (`NEXT_DIST_DIR`) y corre con `E2E_PROD=1`, que hace que el `webServer` de `playwright.config.ts` levante `next start` en el 3210 en vez de `next dev`. `pnpm test:e2e:dev` conserva la forma vieja, para depurar. CI no cambia: ya compilaba. Los reintentos siguen en 0 en local (`CI` los pone en 1; por eso no se usó `CI=1`, que habría tapado lo que se buscaba). Se agrega `e2e/riesgo-leads-detalle.spec.ts` como regresión. El criterio común de `docs/flujos-por-origen.md` §12 y `CLAUDE.md` lo dicen.

**Por qué: la evidencia.**

- **Dev saturado.** Tres corridas completas sobre `next dev` tardaron 30,1, 25,6 y 25,3 min. La segunda y la tercera cayeron por cosas sin relación con lo que se probaba: `vitrina-asesor.spec.ts:267` (el interruptor «Publicar en el sitio» no apareció en 60 s), y `vitrina-asesor.spec.ts:211` más `menu-embarques-declaraciones.spec.ts:50`. La traza del `:211` muestra el servidor ahogado: el documento de `/vehiculos/oficina/<id>` tardó 4,3 s; decenas de chunks ya cacheados (304) volvían en 2,6-2,8 s cada uno; el evento `load` no llegó en 60 s. (Los 8 fallos de la primera corrida eran del cambio de entonces, f95f25fc: el botón de la nota renombrado.)
- **Los repetidos, limpios sobre la app compilada:** `vitrina-asesor` 160/160, `menu-embarques-declaraciones` 120/120 y `repuestos-flujo` 60/60 (×20 cada uno). Ninguno de los tres falla sin el servidor de desarrollo.
- **Lo que destapó.** La primera suite compilada dio 246/250, con cuatro fallos en Repuestos que en dev no aparecían y que eran bugs de la app, no de la suite. Uno: una action que revalida y no llega a la pantalla, por los `<Suspense>` de la página. Otro: abrir el drawer con una action en vuelo lo dejaba cargando para siempre. Se arreglaron en los dos commits anteriores (Next 16.3.8 y la página sin `<Suspense>`).
- **La suite verde:** sobre este commit, **251/251 en 11,8 min** (la anterior sobre el paso 1: 251/251 en 11,3 min). Valida también f95f25fc (la ventana de la nota), cuya corrida sobre dev había quedado en 249/250.

**`leads/[id]`, el otro riesgo:** tiene su `loading.tsx`, un límite de Suspense de ruta. El spec nuevo registra un contacto y espera verlo en «Seguimiento». Dio 10/10 compilado antes de entrar a la suite y pasa en ella. No cubre una action que escriba cookies, una de las condiciones de #98303.

**Un detalle operativo:** si una corrida se corta a mano, el `next-server` del 3210 puede quedar vivo y la siguiente aborta con «port already used». Se baja por su PID exacto, verificando que sea de este repo (`readlink /proc/<pid>/cwd`), nunca con `pkill` (CLAUDE.md).

## 2026-10-06 — Categorías de contactos: editar y eliminar

**Qué cambia.** La pestaña Categorías de `/configuracion/contactos` suma editar (nombre, descripción, orden; `updateCategoria` + modal) y eliminar (`deleteCategoria` + confirmación con conteo). Sin migración ni cambio de RLS: la policy `FOR ALL` de admin/owner ya lo cubre.

**Eliminar una categoría con «Se usa como» se bloquea.** Las FK de `contact_company_categories` y `contact_person_categories` son `CASCADE`, así que borrar una categoría sin propósito solo quita sus asignaciones (con el conteo en el diálogo; desactivar es la alternativa que no pierde nada). Con propósito, el borrado haría caer en silencio a los selectores cableados por código (`vehicle_transport_contact_options`, la oferta de naviera de flujos) al fallback de «todas las empresas». Se exige desmarcarla antes, la misma acción explícita y reversible que ya pide el `UNIQUE` de `purpose_key`. La UI lo anticipa y la action lo re-chequea.

## 2026-10-07 — «Un archivo» es `max_files = 1`; `NULL` es «sin tope»

**Qué cambia.** Un requisito de documento con `max_files NULL` significaba a la vez «sin tope» (la base) y «un archivo» (la forma con la que nacía todo requisito). La pantalla no podía distinguirlos y el paso guiado de `/logistica/vehiculo/[id]` mostraba un requisito de varios como si fuera uno. Ahora `NULL` es sólo «sin tope» y «un archivo» es mín. 1, máx. 1.

- **Migración `20261007100000`**: pasa a `max_files = 1` todo `kind = 'document'` con `min_files = 1` y `max_files NULL` en `vehicle_state_requirements`, `part_state_requirements` y `china_unit_state_requirements`. El seed local (`02_catalogos.sql`, 3.f) hace lo mismo, que las migraciones corren antes que los seeds.
- **Alta de la configuración**: arranca en máx. 1; el máximo vacío se rotula «sin tope» y la tarjeta del requisito lo dice. Subir el mínimo por encima de un máximo puesto lo arrastra.
- **«De varios»** pasa a un solo helper, `isMultiFileRequirement` (`logistica/lib/document-progress`): todo lo que no sea mín. 1 y máx. 1. Lo usan el checklist (antes `isShaped`: `minFiles > 1 || maxFiles != null`, que leía NULL como «uno») y el paso guiado.
- **El paso guiado y la tarjeta de decisión frenan por cantidad**, como la base: `isDocumentRequirementCovered` (menos de `min_files` aprobados, o más de `max_files`). Antes bastaba un aprobado: un requisito de mín. 2 con uno solo se leía como cubierto y el servidor lo rechazaba. `missingRequirementsByState` (el motivo del `StateChanger`) usa el mismo predicado.

**El riesgo medido.** Las RPC de cambio de fase rechazan con `n_matching > max_files` («hay 2, máx. 1»), así que pasar de NULL a 1 frena a todo vehículo, repuesto o unidad con 2 o más aprobados del tipo. La cabecera de la migración trae la consulta de solo lectura (con el mismo filtro de formatos que las RPC) para correr en producción antes de aplicar. Medido el 2026-10-07: 0 afectados; USA tiene 2 requisitos con esa forma (fase «Puerto de Chile»: «Fotos de vehículo después de entrar a puerto chile» y «SAT»), repuestos y China 0.

**Lo que no cambia.** `p_max_files DEFAULT NULL` de las RPC `add_*_requirement` sigue siendo «sin tope»; los requisitos de dato (`field`) siguen con min. 1 y máx. NULL por el trigger de forma; el requisito se evalúa sólo al entrar a la fase.

## 2026-10-07 — Las 145 migraciones, aplastadas en tres (sólo en local)

**Qué cambia.** `supabase/migrations/` pasa de 145 archivos a tres, que dejan la base local **idéntica**: `20261007120000_esquema.sql` (todo `public` y `web`, las tres extensiones que agregaban las migraciones, los triggers de `public` sobre `auth.users` y la publicación realtime), `20261007120001_datos_de_referencia.sql` (las 167 filas que sembraban las migraciones: permisos, roles, `role_permissions`, tipos de documento, factores de depreciación, orígenes de lead, comisiones China, plantillas de tarjeta, categorías y FAQ de la web) y `20261007120002_storage_y_cron.sql` (8 buckets, 48 políticas de `storage.objects`, 6 jobs de `pg_cron`). Producción no usa el historial de la CLI y no se le aplica nada.

**La lección del 2026-09-07.** Aquel aplastado fue un volcado de esquema y perdió las filas que insertaban las migraciones (`20260907130000` las repuso a mano). Por eso éste tiene un archivo de datos, y por eso se comparó contra volcados de **datos**, no sólo de esquema.

**Cómo se demostró.** `supabase db reset --no-seed` antes y después, y volcado de: el esquema de **toda** la base (`pg_dump --schema-only`, todos los schemas), los datos de `public`, `storage` y `cron` (`cron.job` aparte: `pg_dump -n cron` no lo trae porque es tabla de la extensión), los globales (`pg_dumpall --globals-only`), los ajustes por rol y base, los secretos de vault, la publicación, los triggers de evento y los datos de los demás schemas. Resultado: esquema byte a byte igual (59 716 líneas, mismo md5), globales y extras iguales, y datos iguales en orden físico una vez normalizado **sólo** lo que ya difiere entre dos resets del historial original: los `id` de `gen_random_uuid()` (reemplazados por la identidad estable de su fila, así una FK sigue comparándose), las fechas de `now()` y la clave aleatoria de `\restrict` que emite `pg_dump` 17.6. La normalización enmascara exactamente las mismas columnas en los dos lados, y original contra original da vacío. La única diferencia que queda es la esperada: `supabase_migrations.schema_migrations` registra 3 versiones en vez de 145. Además, `pnpm gen:types` no cambió nada y `pnpm gen:sql-snapshot` sólo cambió el digest y la lista de archivos: el catálogo y las 9 sondas de comportamiento, idénticos.

**Cómo se generó.** `pg_dump --schema-only -n public -n web` de la base migrada, sin lo que ya trae el bootstrap de Supabase, con los `SET` como `SET LOCAL` y con un bloque `REVOKE ALL … FROM anon, authenticated, service_role` por objeto antes de las ACL: el bootstrap local concede `Dxtm` en tablas y `w` en secuencias, uno alojado concede `ALL`, y el volcado escribe las ACL relativas al default de Postgres. Sin ese bloque, la ACL final dependería del entorno. Los datos salen de la base en orden físico; lo que venía de un default volátil se deja al default, y `role_permissions` busca su rol por `key`. Se cargan con `session_replication_role = replica`, como un restore. Cada archivo es un solo `BEGIN … COMMIT`.

**El historial no se borra: se archiva.** Los 145 archivos están, con `git mv`, en `test/sql-parity/historial-migraciones/`. Unos 30 tests fijan cómo se redefinió una función («sólo inserciones», «nadie la redefine después») o cómo se escribió una migración, y su única fuente es ese texto. Leen con `readMigration()` / `historyFiles()` de `test/sql-parity/catalog.ts`: el historial más las migraciones posteriores al aplastado, sin los tres archivos aplastados, para que una redefinición futura siga haciéndolos fallar. Los dos que fijan el estado vigente (la allowlist de variables de tarjeta y el nombre sembrado de `rbac.role.write`) leen ahora los archivos aplastados.

**`anon-grants`: de «desde `20261002160000`» a todo.** El corte por nombre dejó de tener sentido: el esquema entero vive en un archivo posterior al corte. Ahora la red analiza todos los archivos de `supabase/migrations`, así que cubre cada objeto y no sólo los posteriores al corte. Lo anterior al corte que el aplastado reproduce tal cual pasa sólo en los tres archivos aplastados, por nombre y con el GRANT exacto (`test/sql-parity/anon-legacy.ts`): 86 tablas con `MAINTAIN` para anon (el aplastado del 2026-09-07 revocó `TRUNCATE`, `REFERENCES` y `TRIGGER` tabla por tabla y no ese privilegio de Postgres 17), `get_registration_open` y 20 políticas `TO public` (las RESTRICTIVE de la papelera y la lectura de los buckets públicos). Dos tests nuevos: cada excepción tiene que hacer falta, y ninguna puede nombrar un objeto que alguna migración del historial desde `20261002160000` creara, o sea, nada de lo que la red cubría antes. `migration-atomicity` también pasó a cubrir todos los archivos.

**Lo que esto no arregla, a propósito.** Los residuos de anon quedan como estaban (cambiarlos es una migración aparte, no un aplastado). Y el seed sigue igual: `china_commission_rates` queda vacía después de `supabase db reset` con seed, porque el `TRUNCATE … CASCADE` de `01_base.sql` se lleva las 6 filas de la migración y ningún seed las repone. Pasaba igual con las 145 migraciones.

## 2026-10-07 — El seed refleja la configuración de producción y nada operativo

**Qué cambia.** `supabase/seed/` pasa de nueve archivos de datos de demo (70 vehículos, 60 leads, 53 cotizaciones, chat, agenda, 24 fases inventadas…) a cuatro: `01_base` (roles y permisos por rol, ajustes y los 9 usuarios de prueba), `02_catalogos`, `03_flujos` y `04_sondas`. Todo lo que no es operativo sale de la base alojada (`b_ip`), leída sólo con `SELECT` y con `supabase db dump --linked --data-only` excluyendo las tablas operativas, con **los mismos UUID** (hash de los `id` comparado tabla por tabla: 39 coinciden; las 12 sin `id` y `help_links` 9/10 coinciden por conteo). No hay ningún vehículo, unidad, repuesto, lead ni cotización. Detalle y reglas en `supabase/seed/README.md`.

**Por qué.** El demo inventaba una configuración que ya no se parecía a la real (24 fases contra 11, 15 tipos de documento contra 11, sin catálogos de repuestos) y los tests pasaban contra ella. El seed existe para que la base local se parezca a la que corre en prod.

**Reglas.** Las columnas que apuntan a usuarios de prod van en `NULL`, o en `owner@` si son `NOT NULL`. Ningún usuario de auth de prod. Contactos: nombres de empresa tal cual (en prod no tienen teléfono ni correo y no hay personas). `help_links` sin el enlace personal. `lead_tags`, `share_templates` y `web_articles` no (personales o de prueba). `app_settings` y `web_settings` tal cual salvo `updated_by`.

**El `TRUNCATE` vacía ahora `china_commission_rates`** (y las demás tablas que las migraciones ya siembran: `roles`, `role_permissions`, `document_types`, `lead_origins`, `quote_depreciation_factors`, `quote_card_template_versions`, `web_article_categories`, `web_faqs`): prod las tiene con otros UUID. `roles` cambia de UUID — nada en el código los escribe a mano; los roles se buscan por `key`.

**China sigue sin fases.** Las cinco tablas de fases de China tienen 0 filas en prod. El seed tampoco las trae; los tests de China crean las suyas.

**Lo que los tests dejaron de heredar.** Las sondas de `test/sql-parity` corren en `BEGIN … ROLLBACK` y ahora fabrican lo que usaban del demo (vehículos, puertos, fases jubiladas, un vehículo de cada origen para la vitrina). Dos reglas de la configuración real que antes no se veían: la fase inicial de USA no deja asignar contenedor ni armar una DUI, y las de repuestos pueden traer más de una fase inicial. Las que se escribieron sobre el grafo de 24 fases por nombre (la matriz de transiciones y su foto congelada `state-transition-matrix.pre-a7.json`, que **no se tocó**: 0 diferencias de 184, y las reglas de flujo) cargan ese grafo desde `test/sql-parity/fixtures/grafo-fases-demo.sql`, dentro de su `ROLLBACK`. El único dato sintético que exige una sonda y no puede fabricar ella es un lead (`04_sondas.sql`).

**Se retira, porque su premisa dejó de ser cierta:**

- `pnpm gen:card-seed`, `scripts/gen-card-seed.ts`, `card-seed-gen.ts` y `card-seed-freshness.test.ts`: derivaban el bloque de `quote_card_template_versions` de `01_base.sql` de las semillas TS. Ahora esas tres filas salen de prod con su UUID. Las semillas TS se quedan (`seed-validate.test.ts` las usa).
- El test `seedCounts` («las tablas nacen vacías») de `part-quotes` y `part-quote-config`: medía la base ya sembrada. La garantía de que las migraciones no traen valores la sigue dando el test que lee su texto.
- `pnpm seed:storage` y el PDF de ejemplo: colgaban de un vehículo demo (`IPV-PRUEB`) que ya no existe. **Consecuencia fuera de este repo**: las pruebas del portal del cliente de `elimportador-web` (`.claude/rules/portal.md`, fase 4d) ya no tienen ese PDF; tienen que subir el suyo desde su fixture.
