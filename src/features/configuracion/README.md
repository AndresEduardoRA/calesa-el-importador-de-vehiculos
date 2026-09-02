# Configuración

## Propósito

Ajustes globales del sistema. Ya no es un panel único apilado: `/configuracion`
es un **hub** (`ConfigHub`) con datos del negocio, controles rápidos y una
grilla de tarjetas — cada sección grande vive en su propia ruta:

| Ruta                        | Qué                                                                                                     | Gate                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `/configuracion`            | Hub: datos del negocio, acceso, caducidad del "visto", links de ayuda, y la grilla de tarjetas de abajo | `requireRole('admin', 'owner')`                |
| `/configuracion/cotizacion` | Fórmulas de cotización versionadas por origen (USA/China/Oficina)                                       | `requireRole('admin', 'owner')`                |
| `/configuracion/flujos`     | Estados de vehículo + transiciones, grafo/lista                                                         | `requireRole('owner')`                         |
| `/configuracion/roles`      | CRUD de roles + matriz rol × permiso del RBAC                                                           | `getEffectivePermissions()` → `rbac.role.read` |

Las tres últimas necesitan URL y gate propios por el mismo motivo que roles
siempre lo tuvo: son editores con estado propio (grafo interactivo, matriz
con cambios pendientes, historial versionado), no entran cómodos en una
sección apilada. El hub sólo las enlaza — con metadatos reales (conteos,
versión publicada) sacados de `queries/config-hub-metadata.ts` — y muestra
cada tarjeta sólo a quien tiene el permiso correspondiente.

**La configuración del cotizador (valores por defecto) no vive aquí.** Las
constantes de `app_settings` (impuestos, costos, tipo de cambio), las tablas
de ayuda (`tax_vehicle_types`, `tax_ice_brackets`,
`transport_routes`/`transport_rates`) y los factores de depreciación
(`quote_depreciation_factors`) se editan desde el propio cotizador — todas en
la celda o el modal de ayuda de cada valor, incluida la depreciación
(`DepreciationModal`, ruta propia hasta el 2026-09-01: a diferencia de roles
no necesitaba un gate server-side antes del render, alcanza con esconder el
disparador tras `canEdit`). Esta feature sigue siendo dueña de las
**actions** que las escriben; el consumidor es `cotizaciones`.

**Fórmulas de cotización sí vive acá, aunque su dueña es `cotizaciones`.**
`/configuracion/cotizacion` es la UI completa de historial/borrador/
publicación de `quote_formula_versions` por origen — vivió en
`/cotizaciones/formulas` hasta el 2026-09-01, después apilada en el panel de
`/configuracion` hasta este rediseño, ahora con ruta propia otra vez. Los
datos (`getFormulaVersionHistory`) y el componente (`FormulasAdmin`) siguen
viviendo en `cotizaciones` —esta feature solo los importa y compone—; las
**actions** de escritura sí son de acá (`actions/formula-actions.ts`).

## Estructura de carpetas

