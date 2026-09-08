# Próximos pasos

Extraído de lo que el propio código y los README de features ya documentan
como incompleto o diferido — no son propuestas nuevas, son gaps que alguien
ya dejó anotados y nadie cerró todavía. Cada punto tiene su archivo/línea.
Ver [ESTADO.md](ESTADO.md) para la foto completa por feature.

## `logistica` — 4 "pendientes conocidos" de la propia README (líneas 1069–1104)

El rediseño (`docs/logistica-redesign.md`) cerró F0–F13; estos son los
límites que ese cierre aceptó a propósito, no deuda oculta:

- **Índice de `document_type_id` (F11)**: `/logistica/archivos/tipo/[id]` es
  un scan filtrado sobre `vehicle_documents` (no hay índice standalone por
  tipo). Candidato a índice si esa hoja se pone lenta.
- ~~**8 de 12 fases logísticas sin documento esperado (F3/F4)**~~ **✅ RESUELTO
  en G3 (2026-09-07), y el número estaba mal**: eran **5**, no 8 — el conteo
  daba por cubiertas solo las 4 fases que tocó F3 y no sumaba las 3 que ya
  cubrían los 6 requisitos bloqueantes previos (§0 de
  `docs/logistica-redesign-v2.md`). La migración `20260907160000` sembró las 5
  que faltaban, todas `is_blocking = false`. **Cobertura: 12/12.**
- **Borrado seguro de documento común de embarque/DUI**
  (`src/features/logistica/README.md:1130`): pendiente de **decisión**, no de
  implementación — las tres opciones ya están descritas en la sección
  "Documento común".
- **Bug menor de contraste**: `customs-card.tsx`'s `AFORO_STYLE` pinta texto
  con el hue base del tema en vez del token `-ink` correspondiente — viola la
  regla de `CLAUDE.md` sobre color de texto. `shipment-card.tsx` no tiene este
  problema. ⚠ Desde G11 ese archivo **no se renderiza en ningún lado**
  (`CustomsCard` murió con G8 y `TaxDueBadge` con el drawer operativo); se
  conserva a pedido. El reemplazo vivo es `lib/tax-payment.ts`, sin el bug y
  además consciente del pago. Ver «Deuda abierta» de
  `docs/logistica-redesign-v2.md`.

Además, fuera de esa lista: **el reporte consolidado de márgenes entre
vehículos** es "la única fase que queda sin construir" del alcance de
`logistica` (`src/features/logistica/README.md:18`).

## RBAC — Fases 4–7 diferidas (`docs/rbac/README.md`, `src/features/auth/README.md:165-170`)

Fases 0–3 + RPC de otorgamiento están hechas. Diferidas hasta que aparezca
caso de negocio: llevar las claves de permiso de **configuración, vehículos,
cotizaciones y leads** a `getEffectivePermissions()`. Mientras tanto ~20
páginas siguen comparando `role` de la perspectiva directamente, y
`getPerspective()` conserva su clampeo por eso mismo.

## `dashboard` — intentos de duplicado de lead (`src/features/dashboard/README.md:384-402`)

Sección propia "Pendiente" en el README: el inicio de admin no muestra
intentos de registrar un lead duplicado. Falta en la base, no en la UI —
tres piezas concretas, cualquiera destraba el resto:

- Un `notification_type` dedicado (`notify_duplicate_lead_attempt()` hoy usa
  `type = 'general'`, discriminado solo por título literal).
- Una política SELECT para admin/owner sobre `notifications` (hoy solo
  `recipient_id = auth.uid()`).
- Histórico de intentos (`check_lead_phone()` no persiste nada hoy).

## `share` — guardar plantillas en BD (`src/features/share/README.md:204-205`)

El documento del editor ya es JSON serializable. Falta la tabla, una
`action`, y sustituir el flujo actual de Copiar/Pegar JSON del panel Diseño.

## `agenda` — `updateEventRecipients` sin punto de UI · **cerrado**

**Cerrado (2026-09-02, commit `d2b2947`)**: el rediseño del drawer
(`event-quick-drawer/event-drawer-form.tsx`) agregó el checklist de
destinatarios a `EventFormFields`, reusado tanto en el alta como en la
edición — `updateEvent` llama a `updateEventRecipients` al guardar. Ya no
es un gap.

## `cotizaciones` (office) — copy provisional (`src/features/cotizaciones/office/lib/build-quote-office-export-data.ts:24`)

