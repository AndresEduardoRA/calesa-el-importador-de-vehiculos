# Configuración

## Propósito

Panel de ajustes globales del sistema: flujo de estados de vehículo, apertura
de registros, links de ayuda globales, y un mapa de puertos de destino. Vive
en `app/(dashboard)/configuracion/page.tsx`, gateado con
`requireRole('admin', 'owner')` antes de renderizar — `ConfiguracionPanel` no
vive detrás de un modal ni se monta desde `dashboard`; eso describía un
diseño anterior que ya no está en el código (ni `ConfiguracionModal` ni
`dashboard/views/admin-view.tsx` la importan — grep confirma un único
caller, la página de arriba).

**Excepción: roles y permisos tiene ruta propia** (`/configuracion/roles`).
Es el CRUD de roles + la matriz rol × permiso del RBAC. Vive en esta feature
porque un rol es un objeto global del sistema —el mismo criterio que estados,
fiscal o puertos— pero **no** dentro del panel: la matriz es un editor con
cambios pendientes, modales propios (alta, edición, confirmaciones) y una
lista que se navega, y necesita su propia URL y su propio punto donde negar
el acceso antes de renderizar. `ConfiguracionPanel` enlaza a la ruta cuando
el usuario tiene `rbac.role.read`.

**Excepción inversa: fórmulas de cotización sí vive acá, aunque su dueña es
`cotizaciones`.** La sección "Fórmulas de cotización" del panel
(`configuracion-panel.tsx`) es la UI completa de historial/borrador/
publicación de `quote_formula_versions` por origen (USA/China/Oficina) —
antes vivía en su propia ruta, `/cotizaciones/formulas` (movida el
2026-09-01). Es la excepción opuesta a roles: roles **sale** de acá a su
propia ruta porque necesita URL y gate propios; fórmulas **entra** acá y
**no** consigue ruta propia, porque el gate que necesitaba ya lo tiene
gratis esta página (`requireRole('admin', 'owner')`, el mismo par de roles
que exigía su `requireRole` cuando era standalone). Los datos
(`getFormulaVersionHistory`) y el componente (`FormulasAdmin`) siguen
viviendo en `cotizaciones` —esta feature solo los importa y compone—; las
**actions** de escritura sí son de acá (`actions/formula-actions.ts`), sin
cambios.

**La configuración del cotizador no vive aquí** (con la excepción de arriba).
Las constantes de `app_settings` (impuestos, costos, tipo de cambio), las
tablas de ayuda (`tax_vehicle_types`, `tax_ice_brackets`,
`transport_routes`/`transport_rates`) y los factores de depreciación
(`quote_depreciation_factors`) se editan desde el propio cotizador — todas en
la celda o el modal de ayuda de cada valor, incluida la depreciación
(`DepreciationModal`, antes ruta propia en `/cotizaciones/depreciacion`,
movida el 2026-09-01: a diferencia de roles no necesitaba un gate
server-side antes del render, alcanza con esconder el disparador tras
`canEdit`). Esta feature sigue siendo dueña de las **actions** que las
escriben; el consumidor es `cotizaciones`.

## Estructura de carpetas