```
configuracion/
├── types.ts                        # payloads de las ayudas (Tax*/Transport*/QuoteDepreciationFactorInput) — consumidos por cotizaciones
├── lib/
│   ├── quote-settings.ts           # allowlist QUOTE_SETTING_TYPES + validateQuoteSetting
│   ├── quote-formula.ts            # qué clave va a la versión de qué origen (5 conjuntos + guarda de exhaustividad), tipos de params, QuoteRates
│   ├── flow-layout.ts              # capas (camino más largo desde is_initial) + posiciones + paths de arista del grafo de flujos — puro, con tests
│   ├── role-guards.ts              # las reglas del RBAC que la UI anticipa (puras, sin I/O)
│   └── roles-ui.ts                 # moduleLabel + roleKeyFromName
├── queries/
│   ├── config-hub.ts               # getConfigHubData: settings + helpLinks para el hub (1 Promise.all)
│   ├── config-hub-metadata.ts      # getConfigHubMetadata: conteos reales de las tarjetas, sólo los que hacen falta según isOwner/canReadRoles
│   ├── cotizacion-config.ts        # getCotizacionConfigData: settings + historial de fórmula de los 3 orígenes
│   ├── flujos.ts                   # getFlujosData: vehicle_states + vehicle_state_transitions
│   ├── exchange-rates.ts           # getExchangeRates (cache): el tipo de cambio para el topbar
│   └── roles.ts                    # getRolesAdminData: roles + catálogo de permisos + dominancia
├── actions/
│   ├── form-helpers.ts             # num()/s(): parseo de FormData compartido por las actions
│   ├── role-actions.ts             # createRole/updateRole/deleteRole/setRolePermissions (4 de las 6 RPC del RBAC)
│   ├── settings-actions.ts         # updateQuoteSetting (enruta: versión o app_settings), updateDollarRates, updateRegistrationOpen, updateVisitedTtl, updateCompanyInfo
│   ├── vehicle-state-actions.ts    # CRUD de vehicle_states/vehicle_state_transitions
│   ├── formula-actions.ts          # saveFormulaDraft/publishFormulaDraft/revertFormulaVersion — escriben quote_formula_versions
│   ├── tax-actions.ts              # CRUD de tax_vehicle_types y tax_ice_brackets (payloads tipados)
│   ├── transport-actions.ts        # CRUD de transport_routes/transport_rates (payloads tipados)
│   ├── depreciation-actions.ts     # CRUD de quote_depreciation_factors; alta = upsert que reactiva, baja = lógica (is_active)
│   ├── help-links-actions.ts       # CRUD de help_links (globales, owner_id NULL)
│   └── port-actions.ts             # CRUD de ports (createPort/updatePort/deletePort/togglePortAvailability)
└── components/
    ├── ports-map.tsx                # PortsMap: mapa interactivo + CRUD de puertos (un solo widget cohesivo)
    ├── hub/                         # el hub de /configuracion
    │   ├── index.ts                 #   barrel
    │   ├── config-hub.tsx           #   ConfigHub: arma la data, decide qué se ve por rol/permiso
    │   ├── section-card.tsx         #   SectionCard: una tarjeta de la grilla "Secciones"
    │   ├── company-info-card.tsx    #   CompanyInfoCard: lectura + botón Editar que revela CompanyInfoForm
    │   └── clear-visited-card.tsx   #   ClearVisitedCard: fila compacta que llama a la action de perfil (ver Dependencias)
    ├── flujos/                      # pantalla de flujos de estado (ruta propia /configuracion/flujos)
    │   ├── index.ts                 #   barrel
    │   ├── flujos-screen.tsx        #   FlujosScreen: dueño del estado (modo, orientación, zoom, selección)
    │   ├── flujos-toolbar.tsx       #   toggles Grafo/Lista, Horizontal/Vertical, zoom, leyenda
    │   ├── flow-canvas.tsx          #   grafo SVG: bandas + aristas + nodos
    │   ├── flow-list.tsx            #   modo lista: una fila por estado con sus salidas
    │   ├── flow-inspector.tsx       #   panel lateral: editar el estado seleccionado
    │   └── new-state-form.tsx       #   alta de estado, en Modal
    ├── roles/                       # pantalla de roles y permisos (ruta propia /configuracion/roles)
    │   ├── index.ts                 #   barrel
    │   ├── roles-admin.tsx          #   RolesAdmin: dueño del estado (selección + cambios pendientes)
    │   ├── role-list.tsx            #   RoleList: filas con RoleBadge, contadores y acciones
    │   ├── role-form-modal.tsx      #   RoleFormModal: alta (plantilla + matriz) y edición de metadatos
    │   └── permission-matrix.tsx    #   PermissionMatrix: catálogo por módulo, un Switch por clave
    └── subs/                        # managers reutilizados por el hub + un atajo consumido por el topbar
        ├── dollar-inputs.tsx        # DollarInputs: edición rápida de tipo de cambio (oficial/paralelo)
        └── settings/
            ├── registration-toggle.tsx     # RegistrationToggle: abre/cierra el registro de usuarios (fila compacta del hub)
            ├── visited-ttl-form.tsx        # VisitedTtlForm: caducidad del "visto" (fila compacta del hub)
            ├── company-info-form.tsx       # CompanyInfoForm: el formulario real que CompanyInfoCard revela al editar
            ├── states-manager.tsx          # StatesManager: sin caller hoy — /configuracion/flujos la reemplazó; no se borró, ver README de flujos en el historial de PRs
            └── help-links-manager.tsx      # HelpLinksManager
```

