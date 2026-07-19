# Configuración

## Propósito

Panel de ajustes globales del sistema: constantes del cotizador (USA/China),
flujo de estados de vehículo, tablas de referencia fiscal (tipos de vehículo,
brackets ICE), rutas/tarifas de transporte, links de ayuda globales, y un mapa
de puertos de destino. No es una página independiente: se monta entera dentro
de `dashboard` (vista de admin), detrás de un modal.

## Estructura de carpetas

```
configuracion/
├── queries/
│   └── configuracion-panel.ts      # getConfiguracionPanelData (server-only, 7 queries en paralelo)
├── actions/
│   ├── form-helpers.ts             # num()/s(): parseo de FormData compartido por las actions
│   ├── settings-actions.ts         # updateSettings, updateQuoteConstants (app_settings)
│   ├── vehicle-state-actions.ts    # CRUD de vehicle_states/vehicle_state_transitions
│   ├── tax-actions.ts              # CRUD de tax_vehicle_types y tax_ice_brackets
│   ├── transport-actions.ts        # CRUD de transport_routes/transport_rates
│   ├── help-links-actions.ts       # CRUD de help_links (globales, owner_id NULL)
│   └── port-actions.ts             # CRUD de ports (createPort/updatePort/deletePort/togglePortAvailability)
└── components/
    ├── ports-map.tsx                # PortsMap: mapa interactivo + CRUD de puertos (un solo widget cohesivo)
    ├── configuracion-panel.tsx      # ConfiguracionPanel: arma la data y compone los managers
    └── subs/                        # API pública consumida por dashboard/
        ├── configuracion-modal.tsx  # ConfiguracionModal: botón + Modal que envuelve el panel
        ├── dollar-inputs.tsx        # DollarInputs: edición rápida de tipo de cambio (oficial/paralelo)
        └── settings/                 # managers internos de ConfiguracionPanel, uno por dominio
            ├── settings-form.tsx            # SettingsForm: formulario de constantes del cotizador
            ├── states-manager.tsx           # StatesManager: estados + transiciones de vehículo
            ├── tax-vehicle-types-manager.tsx # TaxVehicleTypesManager
            ├── tax-ice-brackets-manager.tsx  # TaxIceBracketsManager
            ├── transport-routes-manager.tsx  # TransportRoutesManager (+ RouteCard interno)
            └── help-links-manager.tsx        # HelpLinksManager
```

## Flujo de datos

No tiene ruta propia bajo `src/app/(dashboard)/`. Se renderiza desde
`src/features/dashboard/views/admin-view.tsx`, que importa `PortsMap`,
`DollarInputs`, `ConfiguracionModal` y `ConfiguracionPanel` directamente.
`ConfiguracionPanel` es un Server Component: llama a
`getConfiguracionPanelData()` (`queries/configuracion-panel.ts`, un solo
`Promise.all` con las 7 tablas de referencia) y pasa cada slice al manager
correspondiente, junto con las server actions ya importadas (sin bind, se
pasan tal cual salvo `onCreate={createState.bind(null)}` por simetría con los
demás handlers).

Cada manager seguido de un `<form action={...}>` de Server Actions clásico:
llama a la action, si hay error lo muestra inline, si no `router.refresh()`
para releer `getConfiguracionPanelData()`. No usan `revalidatePath` — todas
las actions de este feature devuelven `{ok}`/`{error}` y dejan el refresco al
cliente (`router.refresh()`), a diferencia de `oportunidades`/`leads` que sí
revalidan en el servidor. `port-actions.ts` es la excepción: sí hace
`revalidatePath('/configuracion')` y `revalidatePath('/dashboard')` (rutas que
en realidad no existen como tales — ambas viven embebidas en `/dashboard`, ver
"Puntos de extensión").

## Componentes/hooks principales

- **`configuracion-panel.tsx` (`ConfiguracionPanel`)** — punto de entrada:
  Server Component que trae la data y compone las 6 secciones
  (Cotizador/Flujos de estado/Ayudas del cotizador/Links de ayuda).
- **`ports-map.tsx` (`PortsMap`)** — mapa interactivo (dibujar zonas, pines) +
  CRUD de puertos. Widget grande pero de una sola responsabilidad, no se
  dividió.
- **`subs/settings/*`** — un manager por dominio (formularios inline con
  `useState` de `adding`/`editingId`/`busy` propios); todos siguen el mismo
  patrón: listar, alta con form colapsable, edición inline, borrar.
- **`subs/configuracion-modal.tsx` (`ConfiguracionModal`)** — el punto de
  entrada visible: botón "Ver configuración completa" que abre `ConfiguracionPanel`
  dentro de un `Modal` de tamaño completo.
- **`subs/dollar-inputs.tsx` (`DollarInputs`)** — atajo fuera del modal para
  editar rápido el tipo de cambio; llama a `updateDollarRates`, que **vive en
  `@/features/dashboard/actions`** (dependencia invertida conocida, no resuelta
  en este refactor por tocar dos features — ver nota abajo).

## Dependencias

- Consumida enteramente por **`dashboard`**
  (`dashboard/views/admin-view.tsx`): importa `PortsMap`, `DollarInputs`,
  `ConfiguracionModal`, `ConfiguracionPanel`. Es una dependencia de solo
  lectura, no se modifica `dashboard` desde aquí.
- **`subs/dollar-inputs.tsx` → `@/features/dashboard/actions`**
  (`updateDollarRates`): dependencia invertida — la acción muta
  `app_settings.quote_official_dollar`/`quote_blue_dollar`, un concern de
  `configuracion`, pero está definida en `dashboard`. Candidato a mover a
  `configuracion/actions/settings-actions.ts`, no ejecutado en este refactor
  por cruzar dos features.
- **`@/components/ui`** — `Field`, `Card`, `Modal`.
- **`@/features/auth/lib/auth`** (`requireRole`) — usado en `port-actions.ts`.

## Puntos de extensión

- **Nueva constante del cotizador** (ej. un nuevo cargo fijo): agregar la
  clave a `NUMERIC_KEYS` en `actions/settings-actions.ts`, agregarla a la
  columna correspondiente en BD (`app_settings`, se regenera con
  `pnpm gen:types`), y agregar el campo al grupo correspondiente en `GROUPS`
  dentro de `subs/settings/settings-form.tsx`.
- **Nueva tabla de referencia con CRUD simple** (mismo patrón que impuestos):
  nuevo archivo en `actions/` + nuevo manager en `subs/settings/` + registrar
  en `configuracion-panel.tsx` (query en `queries/configuracion-panel.ts`,
  sección en el JSX).
- **Cambiar el mapa de puertos**: todo vive en `components/ports-map.tsx`
  (un solo archivo, sin sub-componentes).
- Los `revalidatePath('/configuracion')`/`('/dashboard')` en `port-actions.ts`
  son heredados de cuando esta feature pudo haber tenido ruta propia; hoy solo
  `/dashboard` es real. Si se toca esa action, revisar si `/configuracion`
  sigue teniendo sentido.