```
configuracion/
├── types.ts                        # payloads de las ayudas (Tax*/Transport*/QuoteDepreciationFactorInput) — consumidos por cotizaciones
├── lib/
│   ├── quote-settings.ts           # allowlist QUOTE_SETTING_TYPES + validateQuoteSetting
│   ├── quote-formula.ts            # qué clave va a la versión de qué origen (5 conjuntos + guarda de exhaustividad), tipos de params, QuoteRates
│   ├── role-guards.ts              # las reglas del RBAC que la UI anticipa (puras, sin I/O)
│   └── roles-ui.ts                 # moduleLabel + roleKeyFromName
├── queries/
│   ├── configuracion-panel.ts      # getConfiguracionPanelData (server-only, 4 queries en paralelo)
│   ├── exchange-rates.ts           # getExchangeRates (cache): el tipo de cambio para el topbar
│   └── roles.ts                    # getRolesAdminData: roles + catálogo de permisos + dominancia
├── actions/
│   ├── form-helpers.ts             # num()/s(): parseo de FormData compartido por las actions
│   ├── role-actions.ts             # createRole/updateRole/deleteRole/setRolePermissions (4 de las 6 RPC del RBAC)
│   ├── settings-actions.ts         # updateQuoteSetting (enruta: versión o app_settings), updateDollarRates, updateRegistrationOpen
│   ├── vehicle-state-actions.ts    # CRUD de vehicle_states/vehicle_state_transitions
│   ├── tax-actions.ts              # CRUD de tax_vehicle_types y tax_ice_brackets (payloads tipados)
│   ├── transport-actions.ts        # CRUD de transport_routes/transport_rates (payloads tipados)
│   ├── depreciation-actions.ts     # CRUD de quote_depreciation_factors; alta = upsert que reactiva, baja = lógica (is_active)
│   ├── help-links-actions.ts       # CRUD de help_links (globales, owner_id NULL)
│   └── port-actions.ts             # CRUD de ports (createPort/updatePort/deletePort/togglePortAvailability)
└── components/
    ├── ports-map.tsx                # PortsMap: mapa interactivo + CRUD de puertos (un solo widget cohesivo)
    ├── configuracion-panel.tsx      # ConfiguracionPanel: arma la data y compone los managers
    ├── roles/                       # pantalla de roles y permisos (ruta propia /configuracion/roles)
    │   ├── index.ts                 #   barrel
    │   ├── roles-admin.tsx          #   RolesAdmin: dueño del estado (selección + cambios pendientes)
    │   ├── role-list.tsx            #   RoleList: filas con RoleBadge, contadores y acciones
    │   ├── role-form-modal.tsx      #   RoleFormModal: alta (plantilla + matriz) y edición de metadatos
    │   └── permission-matrix.tsx    #   PermissionMatrix: catálogo por módulo, un Switch por clave
    └── subs/                        # managers internos + un atajo consumido por el topbar
        ├── dollar-inputs.tsx        # DollarInputs: edición rápida de tipo de cambio (oficial/paralelo)
        └── settings/                # managers internos de ConfiguracionPanel, uno por dominio
            ├── registration-toggle.tsx     # RegistrationToggle: abre/cierra el registro de usuarios
            ├── states-manager.tsx          # StatesManager: estados + transiciones de vehículo
            └── help-links-manager.tsx      # HelpLinksManager
```

## Flujo de datos

El panel de ajustes **sí tiene ruta propia**: `ConfiguracionPanel` se monta
desde `src/app/(dashboard)/configuracion/page.tsx`, un Server Component que
hace `requireRole('admin', 'owner')` antes de renderizarlo.
`ConfiguracionPanel` es un Server Component: llama a
`getConfiguracionPanelData()` (`queries/configuracion-panel.ts`, un solo
`Promise.all`) y pasa cada slice al manager correspondiente, junto con las
server actions ya importadas.

Cada manager llama a la action, si hay error lo muestra inline, si no
`router.refresh()` para releer `getConfiguracionPanelData()`. No usan
`revalidatePath` — todas las actions de este feature devuelven `{ok}`/`{error}`
y dejan el refresco al cliente, a diferencia de `oportunidades`/`leads` que sí
revalidan en el servidor. `port-actions.ts` es la excepción: sí hace
`revalidatePath('/configuracion')` y `revalidatePath('/dashboard')` (rutas que
en realidad no existen como tales — ambas viven embebidas en `/dashboard`, ver
"Puntos de extensión").

**Roles y permisos** sí tiene ruta:
`src/app/(dashboard)/configuracion/roles/page.tsx` es un Server Component que
niega el acceso con `getEffectivePermissions()` (`rbac.role.read`) antes de
renderizar, llama a `getRolesAdminData()` y baja las cuatro actions de
`actions/role-actions.ts` por props a `RolesAdmin`. Cada action llama a su RPC
`rbac_*`, hace `revalidatePath('/configuracion/roles')` y el cliente cierra
con `router.refresh()`.

## Componentes/hooks principales

