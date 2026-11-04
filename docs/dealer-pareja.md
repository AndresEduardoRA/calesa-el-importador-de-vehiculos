# La pareja 20/40 Tn de «Compra dealer USA»

Diseño de cómo una cotización dealer (`quotes.import_source = 'dealer'`) nace **a la vez en su versión
de 20 Tn y en la de 40 Tn**. Hoy el contenedor se elige a mano —`dealer_container`, `setContainer` en
`dealer/hooks/use-dealer-quote.ts:93`— y `saveDealerQuote` inserta una sola fila
(`dealer/actions.ts:31`). El negocio cotiza siempre las dos (20 Tn = 1 vehículo, 40 Tn = 2 vehículos;
los dorados del Excel dan 109.600 y 63.460), y la parte anterior dejó `transport_rates.price_20` /
`price_40` justamente para esto (`DECISIONES.md`, 2026-10-31, «La ayuda de "Transporte" en Compra
dealer USA»: «**Pendiente a propósito**: crear las dos cotizaciones (20 y 40) a la vez desde el destino
elegido»).

**Decidido por el usuario antes del diseño:** dos cotizaciones vinculadas; una fila por contenedor en
`/cotizaciones`, con marca de pareja; al editar una se recalculan las dos; el modal de Compartir
muestra las dos versiones.

Esto es **diseño**. La parte P1 (los datos, §11) está implementada desde el 2026-11-04
(`supabase/migrations/20261104120000_dealer_pareja.sql`); el SQL de los §1, §1.2, §3.3 y §8 es el
de la migración salvo donde este documento dice lo contrario. La P2 (listado, detalle y ciclo de vida: §6 y §8)
también, desde el mismo día (`20261104130000_dealer_pareja_listado.sql` y el TypeScript de `/cotizaciones`, el drawer,
la ficha del lead y el chat). P3 (Compartir) también, desde el mismo día. P4 (el cotizador, las actions de alta y edición) también: ver el §11 (el §3.2, el §3.3 y el §4 dicen
lo que se hizo donde difiere del diseño original). Todo lo que dice «hoy» se leyó contra
`supabase/migrations/` y `src/` el 2026-10-31, sobre `main` en `befb195b`. «esquema» es
`supabase/migrations/20261007120000_esquema.sql`. Las partes de ejecución están en el §11 y en
[PLAN.md](PLAN.md).

**Reglas heredadas que este documento no discute** (`CLAUDE.md` y `.claude/rules/escala.md`):
`anon` cerrado (cada función nueva con su `REVOKE … FROM anon` estático y con firma completa);
conflicto de edición = `PT409`, nunca `40001`; ninguna lectura de Supabase desde un componente; la
action revalida y el cliente no refresca; un `.in()` de seguimiento se acota con los ids de la página;
toda búsqueda con un índice que la sostenga y ninguna respuesta truncada en silencio.

---

## 0. Hechos del código que deciden el diseño

1. **Ninguna cotización se guarda con control de concurrencia.** Los cuatro orígenes hacen
   `.insert()` / `.update()` directo (`dealer/actions.ts:31` y `:94`; `usa/actions/quotes.ts`,
   `china/actions.ts`, `office/actions.ts`): gana la última escritura. Ninguna RPC guarda `quotes` y
   ninguna función que levante `PT409` toca `quotes`. El editor ni siquiera lee `updated_at`
   (`queries/quote-select.ts` no lo pide).
2. **`updated_at` se mueve con cualquier UPDATE salvo los de la papelera**
   (`quotes_set_updated_at`, esquema:16681). Marcar favorito (esquema:23103) o reportar (esquema:23135
   y :23140) también lo mueve. Hoy nadie lee `quotes.updated_at`.
3. **Del contenedor dependen sólo Transporte y Export híbrido.** `dealerContainerDefaults`
   (`dealer/lib/build-quote-dealer.ts:108`) es lo único que mira el contenedor; `computeDealerQuote`
   (`:195`) no lo lee. La póliza es por vehículo, y `constants_snapshot` (`:243-247`) lleva las
   constantes de la póliza, `nationalization_usd` y dos marcas (`policy_manual`,
   `hybrid_export_removed`): nada que dependa del contenedor. La pantalla ya lo dice: «los montos son
   por vehículo» (`dealer/components/quote/index.tsx:305`).
4. **`/cotizaciones` pagina por desplazamiento, no por cursor.** `QUOTES_LIST_PAGE_SIZE = 20`
   (`queries/quotes-list.ts:22`), `.range(from, to)` (`:369`), un solo orden `created_at desc`
   (`:75`) **sin desempate** y **sin índice** sobre `created_at` (los de `quotes` están en
   esquema:37009-37072). El modo por defecto —colapsar por vehículo— lee una proyección liviana con
   `.limit(2000)` (`:317`), que en la práctica es 1000 porque `config.toml` no cambia `max_rows`, y
   corta la página en JS. Una dealer no tiene `vehicle_id`, así que nunca colapsa.
5. **No existe `/cotizaciones/[id]`.** El detalle es el drawer `?quote=<id>`
   (`components/quotes-list-client.tsx`), que sólo abre cotizaciones de la página cargada: si el id no
   está, limpia el parámetro. Sí existe `/cotizaciones/[id]/editar`.
6. **Compartir trabaja siempre con una cotización.** `ShareModal` recibe un `quote` y un `exportData`
   (`share/components/ShareModal.tsx:27-49`); el editor `/compartir/[quoteId]` abre una. No hay
   selección múltiple en ninguna parte.
7. **Una dealer nunca va a la papelera.** No tiene ancla (`quotes_dealer_preventa_chk`,
   `20261030120000_compra_directa_usa.sql:38`) y `_trash_traveling_quote_ids` (esquema:2407) no tiene
   rama dealer (`papelera-vehiculos.md` §2.1: una cotización sin ancla «nunca se toca»). Se borra con
   el `delete_quote` duro (esquema:9281).
8. **Dealer todavía no está en producción.** Sus migraciones esperan en la caja del 2026-10-30 de
   [despliegue-repuestos.md](despliegue-repuestos.md). Las dealer «sueltas» existen sólo en local: las
   semillas traen la fórmula y la plantilla de dealer, pero ninguna cotización dealer.

## Decisiones del usuario (2026-10-31)

| #   | Pregunta                                          | Respuesta                                                                                                         |
| --- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 3   | ¿La póliza manual es por contenedor?              | **Una para la pareja.** Sólo Transporte y Export híbrido tienen celda por contenedor (§3).                        |
| 7   | ¿Cómo se comparten las dos y se puede mandar una? | **Las dos juntas, o elegir una**: selector «Las dos · 20 Tn · 40 Tn», con «Las dos» por defecto (§7).             |
| 9   | ¿Una pareja cuenta 1 o 2?                         | **Cuenta 2**: cada contenedor es una cotización. Una métrica futura de «propuestas» cuenta la pareja como 1 (§9). |
| 10  | ¿Qué pasa con las dealer sueltas?                 | **Quedan sueltas** y se editan como hoy; «Cotizar de nuevo» sobre una suelta crea una pareja nueva (§10).         |