Bloque `COPY` marcado explícitamente `// ── COPY PROVISIONAL — pendiente de
texto definitivo`: los cinco textos fijos que ve el cliente en la
exportación de una venta de Oficina están centralizados a propósito para que
reemplazarlos sea tocar solo ese bloque.

## Mantenimiento pendiente ya señalado en `CLAUDE.md`

`vehicle_documents` se borra **suave** y a propósito no toca Storage (un
objeto de archivo puede estar referenciado por N filas). Limpiar los
objetos huérfanos que deja ese borrado suave sigue siendo, según el propio
`CLAUDE.md` (sección "Imágenes subidas por el usuario"), una tarea de
mantenimiento pendiente — no tiene todavía el equivalente a
`avatar-gc` que sí existe para avatares.

## `pg_default_acl` sigue dejando `EXECUTE` a `anon` en los RPC nuevos, pese al `REVOKE ALL FROM PUBLIC`

Encontrado escribiendo `convert_quote_to_sale`
(`supabase/migrations/20260829010000_convert_quote_to_sale.sql`). El patrón
del repo (`REVOKE ALL … FROM PUBLIC` + `GRANT … TO authenticated,
service_role`, sin mencionar `anon`) parte de que revocar de `PUBLIC` deja a
`anon` sin `EXECUTE`. No es así: un default-ACL (`pg_default_acl`) que ya
apunta a `anon` directamente —no vía `PUBLIC`— sigue entregándole `EXECUTE`
a toda función nueva del schema `public` en el momento de crearla, y ese
`REVOKE ALL FROM PUBLIC` no lo toca porque nunca pasó por `PUBLIC`. No es una
brecha real hoy: `assert_authenticated()` corta primero en toda función que
lo llama, así que `anon` sigue sin poder hacer nada. Se verificó el mismo
default-ACL en `set_quote_status`, `delete_quote` y
`delete_vehicle_document` — no es un caso aislado de esta función. Cerrarlo
de verdad no es una corrección por función: es un `REVOKE … FROM anon` a
nivel de `ALTER DEFAULT PRIVILEGES`, repo-wide.

## `configuracion` — `quote_exchange_mode = 'unified'` pasa la validación y muere en el CHECK — **cerrado**

**Cerrado en `supabase/migrations/20260905010000_quote_exchange_mode_unified_check.sql`**:
se agregó `'unified'` a `app_settings_exchange_mode_chk` y a
`quotes_exchange_mode_chk`. La decisión de producto que este hallazgo dejaba
abierta (¿el modo unified existe de verdad o es vestigial?) quedó resuelta:
**existe de verdad como 4º modo de display** ("un solo dólar, el paralelo",
elegible por cotización en USA/Oficina, heredado del ajuste global en China),
implementado de punta a punta en el cotizador. Lo vestigial es otra cosa —
tres columnas de una _futura_ tasa unificada separada
(`app_settings.quote_unified_dollar`, `quotes.unified_dollar`,
`quotes.computed_total_unified`), que el modo `unified` actual NO usa
(reutiliza `blue_dollar`/`computed_total_usd_blue`). Quedaron comentadas como
tales en la misma migración, sin dropear.

Contexto original del hallazgo, para referencia: `EXCHANGE_MODE_VALUES`
(`src/features/configuracion/lib/quote-settings.ts:54-59`) y el chequeo
interno de `update_quote_constants`
(`supabase/migrations/20260824040742_remote_schema.sql:4729-4732`) ya
aceptaban los cuatro valores `official | blue | unified | both`, pero el CHECK
de la tabla (línea 4841 del mismo archivo) no — guardar `unified` pasaba la
validación de TypeScript y la del RPC, y moría en el CHECK con un error de
Postgres crudo.

## `configuracion` — `PortsMap` quedó sin ningún punto de entrada en la UI

Encontrado auditando el rediseño del hub de `/configuracion` (commits
`986afb5`→`8a812a2`, 2026-09-02). `configuracion/components/ports-map.tsx`
(`PortsMap`) **no tiene ningún importador en todo `src/`** (verificado con
grep): no hay ruta `/configuracion/puertos`, ninguna tarjeta de `ConfigHub`
lo enlaza, y `src/lib/layout/nav.ts` no tiene ninguna entrada hacia él. El
propio README de `configuracion` lo describe en "Puntos de extensión" como
"sin ruta ni tarjeta propia todavía... sin implementación decidida", que
lee como una decisión diferida — pero no aclara que el componente quedó sin
ningún punto de entrada real hoy. No se puede determinar del diff si
perder el acceso fue deliberado (se dejó el componente vivo a propósito
para una tarjeta futura) o un efecto colateral del reemplazo de
`ConfiguracionPanel` por `ConfigHub` que nadie notó. No se toca acá — es
código bajo `src/`, decisión de producto más que de documentación.