- **`configuracion-panel.tsx` (`ConfiguracionPanel`)** — punto de entrada:
  Server Component que trae la data y compone las secciones (aviso de dónde
  está la config del cotizador / Fórmulas de cotización / Flujos de estado /
  Acceso / Links de ayuda).
- **`ports-map.tsx` (`PortsMap`)** — mapa interactivo (dibujar zonas, pines) +
  CRUD de puertos. Widget grande pero de una sola responsabilidad, no se
  dividió.
- **`components/roles/` (`RolesAdmin` + 3 hijos)** — CRUD de roles y matriz
  rol × permiso. `RolesAdmin` es el único con estado (rol seleccionado,
  permisos marcados sin guardar, modal abierto); los otros tres son de
  presentación. Mismo reparto que `oportunidades/pipeline-config`. El guardado
  es **explícito**: la matriz acumula, el contador dice cuántos cambios hay y
  "Guardar" es lo único que escribe.
- **`subs/dollar-inputs.tsx` (`DollarInputs`)** — atajo fuera del modal para
  editar rápido el tipo de cambio; llama a `updateDollarRates`
  (`actions/settings-actions.ts`), que escribe vía el mismo RPC
  `update_quote_constants` que `updateQuoteSetting`. Su otro consumidor es el
  **topbar** (`components/layout/exchange-rate-widget.tsx`), que lo monta dentro
  de un `Modal`: de ahí las props opcionales `hideHeading` (el modal ya pone el
  título) y `onSaved` (cerrar el modal y `router.refresh()`). Las dos son solo
  presentación/notificación; el submit y el contrato con la acción no cambian.

- **`queries/exchange-rates.ts` (`getExchangeRates`)** — el tipo de cambio para
  el topbar de `(dashboard)`, que lo muestra en todas las rutas del grupo. Vive
  acá porque esta feature es la dueña del dato (acá está la única escritura), y
  está envuelta en `cache()` porque la llama el layout en cada request. Reemplazó
  a `getAdminDashboardData()` del dashboard, que hacía este mismo `select`.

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
- Importa de **`cotizaciones`** (dirección nueva, `configuracion → cotizaciones`):
  `components/formulas` (`FormulasAdmin`, composición de UI para la sección
  Fórmulas del panel) y `queries/formula-versions#getFormulaVersionHistory`
  (query puntual que `cotizaciones` expone a propósito). La dirección de
  escritura sigue siendo la documentada arriba (`cotizaciones → configuracion`,
  `updateQuoteSetting` y el resto); ésta es la dirección de
  lectura/composición para una sola pantalla.
- **`@/components/ui`** — `Field`, `Card`, `Modal`, `EmptyState`, `RoleBadge`,
  `ColorPicker`, `Switch`, `use-confirm`.
- **`@/features/auth/lib/permissions`** — `getEffectivePermissions()` en la
  página de roles y en `ConfiguracionPanel` (el enlace a la pantalla).
- **`@/features/auth/lib/roles`** — `getRoleContext()` en `queries/roles.ts`,
  de donde sale la dominancia.
- **`@/features/auth/lib/auth`** — `requireRole` en `port-actions.ts`;
  `checkAdminOrOwner` (variante que devuelve `{error}` en vez de redirigir) en
  las actions llamadas desde el cliente, `updateDollarRates` incluida — usaba
  `requireRole`, y su `redirect` dejaba al llamador sin el `{ error }` que
  espera para el toast.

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
  (un solo archivo, sin sub-componentes).
- **Nueva clave de permiso**: se siembra por migración en `public.permissions`
  junto con la política que la consulta, y se agrega a `PermissionKey` en
  `src/types/database.ts`. La matriz la muestra sola, agrupada por su
  `module`; si el módulo es nuevo, sumar su etiqueta en `lib/roles-ui.ts`
  (tiene caída al valor crudo, así que no es obligatorio).
- Los `revalidatePath('/configuracion')`/`('/dashboard')` en `port-actions.ts`
  son heredados de cuando esta feature pudo haber tenido ruta propia; hoy solo
  `/dashboard` es real. Si se toca esa action, revisar si `/configuracion`
  sigue teniendo sentido.