**Preguntas menores, marcadas en su sección como PREGUNTA PARA EL USUARIO.** Se ejecutan con la
recomendación salvo que se diga otra cosa:

- **§8 — Borrar e invalidar: siempre la pareja junta.**
- **§6 — El monto de la tarjeta del lead muestra el de 20 Tn.**
- **§4 — El destino guardado no sale en la tarjeta ni en el texto de Compartir.**

---

## 1. Modelo de datos

Dos columnas nuevas en `quotes`, sin tabla nueva:

```sql
alter table public.quotes
  add column dealer_pair_id uuid,          -- igual en las dos filas; NULL = suelta
  add column dealer_destination text;      -- §4: nombre del destino elegido, foto

alter table public.quotes
  add constraint quotes_dealer_pair_chk
    check (dealer_pair_id is null or import_source = 'dealer'),
  add constraint quotes_dealer_destination_chk
    check (dealer_destination is null or import_source = 'dealer');

-- Como mucho un 20 y un 40 por pareja; también es el índice con el que se lee la hermana.
create unique index quotes_dealer_pair_container_key
  on public.quotes (dealer_pair_id, dealer_container)
  where dealer_pair_id is not null;
```

El contenedor 20 | 40 ya lo exigen `quotes_dealer_container_chk` y `quotes_dealer_preventa_chk`
(`20261030120000:35-43`).

**`dealer_pair_id` no tiene FK.** Lo genera la action (`crypto.randomUUID()`), es el mismo en las dos
filas y no cambia nunca.

### 1.1 Exactamente un 20 y un 40, iguales en lo compartido

El índice único impide dos 20; no impide que quede una sola. Eso lo controla una función
`quotes_check_dealer_pair()` que corre **al commit**, desde **tres** `CONSTRAINT TRIGGER … DEFERRABLE
INITIALLY DEFERRED FOR EACH ROW` (un `WHEN` no puede mirar `NEW` en un DELETE ni `OLD` en un INSERT):

| Trigger | Cuándo                                                                    |
| ------- | ------------------------------------------------------------------------- |
| INSERT  | `WHEN (NEW.dealer_pair_id IS NOT NULL)`                                   |
| UPDATE  | `WHEN (OLD.dealer_pair_id IS NOT NULL OR NEW.dealer_pair_id IS NOT NULL)` |
| DELETE  | `WHEN (OLD.dealer_pair_id IS NOT NULL)`                                   |

El `WHEN` se evalúa al momento de la fila, no al commit: las sueltas y el resto de los orígenes no
encolan nada (sin él, cada UPDATE masivo de la papelera encolaría un evento por fila).

Lo que comprueba:

1. En una fila emparejada, **`dealer_pair_id` y `dealer_container` no cambian** (hoy `dealerQuoteRow`
   escribe `dealer_container` en cada UPDATE; para una emparejada deja de hacerlo, §3.3).
2. La pareja tiene **0 o 2 filas**. Cero es «se borró entera» (`delete_quote`, §8, y el
   `cleanupCompraDirecta` de `e2e/fixtures/db.ts:7234`).
3. Con 2: una es 20 y la otra 40, y las **columnas compartidas** son iguales, comparadas con
   `IS DISTINCT FROM` porque varias pueden ser NULL (`lead_id`, `title`, `exchange_mode`): `created_by`,
   `created_at`, `lead_id`, `title`, `status`, `kind`, `formula_version_id`, `card_template_version_id`,
   `exchange_mode`, `show_bob`, `auction`, `fob_or_msrp`, `fees_percent`, `transfer_percent`, `crane`,
   `commission`, `documentation`, `blue_dollar`, `official_dollar`, `computed_fees`,
   `computed_transfer_usa`, `computed_cif`, `computed_tax_*`, `computed_policy`, `constants_snapshot`,
   `dealer_destination`, `deleted_at` y `trash_batch_id` — **y las once constantes que `dealerQuoteRow` escribe siempre
   iguales** (`participation_guarantee`, `participation_guarantee_percent`, `show_participation_guarantee`,
   `special_usa_account_enabled`, `special_usa_account`, `china_snapshot`, `discount_usd`, `invoice_number`, `invoice_url`,
   `invoice_amount_usd`, `invoice_date`). La primera redacción de esta lista no las nombraba; el test «las listas cubren las
   claves de `dealerQuoteRow`» que pide el §3.3 las marcó al escribirlo (P1, 2026-11-04). No varían entre contenedores, pero
   una lista que no las compara deja que un PATCH directo las difiera en una sola fila.

Falla con `23514`: «Una cotización dealer en pareja no puede quedar sola ni distinta de su par». La
lista de columnas compartidas vive **una vez** en la migración y espejada en TypeScript
(`DEALER_PAIR_SHARED_COLUMNS`); un test de paridad (§11, P1) impide que se separen. Son **tres** constantes, no
una, porque «compartida» quería decir dos cosas: `DEALER_PAIR_SHARED_COLUMNS` (lo que el trigger compara: 42 columnas),
`DEALER_PAIR_LIFECYCLE_COLUMNS` (de ésas, las seis que una edición nunca toca: `created_by`, `created_at`, `kind`, `status`,
`deleted_at`, `trash_batch_id`) y `DEALER_PAIR_PER_CONTAINER_COLUMNS` (las cinco de §3.1). La RPC del §3.3 escribe
`SHARED − LIFECYCLE` (36) más las cinco. Viven en `dealer/lib/dealer-pair-columns.ts`.

La función es `SECURITY DEFINER` con `search_path = ''`: el chequeo de integridad **no depende de la
política de lectura** de `quotes` (la misma lección que `storage_object_refcount` en `CLAUDE.md`: el
día que `quotes: leer` deje de ser `USING (true)`, un chequeo como invocador vería una sola fila).
Consecuencias:

- `REVOKE ALL … FROM PUBLIC` y `FROM anon` (y, desde P2, `FROM authenticated`: es una función de trigger, no una RPC, y un trigger
  no necesita EXECUTE al dispararse; la sonda escribe parejas como `authenticated`. Queda como el resto de `internal_rpc` en
  `rbac-smoke`). La regla estática de `anon-grants` exime a las funciones de
  trigger (`test/sql-parity/anon-grants.ts:645`), pero `verify:leaks` F10 no: marca toda
  `prosecdef` que `anon` pueda ejecutar (`scripts/leak-guardrails-smoke.sql:2020`), y el ACL por
  defecto se la da. Así lo hacen las DEFINER de trigger que ya existen (`log_quote_revision`,
  esquema:46110 y :48173).