## Flujo de datos

**El hub** (`src/app/(dashboard)/configuracion/page.tsx`) hace
`requireRole('admin', 'owner')` y monta `ConfigHub` (Server Component), que
llama `getConfigHubData()` + `getEffectivePermissions()` +
`getConfigHubMetadata({isOwner, canReadRoles})` en paralelo. Arma tres
bloques: la fila de datos del negocio + controles rápidos (gateada por rol,
ver `ConfigHub` para el detalle exacto de qué ve un admin vs. un owner), la
grilla "Secciones" (una tarjeta por ruta a la que el usuario tiene acceso),
y "Links de ayuda" (sin cambios respecto al panel anterior). Cada control
rápido llama su action, si hay error lo muestra inline, si no
`router.refresh()` — mismo patrón en las tres, sin optimismo.

**`/configuracion/cotizacion`** hace su propio `requireRole('admin',
'owner')`, llama `getCotizacionConfigData()` (settings + historial de los 3
orígenes) y monta `FormulasAdmin` (de `cotizaciones`) con las tres actions de
`formula-actions.ts`. Éstas revalidan `/configuracion/cotizacion` +
`/configuracion` (el hub muestra la versión publicada como metadato) +
`/cotizaciones/nuevo`.

**`/configuracion/flujos`** hace `requireRole('owner')`, llama
`getFlujosData()` y monta `FlujosScreen`, que calcula el layout del grafo con
`lib/flow-layout.ts` (puro, testeado) y llama a las cuatro actions de
`vehicle-state-actions.ts`, cada una con `revalidatePath('/configuracion/flujos')`
además del `router.refresh()` del cliente.

**`/configuracion/roles`** hace lo suyo con `getEffectivePermissions()`
(`rbac.role.read`), llama `getRolesAdminData()` y baja las cuatro actions de
`actions/role-actions.ts` por props a `RolesAdmin`. Cada action llama a su
RPC `rbac_*`, hace `revalidatePath('/configuracion/roles')` y el cliente
cierra con `router.refresh()`.

`port-actions.ts` sigue con `revalidatePath('/configuracion')` y
`revalidatePath('/dashboard')`, heredado de cuando el mapa de puertos vivía
en el panel — ver "Puntos de extensión".

## Componentes/hooks principales

- **`hub/config-hub.tsx` (`ConfigHub`)** — punto de entrada del hub: trae la
  data y decide, por rol y por permiso, qué fila de controles y qué
  tarjetas se pintan. Si `!isOwner` no hay "Datos del negocio" ni el toggle
  de acceso; si nadie tiene `rbac.role.read` no hay tarjeta de roles — la
  columna de controles rápidos siempre tiene al menos "Mi historial de
  vistos" (visible para cualquiera que llegue al hub), así nunca queda un
  hueco visualmente roto.
- **`hub/company-info-card.tsx` (`CompanyInfoCard`)** — lectura de los 4
  campos de `app_settings` + botón "Editar" que revela
  `subs/settings/company-info-form.tsx` sin duplicar su lógica de guardado
  (`onSaved` cierra la edición al terminar).
- **`hub/clear-visited-card.tsx` (`ClearVisitedCard`)** — fila compacta que
  llama directo a `clearMyVisited` de `perfil` (ver Dependencias); no hay
  una versión "para admin" de otro lado, es ayuda de interfaz personal.