## Fugas de visibilidad abiertas (`docs/buscador-global.md` §11)

Del inventario que se hizo para diseñar el buscador global. **F1, F2, F3 y F5
se cerraron el 2026-08-28** (migraciones `20260828030000`, `20260828040000`,
`20260828050000`, `20260828060000`; el porqué de cada decisión está en
`docs/DECISIONES.md`). Quedan estas tres.

### F4 — `/cotizaciones?q=` filtra por nombre de lead sobre una tabla sin RLS · **baja, frágil**

`getQuotesList` trae hasta `QUOTES_SEARCH_CAP = 500` cotizaciones (`"quotes:
leer"` es `USING (true)`) y filtra en memoria contra `qt.lead?.full_name`
(`src/features/cotizaciones/queries/quotes-list.ts:281`). **La fuga no se
materializa hoy**: el embed es `lead:leads_safe(id, full_name)` y PostgREST sí
le aplica RLS al embebido, así que un lead ajeno llega `null` y no matchea.

Lo frágil es que no se evita por una decisión, se evita porque el embed
casualmente respeta RLS. Una línea que cambie `leads_safe` por otro join, o un
`!inner` mal puesto, la abre sin que nadie lo note. **Falta un test que fije el
comportamiento** — es lo que convierte una coincidencia en una garantía.

### F6 — campos internos protegidos sólo por la capa de consulta · **conocida y aceptada**

`office_vehicles.min_price_usd` y `.note` (el piso de negociación) y
`catalog_vehicles.purchase_price_china` (el costo de compra) viven en tablas
con `SELECT ... USING (true)`: cualquier autenticado los lee llamando a
PostgREST directo.

Ya está documentado y aceptado, con el razonamiento y el lugar donde se
arreglaría, en `src/features/catalogo/queries/office-vehicle-edit.client.ts`:
«ocultamiento en la APP, no un límite de seguridad […] Si algún día hay que
cerrarlo de verdad, el lugar es la RLS —una vista sin esas columnas para quien
no sea admin/owner—, no esta query». No cuenta como hallazgo nuevo; se lista
porque **un buscador es exactamente el tipo de superficie que erosiona esa
suposición**: hoy hay que _saber_ armar el request, y un buscador con
`select('*')` lo mostraría solo.

### `purchase_price_china` no tiene ni el gate de UI que sí tienen `min_price_usd` y `note` — asimetría a decidir

Aparte de F6, y no es una fuga sino una inconsistencia. Los dos campos de
Oficina tienen **dos** defensas de aplicación: la lista `PUBLIC_COLUMNS` de
`src/features/catalogo/queries/office-vehicles.ts` y el tipo
`OfficeVehiclePublic`, que **no compila** si alguien los lee
(`src/features/catalogo/types.ts:40`, `OfficeInternalField`).

El costo de compra en China no tiene ninguna de las dos: se renderiza **sin
ninguna condición de rol** en tres lugares —
`src/features/cotizaciones/china/components/quote/quote-catalog-card.tsx:51`,
`src/features/cotizaciones/china/components/quote/catalog-detail-body.tsx:88`
y `src/features/catalogo/components/china-quick-drawer/resumen-tab.tsx:72`
(este tercero no estaba en el inventario original).

Puede ser deliberado —el asesor necesita el costo para negociar— o puede ser
que nadie lo miró. Es **decisión de producto, no de código**: si es
deliberado, conviene dejarlo escrito al lado de `OfficeInternalField` para que
la próxima lectura no lo tome por olvido; si no lo es, es la más fácil de
cerrar de las seis.

### F7 — el gate de rutas se salta con una cabecera de prefetch · **informativa**

`src/proxy.ts` excluye del `config.matcher` toda petición con
`next-router-prefetch` o `purpose: prefetch`. Está **documentado y
compensado**: `src/app/(editor)/layout.tsx` hace `requireProfile()` por su
cuenta y el comentario lo dice.

