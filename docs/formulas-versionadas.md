# Fórmula de cotización configurable y versionable

> **Estado**: documento de diseño. **No se escribió código, SQL ni
> migraciones.** Nada de `src/` ni de `app_settings` se tocó para producirlo.
> **Fecha de auditoría**: 2026-08-27, rama `main`, commit `b20f265`.
> **Audiencia**: sesiones futuras sin contexto previo. Cada decisión está
> cerrada con una recomendación y su motivo, no con un menú de opciones.
>
> **Actualización 2026-09-05**: lo de arriba describe el estado en el momento
> de la auditoría. Ya está implementado por completo — migración aplicada
> (`supabase/migrations/20260827000000_quote_formula_versions.sql`), los tres
> motores leyendo `quote_formula_versions` en vez de `app_settings`, y el
> editor de `/configuracion/cotizacion` traducido del prototipo Excel (ver
> `docs/ESTADO.md`). Las decisiones y el razonamiento de todo el documento
> siguen siendo la referencia real; sólo la frase "no se escribió código" de
> arriba quedó vieja.
>
> **Actualización 2026-09-07**: `/configuracion/cotizacion` reemplazó
> "Revertir a esta versión" (publicaba una copia NUEVA directo, con un solo
> prompt de motivo) por dos acciones — "Cargar en el borrador" (carga los
> params de una versión vieja o de la publicada en el ÚNICO borrador del
> origen, editable; se publica después con el flujo normal) y "Descartar
> borrador" (borra el borrador único de un origen, ver §6 abajo). La RPC
> `quote_formula_revert` se eliminó (sin llamadores tras el cambio);
> `quote_formula_save_draft` ganó `p_source_version_id` opcional y hay una RPC
> nueva, `quote_formula_discard_draft`. Migración
> `20260907000000_quote_formula_draft_actions.sql`.

## Qué se pide

Hacer la fórmula de cotización **configurable y versionable**, con una fórmula
**por tipo de catálogo** (USA / China / Oficina), editable solo por admin y
owner, y con capacidad de **volver a una versión anterior** si alguien
configura mal.

**Restricción dura, heredada del encargo y respetada en las siete decisiones**:
ninguna decisión puede obligar a recalcular una cotización ya emitida.

---

## 1. Qué hay hoy

### 1.1 La fórmula, hoy, son 33 columnas de una fila

La configuración vive entera en la fila singleton de `public.app_settings`
(`CHECK (id = 1)`,
[`remote_schema.sql:4795`](../supabase/migrations/20260824040742_remote_schema.sql)).
Los tres motores la leen así:

| Motor   | Función                                                                                        | Firma              |
| ------- | ---------------------------------------------------------------------------------------------- | ------------------ |
| USA     | [`defaultInputs`](../src/features/cotizaciones/usa/lib/build-quote-usa.ts#L78-L110)            | `(s: AppSettings)` |
| China   | [`defaultChinaInputs`](../src/features/cotizaciones/china/lib/build-quote-china.ts#L59-L85)    | `(s: AppSettings)` |
| Oficina | [`defaultOfficeInputs`](../src/features/cotizaciones/office/lib/build-quote-office.ts#L62-L69) | `(s: AppSettings)` |

Y se escribe por un solo camino: el RPC `update_quote_constants(jsonb)`
([`remote_schema.sql:4719`](../supabase/migrations/20260824040742_remote_schema.sql)),
`SECURITY DEFINER`, que hace `coalesce` **columna a columna** — mandar una
clave deja las otras 32 intactas — y deja rastro en `audit_logs` con la acción
`quote_constants_updated`. Sus dos llamadores son
[`updateQuoteSetting`](../src/features/configuracion/actions/settings-actions.ts#L18)
(el ⚙ de cada celda del wizard) y
[`updateDollarRates`](../src/features/configuracion/actions/settings-actions.ts#L52)
(el modal de dólar del topbar).

La allowlist de TypeScript es
[`QUOTE_SETTING_TYPES`](../src/features/configuracion/lib/quote-settings.ts#L9-L47).

**Son 33 claves, no 31.** Las conté una por una en los dos lados: 33 entradas
en `QUOTE_SETTING_TYPES` y 33 líneas de `coalesce` en el RPC. El «31» que
repite [`configuracion/README.md`](../src/features/configuracion/README.md)
§«Escritura de `app_settings`» quedó desactualizado (`quote_special_usa_account`
y `quote_participation_guarantee_percent` llegaron después). Vale la pena
corregirlo cuando se toque ese README; acá se trabaja con 33.

### 1.2 Las 33 claves no son todas «fórmula»

Este es el reparto que gobierna todo el resto del documento:

| Grupo                 | Cuántas | Claves                                                               | ¿Se versiona? |
| --------------------- | ------- | -------------------------------------------------------------------- | ------------- |
| Parámetros de cálculo | **28**  | ver §9                                                               | **Sí**        |
| Tipo de cambio        | **3**   | `quote_blue_dollar`, `quote_official_dollar`, `quote_unified_dollar` | **No**        |
| Presentación          | **2**   | `quote_exchange_mode`, `quote_show_bob`                              | **No**        |

**Por qué el tipo de cambio queda fuera de la versión.** Se mueve varias veces
por semana desde un widget del topbar, y ya está congelado por cotización en
columnas planas (`quotes.blue_dollar`, `quotes.official_dollar`). Meterlo en la
versión produciría una versión por día, ahogaría el historial que este trabajo
existe para crear, y haría que toda cotización vieja pareciera calculada con
una fórmula obsoleta cuando lo único que cambió fue el dólar. Es el mayor
riesgo de ruido del diseño y se elimina por construcción, no por disciplina.

**Por qué la presentación queda fuera.** `quote_exchange_mode` y
`quote_show_bob` no entran a ningún cálculo: eligen qué columna se **muestra**
([`build-editor-quote.ts:40-43`](../src/features/cotizaciones/lib/build-editor-quote.ts)).
Versionar un control de presentación junto con las tasas de impuestos mezcla
dos cosas cuyo riesgo no se parece en nada.

### 1.3 Lo que hoy NO existe

- **Historial.** Poner `quote_ga_percent` en `0.5` es un `UPDATE` sobre la
  única fila de la tabla. `audit_logs` guarda el `p_constants` que se mandó,
  así que el valor nuevo queda registrado — el **anterior no**. No hay forma de
  volver salvo que alguien lo recuerde.
- **Separación por origen.** Hay un solo juego de constantes para los tres
  catálogos. §1.4 explica por qué eso ya es un problema hoy.
- **Revisión antes de aplicar.** El ⚙ escribe en vivo. No hay borrador, no hay
  previsualización, no hay nota de por qué se cambió.

### 1.4 El obstáculo real: 12 claves compartidas sobre una sola columna

**Doce de las 28 constantes las leen los dos motores (USA y China) de la misma
columna de `app_settings`**: `quote_gasoline_dp_factor`,
`quote_transfer_percent`, `quote_sure_percent`, `quote_flete`, `quote_gto_pto`,
`quote_gto_garage`, `quote_utility` y los cinco `quote_policy_*`.

Eso hace **«una fórmula por tipo de catálogo» incompatible con que
`app_settings` siga siendo la proyección viva de la fórmula**: si la USA v5
dice `flete = 950` y la China v3 sigue en `900`, no hay dos valores que quepan
en `app_settings.quote_flete`. No es un detalle de implementación que se
resuelva después: decide el modelo de datos (§3) y la migración (§5).

Corolario que conviene decir en voz alta: hoy el flete de un contenedor desde
China está **forzado** a ser igual al de uno desde Estados Unidos, porque es la
misma columna. Separarlos no es una regresión del diseño nuevo — es una
capacidad que hoy no existe.

---

## 2. Decisión 1 — Qué es «la fórmula»

> **Recomendación: la fórmula es el juego de parámetros. No la estructura de
> cálculo. Sin motor de expresiones — ni ahora ni previsiblemente.**
>
> Con un matiz: la versión reserva un campo `flags jsonb NOT NULL DEFAULT '{}'`
> que **nace vacío**, para que la primera bandera de comportamiento real no
> requiera migrar la tabla de versiones.

### Por qué no la estructura

El orden de operaciones no es una cosa que se pueda parametrizar acá, porque
**los tres motores no comparten una estructura que parametrizar**:

- **USA** ([`computeQuote`](../src/features/cotizaciones/usa/lib/build-quote-usa.ts#L117)):
  `FOB × factor DP` → seguro y flete → CIF → GA → ICE e IVA sobre `CIF + GA` →
  póliza → dos totales, uno al paralelo (costos USA) y otro al oficial
  (impuestos + póliza).
- **China** ([`computeChinaQuote`](../src/features/cotizaciones/china/lib/build-quote-china.ts#L206)):
  **reusa el motor USA solo para la póliza**, con base = compra China y todo lo
  demás en cero, y le suma por afuera una lista de componentes a TC paralelo.
- **Oficina** ([`computeOfficeQuote`](../src/features/cotizaciones/office/lib/build-quote-office.ts#L84)):
  `subtotal − descuento`, un solo tipo de cambio, sin CIF, sin impuestos, sin
  póliza. Su propio docblock lo dice: «no es que falte lógica, es que el negocio
  no la tiene».

No hay una estructura común de la cual USA, China y Oficina sean tres
configuraciones. Hay tres estructuras. Lo que se mueve dentro de cada una son
números.

### Por qué no un motor de expresiones

Cuatro razones, en orden de peso:

1. **Los motores corren en dos lados.** El wizard calcula en el browser para el
   preview en vivo, y las server actions **recalculan en el servidor sin
   confiar en el cliente** (`saveQuote`/`updateQuote` llaman a `computeQuote`
   ellas mismas). Un motor de expresiones exige un intérprete idéntico
   corriendo en ambos, y cualquier divergencia entre los dos produce una
   cotización cuyo preview no coincide con lo guardado.
2. **No hay mapeo estable a las columnas.** El resultado del cálculo no es un
   número: son `computed_cif`, `computed_tax_ga`, `computed_tax_iva`,
   `computed_tax_ice`, `computed_policy`, `computed_total_usd`,
   `computed_total_bob`, `computed_total_usd_blue` — columnas nombradas de
   `quotes`, más las claves del `constants_snapshot`. Un grafo de expresiones
   arbitrario no tiene a dónde escribir.
3. **Una expresión mala no la ataja una validación de rango.** Un parámetro se
   valida (`ga_percent` entre 0 y 1); una expresión hay que ejecutarla para
   saber qué hace. Y el requisito del encargo es justamente protegerse de
   «alguien configura mal».
4. **«Volver atrás» pasa a ser revertir un programa.** Con parámetros, volver
   atrás es copiar un objeto de 21 números. Con expresiones, es un rollback de
   código sin las herramientas de un rollback de código.

**Cuándo se reconsidera**: cuando aparezca un cuarto origen cuyo orden de
operaciones sea genuinamente distinto **y** no justifique un subdominio propio.
Hoy agregar un origen es el checklist de 12 pasos del
[README de cotizaciones](../src/features/cotizaciones/README.md#puntos-de-extensión),
que sale de haber agregado `office`, y ese camino funciona.

### El mínimo viable de «comportamiento»: cero banderas, un slot reservado

Busqué banderas de comportamiento en los tres motores para poder ofrecer un
mínimo viable honesto. **No hay ninguna que sea configuración global**: las que
existen (`special_usa_account_enabled`, `show_participation_guarantee`) son
**por cotización**, no por fórmula, y ya viven en columnas de `quotes`.

Inventar banderas ahora significa escribir ramas en los motores que ningún caso
de negocio pidió, y cada rama es una permutación más que hay que probar en cada
versión. Por eso: **v1 sin banderas**, y un `flags jsonb` vacío para que la
primera bandera real (p. ej. «el ICE se calcula sobre el CIF y no sobre
`CIF + GA`») sea un `if` en el motor + un control en el editor, sin migración
de tabla.

---

## 3. Decisión 2 — Modelo de datos

> **Recomendación: una tabla, `quote_formula_versions`, con los parámetros en
> `jsonb` validados contra una allowlist por origen. Numeración por origen,
> asignada al publicar. Borrador y publicada distinguidos por `status`, con
> índices únicos parciales.**

### 3.1 DDL de referencia (boceto, no ejecutable)

```sql
create table public.quote_formula_versions (
  id                 uuid primary key default extensions.uuid_generate_v4(),

  -- Mismo vocabulario que quotes.import_source. NO se declara un enum nuevo:
  -- ImportSource ya es la única fuente del vocabulario (types/database.ts).
  import_source      text not null,

  -- NULL mientras es borrador; el número se asigna AL PUBLICAR (§3.3).
  version            integer,

  status             text not null default 'draft',

  -- Los parámetros. Allowlist por origen, validada en §3.4.
  params             jsonb not null,

  -- Reservado y vacío en v1. Ver §2.
  flags              jsonb not null default '{}'::jsonb,

  -- Nombre corto para la lista ("IVA 14.94% + flete 950").
  label              text,
  -- POR QUÉ se cambió. Obligatorio al publicar (§8, riesgo 1).
  note               text,

  -- De qué versión salió ésta: la copia al revertir (§6) y el duplicado al
  -- abrir un borrador. Es lo que permite pintar "v7 (copia de la v3)".
  source_version_id  uuid references public.quote_formula_versions(id),

  created_by         uuid references public.profiles(id),
  created_at         timestamptz not null default now(),
  published_by       uuid references public.profiles(id),
  published_at       timestamptz,
  superseded_at      timestamptz,

  constraint qfv_import_source_chk
    check (import_source in ('usa','china','office')),
  constraint qfv_status_chk
    check (status in ('draft','published','archived')),
  -- Una publicada tiene número y fecha; un borrador no tiene ninguno.
  constraint qfv_published_shape_chk check (
    (status = 'draft'  and version is null and published_at is null)
    or
    (status <> 'draft' and version is not null and published_at is not null)
  ),
  -- Publicar exige explicar. Ver §8, riesgo 1.
  constraint qfv_note_required_chk
    check (status = 'draft' or (note is not null and length(btrim(note)) > 0)),

  -- Habilita la FK compuesta desde quotes (§4.1).
  constraint qfv_id_source_uq unique (id, import_source)
);

-- Numeración monotónica por origen; los números nunca se reusan.
create unique index qfv_source_version_uq
  on public.quote_formula_versions (import_source, version)
  where version is not null;

-- Exactamente una publicada por origen.
create unique index qfv_one_published_uq
  on public.quote_formula_versions (import_source)
  where status = 'published';

-- A lo sumo un borrador por origen (§8, riesgo 6).
create unique index qfv_one_draft_uq
  on public.quote_formula_versions (import_source)
  where status = 'draft';
```

### 3.2 Por qué `params jsonb` y no tres tablas con columnas tipadas

Las tres alternativas reales eran: (a) `jsonb` en una tabla, (b) una tabla por
origen con una columna por parámetro, (c) tabla clave-valor (una fila por
parámetro por versión).

**Recomendación: (a).** Motivos:

- **Los tres esquemas comparten cero columnas obligatorias.** USA tiene 21
  parámetros, China 19 (12 compartidos con USA), Oficina **0** (§9). Tres tablas
  tipadas triplican la superficie de RLS, RPC, tipos generados y UI para una
  tabla que va a tener decenas de filas.
- **Con (b), agregar un parámetro es un `ALTER TABLE` por origen** además del de
  `app_settings`. Con (a) es una entrada en la allowlist.
- **(c) convierte «leer la fórmula vigente» en un pivot** y hace imposible la
  validación atómica del conjunto.

**Lo que se sacrifica y cómo se compensa**: `jsonb` no le da a Postgres
garantías de forma. Se compensa con una única función de validación
(§3.4) llamada desde las RPC de escritura, en una tabla donde **no hay ningún
otro camino de escritura** (§7).

> Ésta es una de las cuatro decisiones con más de una opción razonable. Está en
> la lista de §11.

### 3.3 Numeración: al publicar, no al crear

`version` es un entero **por origen** (`usa` v1, v2, …; `china` v1, v2, …),
asignado por la RPC de publicación como `max(version) + 1 where import_source =
…`. Un borrador tiene `version = NULL` y se muestra como «borrador sobre la
v3», usando `source_version_id`.

Por qué no numerar al crear: un borrador descartado dejaría un hueco en la
numeración, y dos borradores simultáneos se pelearían por el mismo número. Un
número que aparece recién al publicar es además la lectura correcta — **la
versión existe, como hecho del negocio, cuando entra en vigencia**.

Los números **nunca se reusan**. `qfv_source_version_uq` lo garantiza.

### 3.4 Validación de `params`

Una sola fuente de vocabulario, en el espíritu de
[`CHINA_CONSTANT_KEYS`](../src/features/cotizaciones/china/lib/build-quote-china.ts#L160-L180)
(«el snapshot se escribe recorriendo este mapa y `chinaInputsFromSnapshot` lo
lee al revés, así que no pueden divergir»):

- Un archivo nuevo `configuracion/lib/quote-formula.ts` con
  `USA_FORMULA_KEYS`, `CHINA_FORMULA_KEYS`, `OFFICE_FORMULA_KEYS`, `RATE_KEYS`
  y `PRESENTATION_KEYS`, más `validateFormulaParams(source, params)`.
- **Una guarda de exhaustividad en tiempo de compilación**: cada clave de
  `QUOTE_SETTING_TYPES` tiene que pertenecer a exactamente uno de los cinco
  conjuntos. Así, agregar la clave 34 **no compila** hasta que alguien decida si
  se versiona o no. Es barato y es lo que impide que el reparto de §1.2 se
  desactualice sin que nadie se entere.
- `validateQuoteSetting`
  ([`quote-settings.ts:65`](../src/features/configuracion/lib/quote-settings.ts#L65))
  se reusa tal cual para el tipo de cada valor: ya hace ese trabajo.
- El mismo criterio en SQL, como
  `validate_quote_formula_params(p_source text, p_params jsonb)`, invocada
  desde las RPC. **La validación de TypeScript no es el candado**: PostgREST
  expone las RPC al browser, así que el candado real está en la base — el mismo
  razonamiento que ya lleva escrito `get_vehicle_margin`.

---

## 4. Decisión 3 — Cómo queda atada una cotización a su versión

> **Recomendación: `quotes.formula_version_id` nullable, con FK compuesta que
> impide apuntar a la fórmula de otro origen. Editar una cotización vieja
> recalcula CON SU PROPIA VERSIÓN, nunca con la vigente. `constants_snapshot`
> NO se reemplaza: quedan los dos, con trabajos distintos.**

### 4.1 La columna

```sql
alter table public.quotes
  add column formula_version_id uuid,
  -- FK COMPUESTA, no simple: impide que una cotización China apunte a una
  -- fórmula USA. Con MATCH SIMPLE (el default), un formula_version_id NULL
  -- desactiva la restricción — que es exactamente lo que se quiere para las
  -- cotizaciones anteriores al feature.
  add constraint quotes_formula_version_fk
    foreign key (formula_version_id, import_source)
    references public.quote_formula_versions (id, import_source)
    on delete restrict;
```

`on delete restrict` + ninguna política de `DELETE` (§7) = una versión
referenciada por una cotización no se puede borrar. Es la mitad del riesgo 4 de
§8.

### 4.2 Al editar una cotización vieja: su versión, no la vigente

**Recalcula con la versión con la que se creó.** Es la única lectura compatible
con la restricción del encargo y con el precedente que este repo ya pagó caro:
China congela sus constantes en `china_snapshot.constants_used` precisamente
porque «recotizar una cotización vieja usaba las constantes de hoy» y daba otro
total sin avisar
([`build-quote-china.ts:148-159`](../src/features/cotizaciones/china/lib/build-quote-china.ts#L148-L159)).
Corregir el título de una cotización no puede mover su total.

**Actualizar a la fórmula vigente es una acción explícita**, con el antes y
después de los totales a la vista antes de confirmar, que escribe el
`formula_version_id` nuevo. Nunca automático, nunca como efecto secundario de
guardar.

### 4.3 Relación con `constants_snapshot`: complementa, no reemplaza

Los dos quedan, porque responden preguntas distintas:

| Campo                                   | Responde                                               | Incluye overrides por cotización |
| --------------------------------------- | ------------------------------------------------------ | -------------------------------- |
| `constants_snapshot` / `china_snapshot` | **qué valores se usaron** de verdad en esta cotización | **Sí**                           |
| `formula_version_id`                    | **de qué juego publicado salieron**                    | No                               |

La distinción no es teórica: cualquier asesor puede sobrescribir una constante
para una sola cotización haciendo clic en el número del `XCell`
([README de cotizaciones, «Valores por defecto vs. valor de esta
cotización»](../src/features/cotizaciones/README.md#valores-por-defecto-vs-valor-de-esta-cotización)).
El id de versión solo dice de dónde partió; el snapshot dice dónde terminó. Con
el snapshot solo, no se puede distinguir un override deliberado de «era el
default de ese día». Con la versión sola, no se puede reproducir una cotización
con overrides.

**El snapshot sigue siendo la autoridad para recalcular.** «Cotizar de nuevo» y
el editor siguen leyendo el snapshot primero; la versión completa las claves que
el snapshot no tenga.

### 4.4 Por qué este diseño no puede mover un total ya emitido

Vale la pena decirlo explícito, porque es la restricción central del encargo y
tiene una respuesta más fuerte que «tuvimos cuidado»:

**Ninguna cotización guardada lee `app_settings` para mostrarse.** Los totales
están en columnas calculadas de `quotes`, y lo que hace falta para reconstruir
el cálculo ya está congelado en la fila:

- **USA**: 14 constantes en `constants_snapshot` + el resto en columnas planas
  (`commission`, `documentation`, `fees_percent`, `transfer_percent`,
  `hybrid_export_cost`, `special_usa_account`,
  `participation_guarantee_percent`, los dos TC). Cobertura completa.
- **China**: `china_snapshot.constants_used` (las 19, derivadas de
  `CHINA_CONSTANT_KEYS`) + columnas planas.
- **Oficina**: sus cuatro números son columnas planas; no hay constantes.

O sea: **`formula_version_id` no hace falta para reproducir una cotización.
Hace falta para explicarla y auditarla.** Ésa es la razón por la que el diseño
es seguro respecto de lo ya emitido — no una precaución, una propiedad
estructural que ya existía antes de este trabajo.

---

## 5. Decisión 4 — Migración de lo existente

> **Recomendación: la migración LEE `app_settings` y siembra 3 filas v1
> publicadas. NO la modifica. Las columnas versionadas quedan como legado
> inerte, sin mirror. `update_quote_constants` no se toca y sigue gobernando lo
> que aún le pertenece. La edición inline del wizard sigue funcionando igual,
> publicando una versión.**

### 5.1 Los pasos

1. **Tabla + índices + RLS + RPC** (§3, §7).
2. **Sembrar v1 por origen leyendo la fila viva**: un `INSERT … SELECT` desde
   `app_settings` que arma los tres `params` con las claves de §9. Corriendo la
   migración, local y producción quedan cada una con sus propios valores reales,
   sin hardcodear números en el archivo.
3. **`quotes.formula_version_id`** (§4.1). **Sin backfill** — ver §5.4.
4. **TypeScript**: `configuracion/lib/quote-formula.ts` con los cinco conjuntos
   de claves y la guarda de exhaustividad (§3.4). `QUOTE_SETTING_TYPES` y
   `validateQuoteSetting` **no cambian de forma**.
5. **`default*Inputs` pasan a recibir los params de la versión** en lugar de
   `AppSettings`. Es un cambio mecánico en tres funciones; el typecheck
   enumera los call sites, que son pocos (los wizards y las actions).
6. **Lectura**: `getPublishedFormulaVersions()` en `cotizaciones/queries/`,
   sumada al `Promise.all` que ya tiene
   [`getNewQuoteData`](../src/features/cotizaciones/queries/new-quote.ts#L23), y
   bajada por props a
   [`QuoteDefaultsProvider`](../src/features/cotizaciones/components/quote-defaults-provider.tsx)
   junto a `settings`. Cumple la regla de capa de datos sin excepción: la
   consulta vive en `queries/`, es `server-only`, y baja por props.

### 5.2 `update_quote_constants` no se toca, y sigue teniendo dueño

Después de la migración, el RPC gobierna las **5 claves no versionadas** (3 de
tipo de cambio + 2 de presentación). `updateDollarRates` —el modal del topbar,
el llamador de mayor frecuencia— **queda intacto**: escribe dos claves de tipo
de cambio, que no se versionan, exactamente como hoy.

El `coalesce` columna a columna se respeta porque no se altera: sigue siendo
cierto que mandar una clave deja el resto intacto, y sigue siendo el único
camino a esas columnas.

### 5.3 La edición inline del ⚙ sigue existiendo, con la misma UI

`updateQuoteSetting(key, value)` mantiene firma, contrato `{ok}`/`{error}` y
comportamiento visible. Lo único que cambia es a dónde escribe:

- **Clave no versionada** → `update_quote_constants`, como hoy.
- **Clave versionada** → publica la versión N+1 de ese origen, con la clave
  cambiada, `source_version_id` = la versión vigente, y `note` autogenerada
  («flete: 900 → 950, desde el cotizador»).

Una versión es una fila de `jsonb`; publicar una por cada ⚙ es barato y
convierte un historial parcial en uno completo. El `XCell` no se entera: el ⚙
sigue siendo «editar el valor por defecto global», que es lo que el usuario
cree que está haciendo y ahora además es lo que queda registrado.

**Detalle a no perder**: el ⚙ del wizard vive en un Client Component, así que
la action tiene que seguir usando `checkAdminOrOwner()` y no `requireRole` — el
`redirect` de `requireRole` deja al llamador sin el `{error}` que espera para el
toast. Está documentado en el docblock de `updateDollarRates` y es fácil de
romper sin que ningún test lo note.

### 5.4 Por qué no se hace backfill de las cotizaciones viejas

v1 es el estado de `app_settings` **el día de la migración**, no el del día en
que se creó cada cotización vieja. Apuntar una cotización de abril a la v1
afirmaría algo falso, y lo afirmaría con la autoridad de una FK.

`formula_version_id IS NULL` significa exactamente **«anterior al
versionado»**, y no pierde información: el snapshot sigue explicando los
números (§4.4). La UI lo muestra así, sin inventar una versión.

### 5.5 Las columnas versionadas de `app_settings` quedan inertes, sin mirror

Después de la migración, las 28 columnas versionadas de `app_settings`
conservan su último valor y **nadie las lee**. No se replican desde la versión
publicada.

**Por qué sin mirror**: un mirror son dos representaciones escribibles del mismo
número, para siempre. Es el modo de falla que este repo documenta en tres
lugares distintos —`ROLE_GATE` duplicando en TypeScript el `CASE` de SQL, el
veredicto contra el custom access token hook en
[`docs/rbac/00-diseno-rbac.md`](rbac/00-diseno-rbac.md) §5.3, y el propio
`CHINA_CONSTANT_KEYS`—, y siempre con la misma conclusión.

**El riesgo del no-mirror** (que quede un lector de `settings.quote_X` usando un
valor viejo) es acotado y **verificable**: casi todos los lectores son las tres
`default*Inputs`, y cambiarles la firma (paso 5) hace que el typecheck enumere
el resto. Un `grep` sobre `settings.quote_` cierra la verificación.

Las columnas se marcan con `COMMENT ON COLUMN … IS 'Superseded by
quote_formula_versions; ver docs/formulas-versionadas.md'`. **Borrarlas es un
trabajo aparte y posterior**, fuera del alcance de este documento.

---

## 6. Decisión 5 — Qué significa exactamente «volver atrás»

> **Recomendación: publicar una copia (append-only). Volver a la v3 crea la v7,
> con los params de la v3 y `source_version_id = v3`. La v3 NO se reactiva.**

### Por qué la copia y no la reactivación

1. **La reactivación le da a una versión dos intervalos de vigencia disjuntos.**
   «¿Qué fórmula estaba viva el 12 de agosto?» deja de tener respuesta única, y
   `quotes.formula_version_id` deja de decir _cuándo_. Con copias, el número de
   versión es una línea de tiempo monotónica y la pregunta se responde con un
   rango.
2. **Es la forma que este repo ya eligió para lo mismo.**
   [`quote_revisions`](../src/features/cotizaciones/queries/quote-revisions.client.ts)
   es append-only con `INSERT` prohibido para todos («nadie inserta directo»,
   solo el trigger), por el mismo motivo: la fila viva es el estado, el
   historial es inmutable.
3. **Hace revertible la vuelta atrás.** Si el revert también estuvo mal, se
   revierte otra vez. Con reactivación, cada vuelta atrás pisa el rastro de la
   anterior.
4. **La copia lleva su propio `note` y su propio autor.** «Volví a la v3 porque
   el IVA estaba mal cargado» es información que la reactivación no tiene dónde
   guardar.

**Lo que se sacrifica**: la tabla crece, y una guerra de reversiones deja
`v5 = v3 = v7`. Son filas de `jsonb` con nota; el costo es nulo.

**Ojo, esto ya se reescribió mal una vez**: `source_version_id` se setea en
TODO publish, no sólo al revertir — un publish secuencial normal también lo
fija, apuntando a la publicada vigente en ese momento. La UI **no** puede
usar «`source_version_id` no nulo» como criterio de reversión. El criterio
real es `sourceVersion !== version - 1`: sólo cuando la versión de origen no
es la inmediatamente anterior se pinta «copia de la vM» (un publish
secuencial normal tiene `sourceVersion === version - 1`, que es trivial y no
se marca). Implementado en
[`formula-history-list.tsx`](../src/features/cotizaciones/components/formulas/formula-history-list.tsx)
(`isRevertCopy`).

La versión que estaba publicada pasa a `status = 'archived'` con
`superseded_at = now()`. Nada se borra nunca.

### Cómo se llega a una copia, desde 2026-09-07: cargar-en-el-borrador, no una RPC de publish directo

"Volver a una versión anterior" ya no es una RPC (`quote_formula_revert`,
eliminada) que publica la copia de un solo paso. Es cargar los params de la
versión vieja en el borrador (`quote_formula_save_draft` con
`p_source_version_id` fijado explícitamente al id de esa versión, no a la
publicada vigente que usaría por default) y publicar ese borrador después con
el flujo normal. El resultado final es el mismo append-only de siempre: la
publicación de ese borrador crea una fila nueva con `source_version_id`
apuntando a la vieja, y el criterio `isRevertCopy` (`sourceVersion !== version

- 1`) la sigue marcando "(copia de la vM)" sin cambios.

### Excepción única al "nada se borra nunca": descartar un borrador

Descartar un borrador (`quote_formula_discard_draft`, nueva RPC) **no**
contradice el "nada se borra nunca" de arriba: un borrador nunca se publicó y
ninguna cotización lo referencia por `quotes.formula_version_id` (esa FK sólo
puede apuntar a una fila que en algún momento fue `published`, ver §4). Es el
**único** borrado que este modelo admite — publicadas y archivadas no se
tocan ni por asomo, ni siquiera detrás de un permiso nuevo: no hay, ni va a
haber, una RPC que borre una fila `published` o `archived`.

---

## 7. Decisión 6 — Dónde vive el gate de admin/owner

> **Recomendación: los tres, con trabajos distintos — y SIN clave de permiso
> nueva del RBAC.**

### 7.1 Los tres candados

| Capa                | Qué hace                                                                                                                                                                                   | Precedente que copia                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| **RLS**             | `SELECT` para todo `authenticated`. **Ninguna política de `INSERT`/`UPDATE`/`DELETE` para nadie**, ni `GRANT` de escritura.                                                                | las 4 tablas del RBAC                        |
| **RPC**             | `quote_formula_save_draft` / `_publish` / `_discard_draft`: `SECURITY DEFINER SET search_path = public`, con `assert_authenticated()`, `assert_not_blocked()` y el chequeo de rol adentro. | `update_quote_constants`                     |
| **Action / página** | `checkAdminOrOwner()` en la action (devuelve `{error}`, no redirige); gate server-side en la página **antes** de renderizar.                                                               | `updateQuoteSetting`; `/configuracion/roles` |

`SELECT` abierto a `authenticated` no es un descuido: el wizard tiene que leer
los params publicados para calcular, y un asesor tiene que poder ver con qué
versión se calculó su cotización. Los parámetros de costo no son un secreto
frente a quien ya ve el desglose completo en la pantalla.

La ausencia de política de escritura **es** el enforcement, igual que en
`permissions`: no hace falta una regla de negocio que diga «nadie escribe
directo», hace falta que no exista la política.

### 7.2 Dónde vive la pantalla

**Sección inline dentro de `/configuracion`, sin ruta propia** (movido el
2026-09-01; antes vivía en `/cotizaciones/formulas`). El razonamiento que
lleva a `/configuracion/roles` a necesitar ruta propia — gate server-side
previo al render, no solo un botón oculto — sigue siendo válido para roles,
pero acá ya está resuelto sin agregar una ruta:
`ConfiguracionPanel` cuelga de un único caller,
`app/(dashboard)/configuracion/page.tsx`, que hace
`requireRole('admin', 'owner')` antes de renderizar cualquier sección del
panel. No hace falta el gate que sí exigió roles porque el problema de fondo
ahí nunca fue «vivir en `/configuracion`», fue vivir dentro de un `Modal` sin
URL propia — perdiendo cambios pendientes al cerrar con Escape o un clic en
el backdrop. Ese modal ya no existe: `ConfiguracionPanel` es hoy un Server
Component gateado por una página real, así que meter acá un editor con
borrador propio y modales de confirmación no repite el problema que sí tuvo
que resolver roles. Depreciación no comparte este riesgo aunque también
terminó en un modal (`DepreciationModal`, dentro del cotizador): cada fila se
guarda de inmediato al confirmarla (Check/X por fila), sin un borrador
multi-campo que perder al cerrar de golpe.

Las **actions** siguen en `configuracion/actions/formula-actions.ts` —no se
tocaron para este movimiento—, que sigue siendo la feature dueña de las
escrituras de configuración, misma repartición que `depreciation-actions.ts`.
Lo que cambió es la dirección de la UI: `configuracion-panel.tsx` importa
`FormulasAdmin` (`cotizaciones/components/formulas`, composición de UI, puede
ir en cualquier sentido) y `getFormulaVersionHistory`
(`cotizaciones/queries/formula-versions`, una query puntual que `cotizaciones`
expone a propósito, mismo patrón que
`logistica/queries/shipments#getVehicleActiveShipment`). La dirección de
escritura sigue siendo `cotizaciones → configuracion` (las actions); esta es
una dirección de lectura/composición nueva, documentada en
`configuracion/README.md`.

### 7.3 Por qué NO una clave de permiso nueva

El catálogo RBAC tiene **11 claves**, todas `logistics.*` y `rbac.*`
([seed](../supabase/migrations/20260824040743_rbac_catalog_seed.sql)). Las
Fases 4–7 —migrar las ~90 políticas y las 24 RPC que comparan el enum a claves
de permiso— están **diferidas a propósito**, sin caso de negocio que las pida.

`docs/rbac/00-diseno-rbac.md` §2.5 **ya reserva el nombre** `config.quote.write`
para el gate de `update_quote_constants`. Sembrar hoy una clave para publicar
fórmulas dejaría dos escrituras vecinas del mismo dato gobernadas por dos
mecanismos distintos: la fórmula por clave, las constantes de tipo de cambio por
`not in ('admin','owner')` hardcodeado. Eso es peor que cualquiera de las dos
opciones consistentes.

**Recomendación: admin/owner directo, igual que `update_quote_constants`, y
migrar las dos juntas bajo `config.quote.write` cuando llegue la Fase 4.**

### 7.4 La asimetría que hay que decidir a propósito

Hoy `app_settings` tiene una política de escritura **solo owner** («app_settings:
owner editar»), pero `update_quote_constants` es `SECURITY DEFINER` y admite
**admin**. O sea: un admin no puede hacer `UPDATE` sobre `app_settings`, pero sí
puede cambiar cualquier constante por el RPC. La asimetría existe hoy y está
documentada de refilón en el comentario de `updateCompanyInfo`, que se topó con
ella.

Publicar una fórmula tiene un radio de daño mayor que cambiar una constante
suelta. Si el negocio quiere que publicar sea **solo del owner**, ese candado
va en la RPC nueva —no en RLS, que ya no interviene—. Es una decisión de
negocio, no técnica: está en la lista de §11.

---

## 8. Decisión 7 — Riesgos, y qué los impide

**1. Se publica una tasa mal y ninguna señal de la UI la marca.** Es el riesgo
principal, y es específico: el anillo «modificado» del `XCell` compara el valor
de la cotización **contra el default**. Si el default está mal, el valor malo se
ve normal en todas las cotizaciones nuevas.
**Qué lo impide**: la pantalla de publicar muestra el **antes/después sobre una
cotización de referencia** —los mismos inputs fijos calculados con los params
viejos y con los nuevos, los dos totales lado a lado— y exige `note`
(`qfv_note_required_chk`). Es puro cálculo con funciones que ya existen, sin I/O
ni tabla nueva, y es la mitigación con mejor relación valor/costo de todo el
diseño.

**2. El tipo de cambio se filtra a la versión** y produce una versión por día.
**Qué lo impide**: `RATE_KEYS` está fuera de los tres conjuntos versionables y
`validate_quote_formula_params` rechaza esas claves en la base, no solo en
TypeScript.

**3. Una cotización en vuelo mientras alguien publica.** El wizard tiene
`settings` como prop de un Server Component; el `router.refresh()` recalcula
`makeDefaults(settings)` pero **el `state` del wizard queda intacto**. La
cotización en curso conserva sus números y aparece el anillo «modificado» donde
el default se movió.
**Qué lo impide**: nada, porque no hace falta — es el comportamiento actual, ya
documentado en el README de cotizaciones. Se anota acá para que nadie lo
«arregle».

**4. Una versión referenciada desaparece.**
**Qué lo impide**: `on delete restrict` en la FK compuesta **y** la ausencia
total de política de `DELETE`. Las versiones no se borran, se archivan.

**5. Ruido en el historial de la cotización.** El trigger
[`log_quote_revision`](../supabase/migrations/20260824040742_remote_schema.sql)
difea **todas** las columnas de `quotes` salvo cinco contadores, así que
`formula_version_id` va a aparecer en la tab «Cambios».
Eso es **deseable** —es justo la traza de auditoría que se quiere—, pero la tab
pinta nombres de campo, así que hay que sumar la etiqueta en
[`lib/quote-field-labels.ts`](../src/features/cotizaciones/lib/quote-field-labels.ts).
Es chico y es fácil de olvidar.

**6. Dos admins editando el mismo borrador.**
**Qué lo impide**: el índice `qfv_one_draft_uq` (un borrador por origen) más un
publish optimista: la RPC recibe la versión publicada esperada y falla ruidosa
si cambió mientras tanto, en vez de pisar en silencio. El mismo candado
optimista cubre también cargar una versión vieja en el borrador (vía
`quote_formula_save_draft`, la action `loadFormulaVersionIntoDraft` relee la
publicada vigente antes de llamar la RPC) y descartarlo
(`quote_formula_discard_draft`, mismo patrón `for update` + comparación contra
`p_expected_published_id` que `quote_formula_publish`) — no sólo publicar.

**7. La versión Oficina nace vacía.** Es real y hay que decirlo antes de que
alguien lo reporte como bug: Oficina no tiene **ningún** parámetro versionable
(§9). Su pantalla es un estado vacío que explica que una venta en plaza no tiene
constantes que congelar — el mismo hecho que ya explica el docblock de
`build-quote-office.ts` para justificar que no tenga snapshot.

---

## 9. Los tres esquemas: la misma mecánica, distinto contenido

**Los tres motores no comparten la forma de parametrizar.** No se fuerza una
abstracción común: son **tres esquemas de versión con la misma mecánica
—tabla, numeración, borrador/publicada, vuelta atrás— y distinto contenido.**

| Clave de `app_settings`                 |  USA   | China  | Oficina |
| --------------------------------------- | :----: | :----: | :-----: |
| `quote_commission`                      |   ✅   |        |         |
| `quote_documentation`                   |   ✅   |        |         |
| `quote_fees_percent`                    |   ✅   |        |         |
| `quote_hybrid_export_cost`              |   ✅   |        |         |
| `quote_special_usa_account`             |   ✅   |        |         |
| `quote_ga_percent`                      |   ✅   |        |         |
| `quote_iva_percent`                     |   ✅   |        |         |
| `quote_ice_percent`                     |   ✅   |        |         |
| `quote_participation_guarantee_percent` |   ✅   |        |         |
| `quote_china_export_docs`               |        |   ✅   |         |
| `quote_china_crane`                     |        |   ✅   |         |
| `quote_china_logistics_commission`      |        |   ✅   |         |
| `quote_china_entry_docs`                |        |   ✅   |         |
| `quote_china_ga_percent`                |        |   ✅   |         |
| `quote_china_iva_percent`               |        |   ✅   |         |
| `quote_china_ice_percent`               |        |   ✅   |         |
| `quote_gasoline_dp_factor`              |   ✅   |   ✅   |         |
| `quote_transfer_percent`                |   ✅   |   ✅   |         |
| `quote_sure_percent`                    |   ✅   |   ✅   |         |
| `quote_flete`                           |   ✅   |   ✅   |         |
| `quote_gto_pto`                         |   ✅   |   ✅   |         |
| `quote_gto_garage`                      |   ✅   |   ✅   |         |
| `quote_utility`                         |   ✅   |   ✅   |         |
| `quote_policy_garage_invoice`           |   ✅   |   ✅   |         |
| `quote_policy_agencia`                  |   ✅   |   ✅   |         |
| `quote_policy_gas_and_sao`              |   ✅   |   ✅   |         |
| `quote_policy_sales_invoice`            |   ✅   |   ✅   |         |
| `quote_policy_storage`                  |   ✅   |   ✅   |         |
| **Total**                               | **21** | **19** |  **0**  |

Unión: 9 (solo USA) + 7 (solo China) + 12 (compartidas) = **28**. Más 3 de tipo
de cambio y 2 de presentación = **33**, las de `QUOTE_SETTING_TYPES`. La suma
cierra, y la guarda de exhaustividad de §3.4 la mantiene cerrada.

**Las 12 compartidas dejan de estar acopladas.** Hoy el flete de China está
forzado a ser el de USA porque es la misma columna (§1.4). Con una versión por
origen, cada una lleva su propio valor. **La v1 de USA y la v1 de China nacen
con el mismo número en las 12** —el que hay hoy en la columna—, así que la
migración no cambia ningún cálculo; a partir de ahí pueden divergir.

---

## 10. Qué NO hace este diseño

Límites explícitos, para que no se lean como omisiones:

- **No recalcula ni toca ninguna cotización existente.** Ni al migrar, ni al
  publicar, ni al revertir. §4.4 explica por qué es estructural.
- **No modifica `app_settings`.** La migración solo la lee. Las columnas
  versionadas quedan inertes con un `COMMENT`; borrarlas es un trabajo aparte.
- **No modifica `update_quote_constants`.** Sigue igual, con su `coalesce`
  columna a columna y su registro en `audit_logs`, gobernando las 5 claves que
  no se versionan.
- **No agrega claves de permiso al RBAC.** §7.3.
- **No versiona el tipo de cambio ni la presentación.** §1.2.
- **No versiona las tablas de ayuda** (`tax_vehicle_types`, `tax_ice_brackets`,
  `transport_routes`/`transport_rates`, `quote_depreciation_factors`). Son
  tablas con su propio CRUD y, en el caso de depreciación, con baja lógica que
  ya protege lo emitido. Si hiciera falta versionarlas, es otro trabajo con este
  documento de plantilla.
- **No trae un motor de expresiones.** §2.

---

## 11. Decisiones con más de una opción razonable

Las cuatro donde encontré una segunda opción defendible. La recomendación está
tomada en el cuerpo del documento; se listan acá para confirmarlas antes de
implementar.

| #   | Decisión                             | Recomendación                       | La otra opción y su costo                                                                                                                   |
| --- | ------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Forma de `params` (§3.2)             | **Una tabla, `params jsonb`**       | Tres tablas con columnas tipadas: garantías de Postgres, a cambio de triplicar RLS/RPC/tipos/UI y un `ALTER TABLE` por parámetro nuevo.     |
| 2   | `app_settings` tras migrar (§5.5)    | **Columnas inertes, sin mirror**    | Mirror desde la versión publicada: nada que migrar del lado de los lectores, a cambio de dos representaciones escribibles del mismo número. |
| 3   | Quién publica (§7.4)                 | **admin/owner, como el RPC de hoy** | Solo owner: coherente con la RLS de `app_settings`, a cambio de que un admin pueda cambiar constantes por el ⚙ pero no publicar.            |
| 4   | Versión Oficina vacía (§8, riesgo 7) | **Crear las tres v1**               | No crear la de Oficina hasta que tenga un parámetro: sin pantalla vacía, a cambio de un modelo asimétrico y una migración futura.           |

---

## Nota al margen — un bug latente vecino, fuera de alcance

`EXCHANGE_MODE_VALUES`
([`quote-settings.ts:54`](../src/features/configuracion/lib/quote-settings.ts#L54))
y el chequeo interno de `update_quote_constants` aceptan los cuatro valores
`official | blue | unified | both`, pero la tabla tiene
`app_settings_exchange_mode_chk CHECK (quote_exchange_mode IN ('official',
'blue', 'both'))` — **sin `unified`**. Guardar `quote_exchange_mode =
'unified'` pasa la validación de TypeScript y la del RPC, y muere en el CHECK
con un error de Postgres crudo.

Está anotado acá porque se cruza con este trabajo (`quote_exchange_mode` es una
de las 33 claves) y porque descubrirlo dos veces cuesta lo mismo que anotarlo
una. **No es parte de este diseño y no se arregla acá.**