- **`flujos/flujos-screen.tsx` (`FlujosScreen`)** — dueño del estado de la
  pantalla de flujos (modo grafo/lista, orientación, zoom, selección).
  Mismo reparto que `share/ShareModal`/`oportunidades/pipeline-config`:
  un padre con estado, hijos de presentación (`flow-canvas`, `flow-list`,
  `flow-inspector`, `flujos-toolbar`).
- **`ports-map.tsx` (`PortsMap`)** — mapa interactivo (dibujar zonas, pines) +
  CRUD de puertos. Widget grande pero de una sola responsabilidad, no se
  dividió.
- **`components/roles/` (`RolesAdmin` + 3 hijos)** — CRUD de roles y matriz
  rol × permiso. `RolesAdmin` es el único con estado (rol seleccionado,
  permisos marcados sin guardar, modal abierto); los otros tres son de
  presentación. El guardado es **explícito**: la matriz acumula, el
  contador dice cuántos cambios hay y "Guardar" es lo único que escribe.
- **`subs/dollar-inputs.tsx` (`DollarInputs`)** — atajo fuera del hub para
  editar rápido el tipo de cambio; llama a `updateDollarRates`
  (`actions/settings-actions.ts`), que escribe vía el mismo RPC
  `update_quote_constants` que `updateQuoteSetting`. Su otro consumidor es el
  **topbar** (`components/layout/exchange-rate-widget.tsx`), que lo monta dentro
  de un `Modal`: de ahí las props opcionales `hideHeading` (el modal ya pone el
  título) y `onSaved` (cerrar el modal y `router.refresh()`) — mismo patrón que
  el `onSaved` de `CompanyInfoForm`.

- **`queries/exchange-rates.ts` (`getExchangeRates`)** — el tipo de cambio para
  el topbar de `(dashboard)`, que lo muestra en todas las rutas del grupo. Vive
  acá porque esta feature es la dueña del dato (acá está la única escritura), y
  está envuelta en `cache()` porque la llama el layout en cada request.

## Roles y permisos: qué enforza la base y qué anticipa la UI

Las cuatro tablas del RBAC **no tienen política ni `GRANT` de escritura para
nadie**: las seis RPC `rbac_*` son la única puerta, y vuelven a evaluar todo
en la base. `lib/role-guards.ts` no repite esas reglas para decidir: las
repite para **explicarlas antes**, con el control deshabilitado y el motivo
visible (patrón `disabledReason` de `XCell`).

| Regla                                                                    | Dónde decide                         | Cómo se anticipa                                       |
| ------------------------------------------------------------------------ | ------------------------------------ | ------------------------------------------------------ |
| Dominancia: no se administra un rol con permisos que no se tienen (§4.5) | las 6 RPC, contra `my_permissions()` | fila "Solo lectura" + toggles y botones deshabilitados |
| No se otorga un permiso que no se tiene                                  | ídem, antes **y** después del cambio | toggle deshabilitado con el motivo                     |
| Los roles de sistema no se borran ni cambian su `key` (§4.3)             | `rbac_roles_guard()` + las RPC       | botón deshabilitado + `key` de solo lectura            |
| El rol `owner` no pierde las 3 claves `rbac.*` (§9.1)                    | CONSTRAINT TRIGGER diferido          | esos 3 toggles quedan fijos con el motivo              |
| Nadie puede dejar al sistema sin administrador de permisos (§9.1)        | ídem, al COMMIT                      | aviso permanente si solo queda 1, y aviso al guardar   |
| El catálogo de permisos es fijo por código (§4.6)                        | no hay RPC de alta                   | nota en la matriz explicando por qué no hay botón      |

**Crear a partir de una plantilla copia, no hereda.** Elegir "basado en X"
precarga la matriz con los permisos de X en ese momento; el rol resultante es
plano y no queda vinculado. El modal lo dice con todas las letras, porque es
la clase de suposición que se descubre tarde.

## Escritura de un valor por defecto (una clave a la vez, dos destinos)

