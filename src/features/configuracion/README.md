# Configuración

Ajustes del sistema: hub `/configuracion`, flujos de estado, roles, equipo, fórmulas y cotizador de repuestos, puertos y sitio web.

## Rutas y gates

Todas las páginas están en `src/app/(dashboard)/configuracion/`, salvo los editores a pantalla completa, que van en
`src/app/(editor)/` (el route group no cambia la URL).

- `/configuracion` (hub), `equipo`, `puertos`, `cola-web`, `contactos`, `sitio-web/**` y `cotizacion/plantillas`:
  `requireRole('admin', 'owner')`.
- `cotizacion`: admin y dueño (vehículos) **o** quien tiene `parts.quote_config.write` (sólo la sección Repuestos).
- `flujos`: por clave, pestaña por pestaña ([`docs/flujos.md`](docs/flujos.md)).
- `roles`: `rbac.role.read`; escribir, `rbac.role.write`.

Cada sección con estado propio tiene URL y gate propios. El hub sólo enlaza, con conteos de `queries/config-hub-metadata.ts`
(la tarjeta «Flujos de estado» sólo se le pinta al dueño). `/usuarios` redirige a `equipo` (`next.config.ts`). Dos páginas
componen otra feature: `contactos` (pantalla, queries y actions de `contactos`) y `cotizacion/plantillas` (editor de
`cotizaciones`).

Capas: `lib/` (puro, con tests; los `*.sql-parity.test.ts` fijan los espejos TS ↔ SQL), `queries/`, `actions/` (sin barrel),
`components/<pantalla>/` y `types.ts` (payloads de las ayudas del cotizador: un `'use server'` sólo exporta funciones async).

Las actions que llama un Client Component devuelven `{ error }` (`checkAdminOrOwner`, `denyUnless…`) en vez de `requireRole`,
que redirige y deja sin mensaje (`port-actions.ts` sí usa `requireRole`). Los candados de verdad son las RPC y la RLS.

## Cotización: defaults, fórmulas y plantillas

El consumidor es `cotizaciones`; acá viven las **actions** de escritura y el modelo de las claves. Las constantes, las tablas de
ayuda (impuestos, ICE, transporte, depreciación, comisión China) se editan desde los modales del propio cotizador.

**Dos destinos.** `updateQuoteSetting(key, value, source)` valida contra `QUOTE_SETTING_TYPES` (`lib/quote-settings.ts`) y
enruta con `isVersionedQuoteSetting` (`lib/quote-formula.ts`):

- **Versionada** (constante de cálculo): publica la versión siguiente de **ese origen** en `quote_formula_versions` (draft +
  publish). Muchas claves son compartidas entre orígenes: sin `source` no se sabe cuál publicar. Las columnas homónimas de
  `app_settings` quedaron inertes.
- **No versionada** (tipos de cambio, presentación): RPC `update_quote_constants`.
- Publicar o mover un tipo de cambio recalcula el precio público (`cotizaciones/public-price-actions`).
- `updateQuoteSetting` y `updateQuotePresentationSettings` **no revalidan**: refresca quien llama.
- Modo por defecto y opciones visibles se guardan juntos (`updateQuotePresentationSettings`): clave por clave, un estado
  intermedio viola los CHECK de `app_settings`.
- **Trampa:** el ⚙ usa el mismo borrador único por origen que el editor, así que pisa y publica un borrador abierto.
  `saveFormulaDraft` sólo protege el sentido inverso (compara la publicada vigente).

Los porcentajes van en decimal (`0.12` = 12 %); la conversión ocurre en la UI.

`/configuracion/cotizacion` compone `FormulasAdmin` (de `cotizaciones`) con `formula-actions.ts` para `usa`, `china`, `office` y
`dealer`. La grilla y el historial sólo se cargan y pintan con `canSeeQuoteFormulas()` (dueño real y en perspectiva de dueño):
es presentación, no permiso. El modelo de filas (`lib/quote-formula-rows.ts`) vive acá para que las libs no formen ciclo.

Las plantillas de la tarjeta se escriben con `actions/card-template-actions.ts`; la huella `ExpectedDraft` evita que una pestaña
pise en silencio el borrador de otra.

`transport_rates` sirve a `usa_chile`, `usa_bolivia` y `china` (`office_price`/`client_price` por categoría) y a `dealer`
(destino con `price_20`/`price_40` por contenedor; `NULL` = sin precio). Un CHECK impide mezclar los dos tipos de fila y las
actions escriben `price_*` sólo si vienen. Depreciación: el alta es un upsert que reactiva y la baja es lógica.

**Constante nueva:** la clave va en `QUOTE_SETTING_TYPES`, clasificada en un conjunto de `lib/quote-formula.ts` (si no, no
compila), en `validate_quote_formula_params` (SQL, el candado real), con fila en `lib/quote-formula-rows.ts` si entra a la
fórmula y `defaultSetting` en su `XCell`. Columna en `app_settings` sólo si no se versiona.

## Cotizador de repuestos (sección «Repuestos» de `/configuracion/cotizacion`)