- Entrada en `test/sql-parity/trash-readers.ts` como **`ve-la-papelera`**, con su motivo: tiene que
  contar las filas también en la papelera para validar. Precedente: `enforce_quote_units_floor`
  (`trash-readers.ts:514`).

### 1.2 `updated_at` como token de versión

`quotes_set_updated_at` deja de mover `updated_at` cuando el UPDATE sólo tocó contadores o moderación:
`favorites_count`, `reports_count`, `view_count`, `last_viewed_at`, `reported_by`, `reported_at` y
`report_reason`. Es la misma lista que ya ignora `log_quote_revision` (esquema:11839-11843) más los
tres campos heredados del reporte. Las tres columnas de la papelera siguen exentas como hoy
(`trash-triggers.sql-parity.test.ts`). Con eso `updated_at` = última edición de contenido, y es el
token del `PT409` de §3.3. Sin el cambio, marcar un favorito mientras otro edita daría un conflicto que
no existe.

### 1.3 Por qué así y no de otra forma

- **Una FK de la tabla a sí misma** (`pair_quote_id → quotes.id`): `quotes` es raíz de la papelera, así
  que la FK entra sola al guardarraíl (`test/sql-parity/build-snapshot.ts:478-498`) y hay que
  clasificarla en `TRASH_FOREIGN_KEYS`; además dos filas que se apuntan entre sí obligan a insertar en
  dos pasos o con FK diferida. Sin FK no hay nada que clasificar.
- **Una tabla de parejas**: suma tabla, RLS, `REVOKE` de `anon`, lectores de papelera y un join en cada
  lector. Con dos filas completas, **todos los lectores de hoy —tarjeta, drawer, tasación, revisiones,
  prefill, «Cotizar de nuevo»— siguen funcionando sin tocarlos**: cada fila es una cotización dealer
  como las de hoy.
- **Exigir pareja a toda dealer** (`(import_source = 'dealer') = (dealer_pair_id is not null)`): sería
  más simple para los lectores, pero contradice la decisión #10 (las sueltas siguen). Se descarta.

Las sueltas tienen `dealer_pair_id` NULL: ningún trigger se dispara y todo sigue igual que hoy.

## 2. Alta atómica: las dos o ninguna

**Una action con un solo insert en bloque, no una RPC.** `saveDealerQuotePair` (reemplaza a
`saveDealerQuote`):

1. sesión y `dealerQuoteError` sobre lo que se va a guardar;
2. `checkFormulaVersion(id, 'dealer')` **una vez**: las dos filas llevan el mismo
   `formula_version_id`;
3. `computeDealerQuote` dos veces en el servidor (una por contenedor), como hoy;
4. `getPublishedCardTemplateVersionId('dealer')` **una vez**: el mismo `card_template_version_id`;
5. `dealer_pair_id = crypto.randomUUID()` y **un solo**
   `.insert([fila20, fila40]).select('id, dealer_container')`.

PostgREST manda eso como **una sentencia `INSERT` en una transacción**: entran las dos o ninguna, y el
trigger diferido valida al commit. La RLS `quotes: insertar` (esquema:44751) se aplica por fila, sin
función nueva que clasificar. Redirige a `?quote=<id del 20>`, elegido por `dealer_container` y no por
el orden del `RETURNING`.

Las dos filas las arma una función pura `dealerPairRows(...)` sobre `dealerQuoteRow`
(`build-quote-dealer.ts:275`), con test. Al insertar, `trg_log_quotes` escribe **dos** `quote_created`
en `audit_logs`: la Actividad muestra dos altas, coherente con «cuenta 2». El resto de los triggers de
INSERT no hacen nada con una dealer (`trg_quotes_reject_trashed_anchor` no tiene ancla que mirar).

Una RPC haría falta sólo para lo que PostgREST no puede hacer en una petición: escribir dos filas con
valores distintos **y** comprobar una versión esperada. Eso pasa al editar (§3.3), no al crear.

## 3. Edición

### 3.1 Qué es de la pareja y qué de cada contenedor