Se anota porque el buscador global va a agregar destinos: **cada ruta nueva a
la que se pueda llegar desde el panel necesita su propio `requireProfile()`**,
no confiar en el proxy.

## Tres cosas que aparecieron cerrando F1–F5 y no son parte de esas fugas

- **`AcquireButton` no puede llegar nunca a una adquisición exitosa.** Se
  renderiza sólo si `!lead.phone_visible && !isAdmin`
  (`lead-contact-card.tsx:63`, con `hasAccess = lead.phone_visible || isAdmin`
  en `app/(dashboard)/leads/[id]/page.tsx:134`). Para un asesor, ver un lead
  sin fila activa en `lead_advisors` implica `created_by = auth.uid()` —que es
  justo el caso donde `acquire_inactive_lead()` levanta `'Eres el creador
original de este lead'`—, y para un admin `hasAccess` es siempre `true`. O
  sea: el botón sólo puede dar error, y la capacidad existe únicamente por
  PostgREST. O se le da una pantalla de verdad (una lista de leads inactivos
  reclamables, que además le pondría un conjunto enumerable al RPC), o se saca
  el botón.
- **Ninguna tabla con `deleted_at` en su policy de `SELECT` se puede borrar
  suave desde `authenticated`.** Postgres combina con `AND` la policy de
  `SELECT` de la tabla con la de `UPDATE` — incluso si esta última ya trae su
  propio `WITH CHECK` sin `deleted_at` — así que la de `SELECT` se sigue
  aplicando a la fila **nueva**: poner `deleted_at = now()` la deja fuera de
  su propia policy y falla con `42501 new row violates row-level security
policy`, para el autor y para un admin por igual (doc oficial de
  `CREATE POLICY`, sección de combinación de policies; verificado contra la
  base local con `ROLLBACK`, sin dejar rastro, contra `vehicle_documents` y
  `vehicle_expenses`). **No era sólo una observación**: `deleteVehicleDocument()`
  y `deleteVehicleExpense()` hacían exactamente ese `.update()` directo, así
  que "Eliminar" sobre un documento o un gasto de vehículo estaba roto para
  cualquier usuario real — con error visible (`toast.error` con el mensaje
  crudo de Postgres), no en silencio. Arreglado en `20260828070000`: ambos
  pasan por RPC `SECURITY DEFINER` nuevas (`delete_vehicle_document`,
  `delete_vehicle_expense`), mismo patrón que `delete_vehicle`/
  `delete_quote_comment`. **`events` se sumó a la lista de tablas cerradas
  (2026-09-02, commit `d2b2947`)**: `deleteEvent()` (`agenda/actions.ts`)
  pasa por la RPC nueva `delete_event` (migración `20260902040000`), mismo
  patrón. Las otras seis tablas con `deleted_at IS NULL` en
  su `SELECT` (`leads`, `follow_ups`, `opportunities`, `vehicle_follow_ups`,
  `vehicle_payments`, `sales`) no tienen hoy ninguna funcionalidad
  de borrado en la UI que las ejerza — quedan con la misma trampa latente,
  documentada acá para quien construya el próximo «eliminar» sobre alguna.
- **`docs/rbac/baseline.csv` está desactualizado desde el 2026-08-06**
  (commit `0ba782a`). `./scripts/rbac-smoke.sh --check` falla hoy con
  `policies_public 169 → 193` y `rls_tables_public 61 → 73`: es la deriva
  acumulada de las seis migraciones posteriores (`visited_items`,
  `catalog_vehicle_files`, `lead_strikethrough`, `quote_formula_versions`,
  `lead_origins`, los buckets de storage), no de nada reciente. **No se
  regeneró a propósito**: hacerlo ahora bendice tres semanas de cambios sin
  revisarlos uno por uno, que es exactamente lo que el baseline existe para
  evitar. Regenerarlo es una tarea propia, con lectura del diff.

## Buscador global — lo que la v1 de la capa de datos dejó afuera

La capa de datos se construyó el 2026-08-28
(`20260828080000_search_global.sql` + `src/features/buscador/`). Esto es lo que
quedó pendiente **a propósito**, no por olvido.