Lo que lee el cotizador de repuestos; **ninguna migración lo siembra**. Sin ninguna fila en `part_quote_settings` el cotizador
muestra «Falta configurar»; tramos y cajas pueden faltar (la línea pide el monto a mano).

- `part_quote_settings`: factor de importados, recargo de locales y su redondeo. **Sólo se agregan filas**; vale la de id más
  alto. Por eso esos tres se editan en borrador y se guardan juntos.
- `part_logistics_brackets` (tramos), `part_type_box_rates` (caja por tipo de pieza) y `part_box_sizes` (tamaños estándar): cada
  celda es una escritura directa por RLS, sin RPC. No se versionan (los congela el `config_snapshot` de la cotización).
- Cada fila lleva **su moneda**; nunca se convierte entre USD y BOB.
- El tramo es `(min, max]`: el «Más de» nuevo es el «Hasta» anterior. El más bajo incluye además su mínimo (lo aplica el motor,
  no la tabla), para que un costo 0 pague el primer tramo.
- El solape lo rechaza la base nombrando el tramo (`HINT tramo_solapado`) y la pantalla muestra ese texto.
- Escribir: `parts.quote_config.write`; leer: esa o `parts.quote.write` (el factor es el margen del negocio). Un admin sin la
  clave no ve la sección: le llegarían tablas vacías que dirían «falta configurar» sin ser verdad.

## Flujos de estado (`/configuracion/flujos`)

Tres flujos (USA, China, Repuestos) sobre un motor, con tablas separadas; son datos editables. Contrato, invariantes y puntos de
extensión en [`docs/flujos.md`](docs/flujos.md). Otras features leen de acá `lib/flow-fields`, `lib/flow-model`,
`lib/flow-transport`, `lib/stale-policy`, `lib/document-mime-groups`, `lib/catalog-purpose` y
`queries/{flow-transport,stale-policy,flow-offer-impact}`.

## Roles y permisos (`/configuracion/roles`)

Las tablas del RBAC no tienen política de escritura: las RPC `rbac_*` son la única puerta. `lib/role-guards.ts` no decide:
**anticipa** cada rechazo con el control deshabilitado y el motivo (dominancia, roles de sistema, claves del dueño
`OWNER_LOCKED_KEYS`, claves que no pueden quedar sin ningún rol `PROTECTED_PERMISSION_KEYS`, fijadas por sql-parity). Las reglas
están en [`DECISIONES.md`](../../../docs/DECISIONES.md) › «Base, RLS y permisos».

- El guardado de la matriz es explícito: acumula cambios y sólo «Guardar» escribe.
- Crear «basado en X» **copia** permisos; el rol no queda vinculado.
- Bloque «Flujos» de cada rol (`lib/role-flows.ts`, puro): Ver · Configurar · Mover por flujo y de dónde sale, más la tabla
  «Logística» (claves de `LOGISTICS_KEYS`). Describe lo guardado. Un gate nuevo de cualquier flujo se refleja acá;
  `role-flows.baseline.test.ts` lo contrasta con `docs/rbac/baseline.csv`.

## Equipo (`/configuracion/equipo`)

- Asignar o quitar roles: clave `rbac.user_role.write`. Bloquear y reasignar asesores: todavía por rol (dueño, admin).
- **Rol base** (los de sistema): uno solo, asignar otro **reemplaza** (si se acumulara, un admin degradado a asesor
  conservaría sus permisos). **Roles aditivos**: se suman y se quitan uno a uno; ninguno puede ser el base.
- Los roles no dominados se muestran deshabilitados con el motivo. Si queda una sola persona capaz de administrar permisos, se
  avisa.
- La columna «Puede» (`lib/equipo-can-copy.ts`) es un texto fijo por `profiles.role`, no el catálogo de permisos: si cambia un
  `requireRole()`, se actualiza a mano.
- «Cartera» cuenta `lead_advisors` sin `revoked_at`, un conteo exacto por persona; incluye dueño y admin.
- Si `set_user_blocked` bloquea pero no puede cerrar sesiones, la action devuelve un `warning`.

**Invitaciones** (el alta pública no existe; ver [`auth`](../auth/README.md)):

- Orden fijo en `invitation-actions.ts`: `checkAdminOrOwner` → RPC `team_invitation_*` con la sesión del usuario (el gate real)
  → sólo entonces el cliente de servicio, que no sale de ese archivo. Revalidan en toda rama de éxito, también la de aviso.
- Se invita con un rol base; los aditivos se suman cuando la persona aceptó.
- Reenviar manda el correo y **después** lo registra. Revocar borra el usuario de Auth; si eso falla se avisa, pero el enlace ya
  no sirve. La lista se pagina (`?invitaciones=N`).

**Perfil público** (`setPublicProfile`, `updatePublicProfile`, reglas en `lib/public-profile.ts`): prender el de un asesor exige
usuario y WhatsApp (lo decide el servidor leyendo la fila); apagar nunca se bloquea. No revalidan el sitio: lo hace
`trg_profiles_revalidate`.