`updateQuoteSetting(key, value, source)` es el único camino para cambiar un
valor por defecto del cotizador. Valida la clave contra `QUOTE_SETTING_TYPES`
(`lib/quote-settings.ts`) y después **enruta según si la clave se versiona**
(`lib/quote-formula.ts` → `isVersionedQuoteSetting`):

| Claves                                                   | Cuántas | Destino                                                                                       |
| -------------------------------------------------------- | ------: | --------------------------------------------------------------------------------------------- |
| Constantes de cálculo (9 USA + 7 China + 12 compartidas) |  **28** | Publica la versión **N+1 de ese origen** en `quote_formula_versions` (2 RPC: draft + publish) |
| Tipo de cambio (3) + presentación (2)                    |   **5** | `update_quote_constants`, igual que siempre                                                   |

El RPC `update_quote_constants` **no se tocó** y sigue haciendo `coalesce`
columna a columna: mandar una sola clave deja el resto intacto (el formulario
anterior mandaba las 33 de golpe, lo que ponía `quote_unified_dollar` en 0 en
cada guardado). Lo que cambió es que ahora gobierna sólo esas 5 claves;
`updateDollarRates` —el llamador de más frecuencia— quedó intacto.

**Por qué la action necesita `source`.** 12 de las 28 versionadas pertenecen a
USA y a China a la vez (`quote_flete`, `quote_sure_percent`, los cinco
`quote_policy_*`, `quote_gto_*`, `quote_utility`, `quote_gasoline_dp_factor`,
`quote_transfer_percent`): hasta 20260827000000 las dos leían la MISMA columna,
así que mover el flete de USA movía el de China. Con una versión por origen ya
no, y `(key, value)` sola no alcanza para saber cuál publicar. El origen llega
del wizard por contexto (`QuoteDefaultsProvider`), no de las ~40 props
`defaultSetting` del `XCell`.

Las 28 columnas homónimas de `app_settings` quedaron **inertes**: conservan su
último valor, nadie las lee y llevan un `COMMENT ON COLUMN` que lo dice.
Borrarlas es un trabajo aparte (`docs/formulas-versionadas.md` §5.5).

El gate sigue siendo `checkAdminOrOwner()` y **no** `requireRole`: la llama un
Client Component, y el `redirect` de `requireRole` deja al llamador sin el
`{ error }` que espera para el toast. El candado real es doble — acá y en las
RPC, que son `SECURITY DEFINER`, revalidan el rol y validan `params` contra su
propio allowlist (`validate_quote_formula_params`), porque PostgREST las expone
al navegador.

Los porcentajes se guardan en decimal (`0.12` = 12%). La conversión desde el
entero que escribe el usuario ocurre siempre en la UI del cotizador.

## Dependencias

- Consumida por el **chrome** (`app/(dashboard)/layout.tsx` +
  `components/layout/exchange-rate-widget.tsx`): `getExchangeRates` y
  `DollarInputs`. Es el único consumidor de esta feature que no es una página.
- Consumida por **`cotizaciones`**, que importa `updateQuoteSetting`,
  `tax-actions`, `transport-actions`, `depreciation-actions`,
  `lib/quote-settings` y `types.ts` (incluido `isDepreciationScope`/
  `DEPRECIATION_SCOPES`) para editar los defaults, las tablas de ayuda y los
  factores de depreciación, todo desde modales del propio wizard.
- Importa de **`cotizaciones`** (dirección `configuracion → cotizaciones`):
  `components/formulas` (`FormulasAdmin`, composición de UI para
  `/configuracion/cotizacion`) y `queries/formula-versions#getFormulaVersionHistory`
  (query puntual que `cotizaciones` expone a propósito). La dirección de
  escritura sigue siendo la documentada arriba (`cotizaciones → configuracion`,
  `updateQuoteSetting` y el resto); ésta es la dirección de
  lectura/composición para una sola pantalla.