- **La UI entera.** El header no está tocado, no hay página de resultados. Lo
  que falta está enumerado en `src/features/buscador/README.md` § Puntos de
  extensión, y lo que no es negociable ahí son tres cosas: la línea «Simulando
  Asesor» **incondicional** (condicionarla a «hubo recorte» la convierte en el
  contador de existencia que el §8.1 prohíbe), el descarte de respuestas viejas
  por id de petición (abortar del lado del cliente no cancela el trabajo del
  servidor, y sin descarte el resultado de «toy» pisa al de «toyota»), y que un
  resultado fuera de alcance **no se renderice tachado ni en gris** — no llega
  al cliente y punto.

- **El límite auditado por sesión** (`docs/buscador-global.md` §8.2 punto 3, y
  §10.4, que ya lo daba por opcional). Un contador en memoria por `user_id` que,
  al superar el orden de 60 búsquedas por minuto, **no bloquea sino que registra
  en `audit_logs`** que hubo un barrido — nunca qué se buscó. No entra en la v1
  porque cuesta un valor nuevo del enum `log_action`, y ahí aplica la lección de
  `20260827020000` / `20260827020001`: **`ALTER TYPE … ADD VALUE` va en su propia
  migración**, separada de la que lo consume. Son dos migraciones para una
  mitigación que el propio documento clasifica como «deja rastro», no «frena».

- **Cotizaciones como entidad buscable.** Fuera de la v1, con el razonamiento en
  `docs/buscador-global.md` §3.2 y en `docs/DECISIONES.md`. El orden correcto es
  llevar primero a la base el recorte que hoy vive sólo en `getQuotesList`.

- **Los catálogos archivados** (`is_active = false`) no aparecen en el buscador
  para nadie, ni para un admin, aunque `/catalogo` sí se los muestra
  (`includeInactive: canManage`). Es el mínimo común y evita una perilla que un
  llamante por PostgREST pueda dar vuelta. Si se quiere paridad, el cambio es un
  parámetro derivado en el servidor — con el costo de convertir al buscador en
  otra puerta a algo que la UI esconde, que es la forma exacta del problema de
  F6.

- **Los cuatro índices del §9.1 que no se crearon**, con sus números en la
  cabecera de la migración. Los dos de catálogo tienen su `WHERE` ya escrito con
  la expresión concatenada que necesitan, así que crearlos es una migración de
  una línea y ningún cambio de consulta; el cruce medido está en las ~5.000
  filas (hoy hay 12 y 20).

## `vehicles-list.ts` arma un `.or()` de PostgREST con el término del usuario sin neutralizar

Hallazgo colateral del buscador, **no** de esta lista original y no introducido
por él. `src/features/vehiculos/queries/vehicles-list.ts:97-100`:

```ts
const nq = normalizeSearch(q)
query = query.or(`name.ilike.%${nq}%,lot.ilike.%${nq}%`)
```

`normalizeSearch` (`src/lib/utils.ts:22-27`) sólo quita diacríticos y baja a
minúsculas: **no toca `,` `(` `)` `*` `%` `_`**. Una coma en el término cierra
una condición y abre otra, así que el usuario puede alterar el predicado. Los
tres sitios equivalentes de catálogo sí lo hacen (`sanitizeTerm` en
`catalogo/queries/office-vehicles.ts:70`, en
`cotizaciones/china/queries/catalog-vehicles.client.ts:19` y en
`catalogo/queries/office-vehicles.client.ts:46`) — aunque los tres omiten `_`.

**No filtra datos**: `vehicles` es `USING (true)` y el listado ya muestra todo el
inventario no borrado, así que lo peor que se consigue es un filtro distinto del
que se pidió. Por eso queda anotado y no se toca acá: es la lista de vehículos,
no el buscador, y el buscador precisamente **no construye ningún `.or()` con el
término** (`docs/buscador-global.md` §8.5). Hay tres formas conviviendo para el
mismo problema —escapar (1 sitio), neutralizar (3 sitios), nada (1 sitio)— y
unificarlas es una tarea propia.

## Fuera de esta lista

Se buscó `TODO`/`FIXME`/`XXX`/`HACK` como comentario real en todo
`src/features` (`grep -rnE "//\s*(TODO|FIXME|XXX|HACK)"`) y no hay ninguno.
Las apariciones de "pendiente"/"falta" fuera de las citadas arriba son en su
mayoría valores de dominio (estado `'pendiente'` de un enum) o comentarios
explicativos sin relación con trabajo inconcluso — se descartaron por
lectura directa, no se listan acá para no inflar este documento con ruido.