| De la pareja (se edita una vez)                                                                                                                                                                                                                                                                        | De cada contenedor                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Título, cliente, precio del dealer, valor tabla, fee %, transferencia %, grúa, comisión, documentación, los dos dólares, factor DP, GA/IVA/ICE, **la póliza (manual o por fórmula, decisión #3)**, las constantes de «Avanzado», modo de cambio y mostrar Bs, el switch de export híbrido y el destino | Transporte, el valor de Export híbrido y los totales que salen de ellos (`computed_total_usd`, `_bob`, `_usd_blue`) |

### 3.2 Cómo se ve el cotizador

- **Sin selector de contenedor** (hoy `index.tsx:304-318`). El encabezado de la sección pasa a «Dos
  versiones: 20 Tn (1 vehículo) y 40 Tn (2 vehículos) · los montos son por vehículo».
- **Transporte**: una fila con dos celdas, «Transporte · 20 Tn» y «Transporte · 40 Tn», cada una con su
  ⚙ (`quote_dealer_transport_20` / `_40`), y **un solo «Elegir destino»** que abre la tabla de destinos (§4). _Corrección al implementarlo_:
  el diseño decía «un solo «?»», pero un «?» dentro de una de las dos celdas se lee como ayuda de esa celda; es un botón aparte, junto a la
  línea «Destino: …». Y las dos celdas van **apiladas a `xl`** (en media columna el rótulo se cortaba en «Transporte · …», justo donde se
  distingue el 20 del 40) y lado a lado desde `2xl` y entre `sm` y `xl`.
- **Export híbrido**: un switch y dos celdas (⚙ `quote_dealer_hybrid_export_20` / `_40`), §5. El rótulo visible es «Export híbrido · 20 Tn»
  (el largo, «Export híbrido / eléctrico · 20 Tn», se cortaba a 390 px); el ⚙ y el switch conservan el nombre completo.
- **Totales**: dos tarjetas de total lado a lado, «20 Tn · 1 vehículo» y «40 Tn · 2 vehículos»;
  apiladas en teléfono. _Corrección_: van **a todo el ancho debajo de las dos columnas**, no en la columna izquierda: en media columna
  (`xl`) dos tarjetas con el total en Bs no caben.
- **«Vista previa»** muestra las dos tarjetas.
- **Sin pestañas**: sólo difieren dos celdas, y una pestaña escondería uno de los dos totales, que es
  justo lo que el asesor compara.

### 3.3 Guardado atómico con control de concurrencia

`updateDealerQuotePair` llama a una RPC nueva:

```sql
update_dealer_quote_pair(
  p_pair_id             uuid,
  p_expected_updated_at timestamptz,
  p_shared              jsonb,   -- columnas compartidas: se escriben iguales en las dos
  p_per_container       jsonb    -- {"20": {...}, "40": {...}}: transport, hybrid_export_cost, computed_total_*
) returns jsonb
language plpgsql security invoker
```

1. `assert_not_blocked()`, como las demás RPC.
2. Bloquea las dos filas `SELECT … FOR UPDATE … ORDER BY id` (el orden evita un abrazo mortal con
   `delete_quote`). Como invocador, Postgres le aplica la política de UPDATE `quotes: editar` (autor o
   admin/owner, esquema:44737): la RLS es la que autoriza.
3. Si no ve ninguna, un `SELECT` común (`quotes: leer` es `USING (true)`) distingue «sin permiso»
   (`42501`) de «ya no existe». Nunca sale como conflicto.
4. Si `max(updated_at)` ≠ `p_expected_updated_at` → `raise exception … using errcode = 'PT409'`. Las
   dos filas comparten `updated_at` (se escriben en la misma transacción, y desde §1.2 los contadores
   no lo mueven), así que alcanza un token.
5. Escribe las compartidas desde `jsonb_populate_record(null::quotes, p_shared)` en las dos filas —
   **iguales por construcción**, el trigger sólo lo confirma— y las cinco por contenedor en cada una.
   Nunca escribe `import_source`, `kind`, `dealer_container`, `dealer_pair_id`, `created_by` ni
   `created_at`.
6. Devuelve los dos ids y el `updated_at` nuevo.

Las listas de columnas son explícitas en el cuerpo y un test de paridad las fija contra
`DEALER_PAIR_SHARED_COLUMNS − DEALER_PAIR_LIFECYCLE_COLUMNS` y `DEALER_PAIR_PER_CONTAINER_COLUMNS` (§1.1), que a su vez tienen
que cubrir las claves de `dealerQuoteRow` menos las de identidad (`import_source`, `kind`, `dealer_container` y las tres anclas
a vehículo). Fuera de ellas quedan sólo `card_template_version_id`, que la action fija aparte, y `dealer_destination`, que llega
con el cotizador de P4. `REVOKE ALL … FROM PUBLIC, anon`, `GRANT EXECUTE …
TO authenticated` y entrada en `MANIFEST_FUNCTIONS`. Es `INVOKER`, así que no va en `trash-readers.ts`
(esa red mira sólo las `DEFINER`).

Del lado de la aplicación:

- El editor lee `updated_at` de las dos y lo pasa **como string**: un `Date` de JavaScript pierde los
  microsegundos y cada guardado volvería con 409.
- La action recalcula con la fórmula de la propia cotización y vuelve a fijar la plantilla publicada en las dos. _Precisión_: «con la
  fórmula de la propia cotización» es `checkFormulaVersion(links.formula_version_id, 'dealer')` (que llama a `getFormulaVersionById`)
  **una vez**, con el `formula_version_id` que trae el editor, como el Editar de hoy; `computeDealerQuote` no lee la fórmula, todas las
  constantes llegan en los inputs.
- Un `PT409` se reconoce con `conflictFlag` (`src/lib/db-conflict.ts`): «Alguien guardó esta
  cotización mientras la editabas», con «Recargar» (el `router.refresh()` de ese camino de error es el
  caso (b) de `CLAUDE.md`). El camino de éxito revalida y no refresca.

### 3.4 Editar una sola por URL

- `/cotizaciones/<id>/editar` con el id de cualquiera de las dos lee la pareja por `dealer_pair_id`
  (dos filas, acotado por diseño, anotado junto a la query) y abre **el cotizador de la pareja**. El
  `returnTo` no cambia. _Hecho así_: la lectura es `getDealerPairForEdit` (`DEALER_PAIR_EDIT_SELECT`: contenedor, transporte, export,
  destino y `updated_at`), una consulta aparte que corre junto a las de la página; `updated_at` **no** entra a `QUOTE_DETAIL_SELECT` ni a
  `QuoteDetail` (no ensancha el drawer ni el listado). Una pareja que no son exactamente un 20 y un 40 da 404. El cotizador de una pareja en
  edición se remonta cuando cambia su `updated_at` (la `key` de `NewQuoteSwitcher`): sin eso, «Recargar» tras un 409 dejaría el estado local
  viejo.
- Un `PATCH` directo por la API que cambie una columna compartida en una sola fila muere en el commit
  con `23514`. Cambiar el contenedor o la pareja, también. Una por contenedor (transporte de la de 20
  sola) pasa, igual que hoy cualquier PATCH directo puede escribir montos: no es un agujero nuevo.

### 3.5 Las sueltas

Se abren en el modo de hoy, con su selector, y siguen guardando con `updateDealerQuote`. El alta suelta
desaparece de la pantalla: desde `/cotizaciones/nuevo?source=dealer` sólo se crean parejas.

## 4. Transporte

- En la tabla de destinos (`transport-rates-dealer-table.tsx`; hoy sólo es clicable la columna del
  contenedor actual, `priceOf`, `:42`) **la fila entera es el botón**: llena la de 20 con `price_20` y
  la de 40 con `price_40`, y guarda el destino.
- Un destino al que le falta uno de los dos precios queda deshabilitado, con «Falta el precio de
  40 Tn»; admin/owner lo completan ahí mismo, como hoy.
- **Sí se guarda el destino**, en `dealer_destination`, igual en las dos filas. Con dos montos que
  salen de una sola elección, sin el nombre nadie sabe después si $9.600 / $5.800 fue Miami o se
  tipeó. Es **texto, foto del nombre, sin FK**: las tarifas se editan y se borran, y la cotización
  guarda lo que se cotizó.
- Editar a mano cualquiera de las dos celdas de transporte lo borra: el destino sólo se muestra
  mientras los montos son los de esa fila.
- El motivo de la parte anterior para no recordarlo —reponer el destino al cambiar de contenedor
  (`DECISIONES.md`, 2026-10-31)— desaparece con el selector.
- Se ve en el cotizador (junto a las celdas) y en el desglose del drawer («Transporte · Miami»). _Hecho así_: `dealer_destination` entra a
  `QUOTE_BASE_COLUMNS` y al `Pick` de `QuoteWithLinks`, y `dealerAppraisalSections` lo rotula; la pestaña Cambios lo llama «Destino del
  transporte».

> **PREGUNTA PARA EL USUARIO** — ¿el destino sale también en la tarjeta o en el texto de Compartir?
> **Recomendación: no** por ahora; la tarjeta sigue al Excel, que no lo muestra. Agregarlo después es
> una variable más en la plantilla dealer.

## 5. Export híbrido

> **Reemplazado el 2026-11-04** por el tipo de vehículo (`constants_snapshot.vehicle_type`, las pills de USA): el export
> sólo cuenta con Híbrido / Eléctrico, y sigue siendo uno solo para la pareja. Lo de abajo es el diseño original, que se
> conserva como registro (`docs/DECISIONES.md`, «El tipo de vehículo de Compra dealer USA»).

Un switch para la pareja:

- **Apagado**: las dos sin export, con `hybrid_export_removed: true` en los dos `constants_snapshot`.
- **Prendido**: cada celda carga el valor de su contenedor (1200 / 600 en la v1 de la fórmula) y se
  edita por separado.

Que el switch sea el mismo en las dos lo garantiza la igualdad de `constants_snapshot` (§1.1).

## 6. `/cotizaciones` y el detalle

### 6.1 Orden y desempate

`buildQuotesQuery`, el paso 2 del colapsado (`quotes-list.ts:347`) y el historial del lead ordenan por:

```
created_at desc, dealer_pair_id desc nulls last, dealer_container asc, id desc
```

La pareja comparte `created_at` —nace en el mismo INSERT y el trigger lo exige—, así que sus dos filas
quedan **contiguas, la de 20 primero**. `id desc` es el desempate determinista para todas las
cotizaciones, que hoy no tienen ninguno.

### 6.2 Una pareja nunca se parte entre páginas

Se sigue paginando por desplazamiento (no hay cursor que conservar). Una función pura
`keepPairsTogether(rows, from, size)` en `cotizaciones/lib/`, con test:

- se lee `range(max(0, from - 1), to + 1)`: una fila de cada lado;
- si la última fila de la página es el 20 de una pareja cuyo 40 viene después, **pasa a la página
  siguiente**;
- si la fila `from - 1` es el 20 del 40 que abre la página, **se antepone**;
- se compara `dealer_pair_id`, no sólo el contenedor.

Las páginas quedan de 19 a 21 tarjetas, la última nunca queda vacía (sólo se mueve una fila hacia
adelante si hay otra después), y el total sigue contando filas. La misma función corta la lista en JS
del modo colapsado y el historial del lead (`leads/queries/lead-quote-history.ts` y su `.client.ts`,
páginas de 10). Implementada como `keepPairsTogether(window, {from, size, pairOf})` en `cotizaciones/lib/quote-pairs.ts`, con
`pairWindow(from, size)` que dice qué filas leer; el test recorre todas las páginas de listas con parejas en todas las posiciones del
corte y comprueba que cada fila sale una vez, que ninguna pareja asoma por un borde y que las páginas son de `size - 1` a `size + 1`.

### 6.3 La hermana, la marca y el drawer

- **Hidratación**: consulta de seguimiento `.in('dealer_pair_id', <pares de la página>)` —acotada por la
  página (`CLAUDE.md`, «Acotar una query de seguimiento…»)— con el SELECT completo. Sólo de las parejas que quedaron
  con **una** fila en la página (si están las dos no hay nada que traer): ≤ 21 en una página paginada. **La búsqueda libre
  también la necesita** (sus 500 filas se filtran en JS y un filtro de total puede dejar una sola de la pareja en cualquier
  lugar, no sólo en el borde), con hasta 250 ids: no entran en una URL (≈ 208 uuids), así que la consulta va **troceada de a 100**.
  Un error de esta lectura sale en el aviso de la página; no se toma por «no hay hermana».
- **Tarjeta**: un chip «20 Tn» / «40 Tn» (también en una dealer suelta; hoy la tarjeta no muestra el contenedor) y, en el hueco de
  «siblings» («Historia» de `quote-card.tsx`), «Pareja · 40 Tn: $63.460», que abre el drawer en la otra. El monto sale del mismo
  `resolvePrimaryPrice` que el de la propia tarjeta (mismo modo de cambio).
- **Drawer**: un «20 Tn | 40 Tn» arriba de las pestañas, junto al aviso `soldElsewhere` (en
  `quote-quick-drawer-body.tsx`), que cambia `?quote=` a la hermana. El listado suma las hermanas
  hidratadas a su búsqueda por id, así que abre aunque un filtro la haya dejado fuera de la página.
- Los otros puntos de entrada del `QuoteQuickDrawer` son **dos**, no tres: la ficha del lead (su hermana está en la misma página del
  historial, por §6.2, así que no hay consulta) y la ficha del chat (`fetchQuotePairSibling`, por `dealer_pair_id`; a lo sumo una
  por el índice único). **El «drawer del lead» no abre un `QuoteQuickDrawer`**: su pestaña Cotizaciones es una lista propia, y ahí sólo
  aplican el orden, `keepPairsTogether` y el chip de contenedor (corrección del diseño original, que le "pasaba la hermana").
  Quedan sin tocar los lugares que abren una cotización por vehículo (logística, el cotizador USA): una dealer no tiene vehículo.
- No hace falta una página `/cotizaciones/[id]`: el detalle es el drawer, y `/editar` de cualquiera
  abre la pareja (§3.4).

### 6.4 Filtros y búsqueda

- Los filtros siguen **por fila**. Total, reportadas y favoritos pueden traer una sola de la pareja:
  se ve su tarjeta, con la línea hacia la otra. `fuente=dealer` trae las dos.
- No hace falta un filtro de contenedor.
- La búsqueda es por título, que es compartido: coinciden juntas. El tope de 500 de la búsqueda
  (`QUOTES_SEARCH_CAP`) puede cortar una pareja en el borde; la hidratación lo cubre.

### 6.5 Índice y medición

```sql
create index quotes_list_order_idx on public.quotes
  (created_at desc, dealer_pair_id desc nulls last, dealer_container, id desc)
  where deleted_at is null;
```

En el mismo sentido que el `ORDER BY` (si no, el planificador agrega un Incremental Sort). La consulta
pasa a llevar `.is('deleted_at', null)` explícito, además de la política RESTRICTIVE, para que el
predicado del índice parcial quede implicado sin depender de cómo se inyecta la política. Se mide según
`escala.md` con `scripts/medicion-dealer-pareja-listado.sql`: 50.000 cotizaciones con parejas
reales, `EXPLAIN (ANALYZE, BUFFERS)` como `authenticated`, antes y después. Los números están en
[DECISIONES.md](DECISIONES.md), 2026-11-04 (P2): la página 1 pasa de un Seq Scan con Sort de las 50.000 filas (255 ms) a un Index Scan
sobre `quotes_list_order_idx` (0,9 ms, 22 buffers de `quotes`).

### 6.6 Otros lectores

- **Monto de la tarjeta del lead** (`leads/queries/leads-list.ts:281-303`, «la cotización más
  reciente»): con una pareja, empata en `created_at` y hoy saldría cualquiera de las dos. Se agrega el
  desempate `dealer_container` (NULL al final) e `id`, con test.

  > **PREGUNTA PARA EL USUARIO** — ¿qué monto muestra la tarjeta del lead cuando lo último es una
  > pareja? **Recomendación: el de 20 Tn**, la primera de la pareja en todos los listados.
  > _Ejecutado con la recomendación (P2): `latestQuoteAmountByLead`, pura y con test, desempata por contenedor y `id` sin depender del
  > orden de llegada._

- **Selector de cotizaciones del chat** (`queries/quote-search.client.ts:31-38`): dos entradas con el
  mismo título; se les agrega el contenedor. **Lo mismo la burbuja de la ficha en la conversación y la cita de una respuesta**
  (`quoteReferenceLabel`: «Título · 20 Tn»), sólo en una dealer en pareja; una suelta sale como siempre.

### 6.7 Deuda que se anota y no se arregla acá

- El tope de 2000 del colapsado es 1000 en la práctica (`max_rows`), y trunca en silencio.
- La consulta del monto del lead (`leads-list.ts:284`) no tiene cota: con más de 1000 cotizaciones
  entre los leads de una tanda, trunca en silencio. La pareja duplica las filas que trae.

## 7. Compartir (decisión #7)

- `ShareModal` recibe la pareja —los dos `exportData`— y muestra un selector **«Las dos · 20 Tn ·
  40 Tn»**, con «Las dos» por defecto.
- **Imagen**: «Las dos» es un solo PNG con las dos tarjetas dealer de hoy (la plantilla v2 ya rotula el
  contenedor, `dealerContainerTitle`, `build-quote-dealer-export-data.ts:48`) una debajo de la otra. Con
  una elegida, sólo esa. Copiar y descargar funcionan igual.
- **Texto**: una función pura `buildDealerPairShareSummary(p20, p40)`, hermana de
  `buildDealerShareSummary` (`:259`): el título, las líneas comunes una vez, un bloque por contenedor
  (encabezado, transporte, export si lo hay, total) y la nota. El texto con IA reescribe ese texto base,
  como hoy (`ShareModal.tsx:163-185` manda el texto base a `/api/share/generate`).
- Se abre desde el botón de compartir de la tarjeta y del drawer, que ya tienen la hermana (§6.3). **Corrección al
  implementarlo**: la tarjeta (`QuoteCard`) no recibía la hermana como objeto (sólo la línea «Pareja · 40 Tn», que es un
  `vm`), así que `quotes-list-client` se la pasa en una prop nueva (`pairSibling`); el drawer ya la tenía y cubre el
  listado, la ficha del lead y la del chat. Hay un tercer montaje de `ShareModal` (`quote-item-actions-panel`, sin
  hermana): queda con una cotización y sin selector, igual que cualquier pareja sin hermana cargada.
- **El contrato en el código**: `ShareModal` gana la prop opcional `pair` (`SharePair`, en `share/quote-share.ts`:
  las dos versiones, el resumen de «Las dos» y el rótulo del archivo), armada por `buildShareDealerPair`
  (`cotizaciones/lib/share-dealer-pair.ts`), que devuelve `null` —y el modal abre sin selector— si no hay hermana o no es
  un 20 y un 40 de la misma pareja. Se arma sólo con el modal abierto y reutiliza la `cardDefinition` ya resuelta de la
  abierta (la plantilla, `exchange_mode` y `show_bob` son columnas compartidas, §1.1): cero lecturas nuevas.
- **El texto**: `ShareSummary` gana `sections` (un bloque por contenedor). `buildDealerPairShareSummary` pone como título
  el de la tarjeta («COTIZACIÓN VEHÍCULOS DEALER EEUU - BOL»), lo común una vez y un bloque por contenedor; **un rubro
  común que difiera entre las dos cae en el bloque de cada una** en vez de esconderse (la base lo impide, §1.1, pero la
  función es pura y no lo da por hecho). El destino no sale (§4).
- **Fuera de alcance**: el editor `/compartir/[id]` sigue con una cotización, la que se abrió.

## 8. Ciclo de vida

> **PREGUNTA PARA EL USUARIO** — ¿borrar e invalidar van siempre con la pareja junta, o se puede
> borrar sólo una (la que el cliente descartó)? **Recomendación: siempre juntas.** La de 20 queda como
> registro de lo que se ofreció, y el invariante «0 o 2 filas» (§1.1) se mantiene sin excepciones.
> _Ejecutado con la recomendación (P2): el modal y los avisos dicen «Se borran / invalidan las dos versiones (20 y 40 Tn)»._

| Operación                                  | Con la pareja                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Papelera y restaurar                       | **Sin cambios.** Una dealer no tiene ancla y nunca viaja (§0, hecho 7). Sin FK no hay nada en `TRASH_FOREIGN_KEYS`, y el trigger compara `deleted_at` / `trash_batch_id`: si un día dealer tuviera ancla, la papelera tampoco podría partir una pareja.                                                                                         |
| Borrar (`delete_quote`)                    | Sobre una emparejada borra **las dos**: las bloquea `ORDER BY id` y hace los chequeos de hoy (comprobantes, referencia viva en el chat) sobre las dos, nombrando el contenedor que frena. Confirmación: «Se borran las dos versiones (20 y 40 Tn)». `CREATE OR REPLACE` con su `REVOKE`; su entrada `filtra` de `trash-readers.ts` no cambia.   |
| Invalidar / reactivar (`set_quote_status`) | Cambia **las dos**. Es obligatorio: `status` es compartido, y cambiar una sola moriría en el commit.                                                                                                                                                                                                                                            |
| Reportar, favoritos, comentarios, adjuntos | Por fila. Reportar y marcar favorito ya no mueven `updated_at` (§1.2).                                                                                                                                                                                                                                                                          |
| Duplicar                                   | No existe para cotizaciones.                                                                                                                                                                                                                                                                                                                    |
| «Cotizar de nuevo»                         | Sobre una pareja abre el cotizador con los dos transportes, el export y el destino (`transport_20/40`, `hybrid_export_20/40`, `destination` en el prefill); sobre una suelta, con sus valores, y el otro contenedor toma los de la fórmula; el del drawer del lead (sólo título y cliente) abre el de la pareja. Siempre crea una pareja nueva. |
| Vincular a un lead                         | Compartido: cambiarlo en el cotizador cambia las dos.                                                                                                                                                                                                                                                                                           |
| Revisiones («Cambios»)                     | Por fila (el trigger es por fila): un cambio compartido aparece en las dos. Rótulo nuevo para `dealer_destination`: «Destino del transporte». `dealer_pair_id` nunca cambia, así que nunca aparece.                                                                                                                                             |
| Convertir a venta                          | Bloqueado para dealer, igual que hoy.                                                                                                                                                                                                                                                                                                           |

## 9. Conteos y métricas (decisión #9: cuenta 2)

Todos los sitios que cuentan o agregan cotizaciones, y qué pasa con una pareja:

| Sitio                                                                                                | ¿Ve dealer? | Con la pareja                                 |
| ---------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------- |
| `/cotizaciones`: total y paginación (`quotes-list.ts`)                                               | sí          | 2 filas                                       |
| Pestaña Cotizaciones del lead, ficha y drawer (`lead-quote-history.ts`, `.client.ts`) y su insignia  | sí          | 2 filas                                       |
| Monto de la tarjeta del lead (`leads-list.ts:281-303`)                                               | sí          | desempate → 20 Tn (§6.6)                      |
| Uso de plantillas de tarjeta (`queries/card-template-usage.ts`)                                      | sí          | 2: cada fila fija su versión                  |
| Selector de cotizaciones del chat                                                                    | sí          | 2 entradas, con contenedor                    |
| `get_analytics` (esquema:10838)                                                                      | sí          | 2 (hoy no tiene llamador)                     |
| Dashboards por rol, Finanzas, márgenes, presupuesto, «ya se vendió», pestañas del vehículo, papelera | no          | — cuentan por vehículo, y una dealer no tiene |

El dashboard del asesor no existe (redirige a `/leads`) y el de admin no lee cotizaciones. La
Actividad muestra dos altas (§2).

**Regla para el futuro**: una métrica de «propuestas» (por asesor, por mes) cuenta la pareja como una,
con `count(distinct coalesce(dealer_pair_id, id))`.

## 10. Las dealer existentes (decisión #10)

Ninguna migración de datos. Las sueltas quedan como están, se ven con su único contenedor y se editan
como hoy (§3.5). «Cotizar de nuevo» sobre una suelta crea una pareja nueva (§8).

Como dealer todavía no está en producción (§0, hecho 8), la pareja viaja en la misma tanda de despliegue. Su
migración va **antes** que el código —el listado ordena por `dealer_pair_id`— y lleva su caja en
[despliegue-repuestos.md](despliegue-repuestos.md). Código viejo contra la base nueva: no lee las
columnas nuevas, y sus dealer sueltas cumplen todos los CHECK.

## 11. Plan de ejecución

Orden: **P1 → P2 → P3 → P4**. La pareja **no se puede crear desde la pantalla hasta P4**: P2 y P3 se
prueban con parejas sembradas por `e2e/fixtures/db.ts`, así que ningún estado a medias llega a un
usuario. Por eso el cotizador va último y no segundo.

**Criterio común de terminado** (vale para las cuatro y no se repite abajo):

- migración aplicada con `supabase db reset` limpio con la CLI instalada (nunca `pnpm dlx`);
- `pnpm gen:types`, `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings;
  `pnpm test` verde; `pnpm gen:sql-snapshot` regenerado;
- los seis tests de posición de migración ajustados (`at(-N)` + 1 y las dos listas explícitas);
- `pnpm verify:demo` verde; `rbac-smoke --check` sin diferencias, o con baseline nueva y fila en el
  historial;
- la suite e2e completa sobre la app compilada (`pnpm test:e2e`) en verde, con el log de la corrida en
  su propio archivo, cuando la parte toca pantallas o lo que ellas leen;
- README de `cotizaciones` (y de `share` / `leads` donde se toquen) y entrada en `DECISIONES.md`;
- commit `tipo(scope): descripción` y `git status` limpio a la vista.

### P1 · Datos de la pareja

Migración `<fecha>_dealer_pareja.sql`: las dos columnas y sus CHECK, el índice único,
`quotes_check_dealer_pair()` con sus tres triggers diferidos, `quotes_set_updated_at`,
`update_dealer_quote_pair`, y `delete_quote` / `set_quote_status` de pareja. En TS: tipos,
`DEALER_PAIR_SHARED_COLUMNS` / `DEALER_PAIR_PER_CONTAINER_COLUMNS` y alias. Entradas en
`trash-readers.ts` y `MANIFEST_FUNCTIONS`. Caja en `despliegue-repuestos.md`. Ninguna pantalla cambia.

_Terminado_:

- **`test/sql-parity/dealer-pair-probe.ts`**, en `gen:sql-snapshot`, dentro de `BEGIN … ROLLBACK` con
  `set constraints all immediate` (sin eso un trigger diferido no corre antes del ROLLBACK; precedente
  `part-flow-config-probe.ts:714`). Prueba que:
  - el alta en bloque pasa; una sola, dos de 20 o una compartida distinta fallan;
  - el UPDATE de una compartida en una sola fila falla; cambiar contenedor o pareja falla;
  - borrar una sola falla y `delete_quote` borra las dos;
  - `set_quote_status` cambia las dos;
  - la RPC da `PT409` con un token viejo, `42501` a un asesor que no es el autor y pasa con el bueno;
  - favorito y reporte no mueven `updated_at`;
  - una dealer suelta no cambia en nada.
- **`test/sql-parity/dealer-pair.sql-parity.test.ts`** fija las listas de columnas del trigger y de la
  RPC contra las constantes de TS, los dos CHECK y que los tres triggers son diferibles. El snapshot no
  guarda `tgdeferrable` ni el `WHEN` y ensancharlo (`SqlTriggerSnapshot`) rompe cinco `toEqual` exactos de
  otros tests (`trash-triggers`, `llegadas-reales`, `documentos-renovacion`, `documentos-vencidos`,
  `vehicle-transition-roles`): **la sonda registra `pg_get_triggerdef()` de los tres triggers y el
  `indexdef` del índice único**, y el test de paridad lee eso (precedente: `parts-wait-lift-probe.ts`).
- `e2e/cotizacion-compra-directa.spec.ts` verde **sin cambios**: las sueltas siguen iguales.

_Hecho el 2026-11-04._ Lo que apareció al implementarlo, además de la lista de columnas del §1.1 (ver
[DECISIONES.md](DECISIONES.md), 2026-11-04):

- **Un guardián de `china` lo bloqueaba**: `china-units-bodies.test.ts` («`quotes` no se toca») prohíbe en
  toda migración posterior a `20261003220000` un `ALTER TABLE public.quotes` y un trigger sobre `quotes`
  sin permiso por nombre. Se agregaron las excepciones (`DELIBERATE_QUOTE_ALTERS` y
  `DELIBERATE_QUOTE_TRIGGERS`), como ya las tenía la migración de Compra dealer USA.
- **«Favorito y reporte no mueven `updated_at`» vale para los cuatro orígenes** (la función es de toda la
  tabla), y es la única diferencia observable en USA, China y Oficina: se midió con el mismo script antes y
  después de la migración y la sonda lo fija. Nada lo lee.
- **La RPC escribe en una sola sentencia** y valida que `p_shared` y `p_per_container` traigan exactamente las
  claves esperadas (`22023`): una columna nueva que se agregue a TypeScript y no a SQL falla fuerte en el
  primer guardado en vez de pisar un valor con `NULL`.
- **Cambiar el contenedor de una fila emparejada lo frena el índice único (`23505`)** antes que el trigger.
- **La prueba corre bajo `SET CONSTRAINTS ALL IMMEDIATE`**, y aparte se mide que los chequeos son diferidos:
  dos sentencias que juntas dejan la pareja entera pasan; una fila sola cae al volver a inmediato.

### P2 · Listado, detalle y ciclo de vida

Orden, índice y medición (§6.1, §6.5); `keepPairsTogether` con test; hidratación de la hermana; chip y
línea de la tarjeta; «20 Tn | 40 Tn» del drawer y la hermana en sus otros puntos de entrada; historial
del lead; desempate del monto del lead; contenedor en el selector del chat; confirmaciones de borrar e
invalidar. En los fixtures, `seedDealerPair` (y `readCompraDirecta` con contenedor).

_Terminado_: **`e2e/cotizaciones-dealer-pareja-listado.spec.ts`** —con filtros que aíslan las filas
sembradas—:

- una pareja sembrada justo en el borde de la página 1 aparece entera en la 2;
- el drawer pasa de una a otra;
- un filtro de total que sólo agarra la de 40 muestra una tarjeta, con su línea hacia la de 20, y el
  drawer abre la de 20;
- la pestaña Cotizaciones del lead las muestra juntas;
- borrar desde la tarjeta borra las dos; invalidar una invalida las dos;
- una de 40 citada en el chat frena el borrado de la pareja con el mensaje que la nombra.

Más la medición antes/después de §6.5 reportada en `DECISIONES.md`.

_Hecho el 2026-11-04._ Lo que apareció al implementarlo (detalle en [DECISIONES.md](DECISIONES.md), 2026-11-04 · P2):

- **El «drawer del lead» no abre un `QuoteQuickDrawer`** (§6.3, corregido arriba): sólo recibe el orden, `keepPairsTogether` y el chip.
  La ficha del lead no necesita hidratar la hermana.
- **La hidratación también la necesita la búsqueda libre**, y ahí son hasta 250 ids: va troceada de a 100 por el `414` (§6.3).
- **El índice lo usa también la forma vieja** (`order by created_at desc`): su prefijo la sostiene, así que ganan los cuatro orígenes.
- **`quotes_check_dealer_pair` pierde el EXECUTE de `authenticated`** en la misma migración del índice (pedido de P2), y `rbac-smoke`
  pasa su fila de `granted` a `revoked`.
- **Deuda de §6.7 confirmada con número**: el paso 1 del modo agrupado ve 1000 de las 50.000 cotizaciones (`limit(2000)` → `max_rows`).

### P3 · Compartir — hecha el 2026-11-04

`ShareModal` con la pareja y el selector, la imagen con las dos tarjetas y
`buildDealerPairShareSummary` con test.

_Terminado_: **`e2e/compartir-dealer-pareja.spec.ts`** — sobre una pareja sembrada, el modal abre en
«Las dos» con dos tarjetas en el nodo que se exporta; el texto trae los dos totales; elegir «40 Tn»
deja una tarjeta y un total; descargar produce el PNG.

_Hecho el 2026-11-04._ Lo que apareció al implementarlo (detalle en [DECISIONES.md](DECISIONES.md), 2026-11-04 · P3):

- **Las dos rutas del PNG son dos nodos** (`imageRef` visible, `exportRef` fuera de pantalla): las dos pasan por el mismo
  `ExportCards`, y el e2e **mide el PNG** de cada una (descargado y leído del portapapeles), no sólo cuenta tarjetas.
- **La tarjeta del listado necesitaba la hermana como objeto** (§7, corregido arriba).
- **Los dos dorados del Excel no son una pareja**: salen de entradas distintas (dealer 65.000 vs 36.000), así que el test de
  `buildDealerPairShareSummary` los usa como pareja «divergente» (y comprueba que lo que difiere cae en cada bloque) y
  prueba además una pareja real, con las mismas entradas.
- Abrir desde la de 40 arranca en «Las dos» con la de 20 arriba; `/compartir/[id]` y su enlace siguen con la abierta.

### P4 · El cotizador de la pareja — hecha el 2026-11-04

Celdas gemelas, un switch, dos totales, vista previa doble y sin selector (§3.2); la tabla de destinos
que llena las dos y guarda el destino (§4); `saveDealerQuotePair` (insert en bloque) y
`updateDealerQuotePair` (RPC, 409 con «Recargar»); `/editar` de cualquiera abre la pareja; prefill y
«Cotizar de nuevo» (pareja, suelta y drawer del lead); el modo suelta para las existentes;
`dealerPairRows` con test (los dos dorados del Excel salen de entradas distintas, así que cada uno se
prueba como su propia pareja y se mira el total de su contenedor).

_Terminado_: **`e2e/cotizacion-dealer-pareja.spec.ts`**:

- el alta desde un destino crea dos filas con los dos precios y el destino guardado;
- editar una compartida cambia las dos;
- con dos pestañas abiertas, la segunda en guardar recibe el aviso de conflicto y «Recargar»;
- `/editar` de la de 40 abre la pareja;
- tocar un transporte a mano borra el destino;
- una suelta se sigue editando con su selector;
- «Cotizar de nuevo» de una pareja crea otra.

`e2e/cotizacion-compra-directa.spec.ts` se adapta: el alta ya no tiene selector, y las tarjetas con el
mismo título se distinguen por contenedor.

_Hecho el 2026-11-04._ Lo que apareció al implementarlo (detalle en [DECISIONES.md](DECISIONES.md), 2026-11-04 · P4):

- **Un solo hook y un solo componente para los tres modos** (pareja nueva, pareja existente, suelta): `DealerState.container === null` es la
  pareja. Evita duplicar ~500 líneas de celdas compartidas; el discriminador lo cuida el typecheck (`strict`).
- **`updated_at` no entra a `QuoteDetail`** (§3.4): una consulta aparte de dos filas (`getDealerPairForEdit`) lo trae, junto con el otro
  transporte, el otro export y el destino.
- **«Cotizar de nuevo» necesita la hermana**: `prefillParamsForQuote` recibe la otra mitad como tercer argumento y la tarjeta, el drawer y el
  historial del lead se la pasan (ya la tenían); el contenedor deja de viajar por URL.
- **Tres correcciones de pantalla** (§3.2): las celdas gemelas apiladas a `xl`, el rótulo corto «Export híbrido · 20 Tn», los totales a todo el
  ancho. Las vio el recorrido con capturas (1280, 1536 y 390 px, asesor y admin), no el e2e.
- **El destino sale en el desglose del drawer** (§4), con `dealer_destination` en `QuoteWithLinks`.