- **Importa de `perfil`** (dirección nueva, `configuracion → perfil`, sólo
  para `hub/clear-visited-card.tsx`): `actions/visited-actions#clearMyVisited`
  y `@/lib/visited-store#clearVisited`. Es composición de una acción
  personal, no un dato de negocio — `/perfil` y su propio
  `ClearVisitedSection` no se tocan; esta tarjeta es una presentación nueva
  y compacta de la misma action, porque su pantalla de origen estaba fuera
  de alcance para restilizar in-place.
- **`@/components/ui`** — `Field`, `Card`, `Modal`, `EmptyState`, `RoleBadge`,
  `ColorPicker`, `Switch`, `use-confirm`.
- **`@/features/auth/lib/permissions`** — `getEffectivePermissions()` en
  `/configuracion/roles` y en `ConfigHub` (para decidir la tarjeta de roles).
- **`@/features/auth/lib/roles`** — `getRoleContext()` en `queries/roles.ts`,
  de donde sale la dominancia.
- **`@/features/auth/lib/auth`** — `requireRole` en cada `page.tsx` de esta
  feature y en `port-actions.ts`; `checkAdminOrOwner` (variante que devuelve
  `{error}` en vez de redirigir) en las actions llamadas desde el cliente,
  `updateDollarRates` incluida.
- **`@/hooks/use-media-query`** — usado por `flujos/flujos-screen.tsx` para
  saber si está en mobile (sin toggle de orientación ni zoom ahí). Vive en
  `src/hooks/` porque es genérico — se promovió desde `share/editor/hooks/`
  cuando `/configuracion/flujos` lo necesitó.

## Puntos de extensión

- **Nueva constante del cotizador**: la clave a `QUOTE_SETTING_TYPES`
  (`lib/quote-settings.ts`), **clasificarla** en uno de los cinco conjuntos de
  `lib/quote-formula.ts` —si no, la guarda de exhaustividad deja de compilar a
  propósito, para que nadie agregue una clave sin decidir si se versiona—, la
  misma clave en el allowlist de `validate_quote_formula_params` (SQL, que es
  el candado real), y la prop `defaultSetting` al `XCell` que la consume (ver
  `cotizaciones/README.md`). Sólo hace falta columna nueva en `app_settings`
  —y `pnpm gen:types`— si la constante **no** se versiona (tipo de cambio o
  presentación); las versionadas viven en `quote_formula_versions.params`.
- **Nueva tabla de referencia con CRUD simple**: nuevo archivo en `actions/` +
  su payload en `types.ts`; la UI va donde se consulta el dato — inline en el
  wizard si es una ayuda puntual (`tax-actions`, `transport-actions`), o con
  ruta propia si necesita un gate server-side antes del render
  (`depreciation-actions`, ver `cotizaciones/README.md`).
- **Cambiar el mapa de puertos**: todo vive en `components/ports-map.tsx`
  (un solo archivo, sin sub-componentes). **Sin ruta ni tarjeta propia
  todavía** — el hub del rediseño no lo incluyó (`Puertos y zonas` y
  `Etiquetas del equipo` quedaron fuera, sin implementación decidida).
- **Nueva clave de permiso**: se siembra por migración en `public.permissions`
  junto con la política que la consulta, y se agrega a `PermissionKey` en
  `src/types/database.ts`. La matriz la muestra sola, agrupada por su
  `module`; si el módulo es nuevo, sumar su etiqueta en `lib/roles-ui.ts`
  (tiene caída al valor crudo, así que no es obligatorio).
- Los `revalidatePath('/configuracion')`/`('/dashboard')` en `port-actions.ts`
  son heredados de cuando esta feature pudo haber tenido ruta propia para
  puertos; hoy `/dashboard` sigue siendo real y `/configuracion` ahora es el
  hub (no la tarjeta de puertos, que no existe). Si se toca esa action,
  revisar si sigue teniendo sentido.
- `subs/settings/states-manager.tsx` quedó sin caller cuando
  `/configuracion/flujos` lo reemplazó — no se borró porque no era parte de
  ese cambio. Si nadie lo va a usar, es candidato a borrar en un PR aparte.