## Puertos (`/configuracion/puertos`)

- El país inicial se resuelve en el servidor, para que no salte al hidratar: `?pais=` → cookie personal → global
  (`app_settings.ports_default_country`, sólo el dueño) → primero alfabético; cada candidato debe tener puertos hoy.
- La pantalla se monta siempre por `PuertosLoader` (`ssr: false`): MapLibre toca `window` al importarse.
- `political-map.tsx` es el mapa de consulta (sin terra-draw); `area-editor.tsx`, el único que dibuja áreas, vive en la modal
  «Ampliar mapa». Comparten `use-political-map-dressing.ts`.
- El país sale del punto clicado (`resolveCountryFromPoint` sobre `world.topo.json`) y queda editable; la resolución es
  asíncrona y no pisa lo ya escrito. Un país sin puertos obtiene su pestaña vacía (`ensureActiveGroup`).
- `world-country-codes.generated.json` sale de `pnpm gen:map-geometry`.
- `deletePort` sin `force` cuenta referencias (las FK son `SET NULL`) y devuelve `needsConfirmation`; borrar un puerto en uso
  nunca es un clic. `operations` cuenta `shipments` (nombre heredado, es contrato de la action). `partItems` pasa por la RLS:
  sin `parts.project.read` da 0.

## Sitio web y cola web

Decisiones en [`DECISIONES.md`](../../../docs/DECISIONES.md) › «Sitio público y portal».

- `sitio-web`: `updateWebSettings` edita `web_settings` (admin y dueño) y recalcula el precio público si cambia una holgura o se
  prende `show_price_ranges`. Los interruptores `show_*` los lee también `/vehiculos` y sus fichas
  (`queries/web-showcase.ts`; sin fila, todo apagado, igual que las vistas `web`).
- `sitio-web/preguntas` y `testimonios`: CRUD propio. El testimonio guarda el consentimiento y su retiro, y puede enlazar un
  lead (`searchLeads` de `leads`).
- `sitio-web/guias`: el editor (`/nueva`, `/[id]/editar`) está en `(editor)`. `ArticleForm` es el único dueño del estado, con
  `key` por guía; lo de `article-editor/` es presentación. «Escribir» y «Sitio» son el mismo árbol: cambiar de pestaña no
  remonta el editor Tiptap (conserva el deshacer). Las categorías no se borran, se jubilan.
- Imágenes: buckets `web-articles` y `web-testimonials`, siempre comprimidas; antes de borrar un objeto, la action cuenta las
  filas que lo referencian (el nombre es por hash y puede compartirse). Ver
  [`imagenes.md`](../../../.claude/rules/imagenes.md).
- `cola-web`: tablero de sólo lectura; la tasa de contacto se cuenta desde `CONTACT_RATE_MEASURABLE_SINCE`, no con los
  contadores de por vida.

## Tipo de cambio

`queries/exchange-rates.ts` (`getExchangeRates`, con `cache()`) es la lectura que usan el topbar y otras features.
`subs/dollar-inputs.tsx` lo edita desde el modal del topbar (`updateDollarRates`, revalida el layout) y
`subs/rate-card-share-view.tsx` genera la imagen para clientes, siempre con oficial y paralelo.

## Dependencias

Hay imports en los dos sentidos con `cotizaciones` y `logistica`: se importa sólo `lib/`, `queries/`, componentes concretos y
actions, nunca un barrel raíz.

- **De `cotizaciones`**: `FormulasAdmin` y las tarjetas de presentación, el editor de plantillas, historiales, validación de
  plantillas y `public-price-actions`. **`cotizaciones` usa** las actions de ajustes, tablas de ayuda y plantillas,
  `lib/quote-settings`, `quote-formula*`, `tax-transport-resolver`, `catalog-coverage` y `types.ts`.
- **De `logistica`**: `lib/document-expiry` y `lib/vehicle-scope`.
- **De `vehiculos`**: `lib/state-targets#passesRoleGate` (el bloque «Flujos» usa la misma regla, no la copia).
- **De `repuestos`**: `lib/money` y `quote/lib/quote-snapshot`. Los catálogos de repuestos se enlazan por URL.
- **De `share`**: tipos de `quote-card-definition`. **De `actividad`**: `lib/*` en el historial de flujos (actividad no sabe de
  esta feature). **De `perfil`**: `lib/handle` y la tarjeta que limpia «vistos». **De `leads`**: `searchLeads`.
- **De `contactos`**: la pantalla, queries y actions de `/configuracion/contactos`.
- **De `auth`**: `requireRole`, `checkAdminOrOwner`, `getEffectivePermissions`, `getRoleContext` (dominancia).
- **La usan además**: `china`, `logistica`, `repuestos`, `vehiculos`, `dashboard` y `contactos` (flujos, transporte, demora,
  formatos), `perfil` (`lib/public-profile`) y quien muestra cotizaciones (`lib/quote-settings`).
- **Chrome** (`components/layout/`): `getExchangeRates`, `DollarInputs`.
