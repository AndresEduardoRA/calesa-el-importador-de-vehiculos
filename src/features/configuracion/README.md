# Configuración

## Propósito

Panel de ajustes globales del sistema: flujo de estados de vehículo, apertura
de registros, links de ayuda globales, y un mapa de puertos de destino. No es
una página independiente: se monta entera dentro de `dashboard` (vista de
admin), detrás de un modal.

**La configuración del cotizador no vive aquí.** Las constantes de
`app_settings` (impuestos, costos, tipo de cambio) y las tablas de ayuda
(`tax_vehicle_types`, `tax_ice_brackets`, `transport_routes`/`transport_rates`)
se editan desde el propio cotizador, en la celda o el modal de ayuda de cada
valor. Esta feature sigue siendo dueña de las **actions** que las escriben; el
consumidor es `cotizaciones`.

## Estructura de carpetas

```
configuracion/
├── types.ts                        # payloads de las ayudas (Tax*/Transport*Input) — consumidos por cotizaciones
├── lib/
│   └── quote-settings.ts           # allowlist QUOTE_SETTING_TYPES + validateQuoteSetting
├── queries/
│   └── configuracion-panel.ts      # getConfiguracionPanelData (server-only, 4 queries en paralelo)
├── actions/
│   ├── form-helpers.ts             # num()/s(): parseo de FormData compartido por las actions
│   ├── settings-actions.ts         # updateQuoteSetting, updateDollarRates, updateRegistrationOpen (app_settings)
│   ├── vehicle-state-actions.ts    # CRUD de vehicle_states/vehicle_state_transitions
│   ├── tax-actions.ts              # CRUD de tax_vehicle_types y tax_ice_brackets (payloads tipados)
│   ├── transport-actions.ts        # CRUD de transport_routes/transport_rates (payloads tipados)
│   ├── help-links-actions.ts       # CRUD de help_links (globales, owner_id NULL)
│   └── port-actions.ts             # CRUD de ports (createPort/updatePort/deletePort/togglePortAvailability)
└── components/
    ├── ports-map.tsx                # PortsMap: mapa interactivo + CRUD de puertos (un solo widget cohesivo)
    ├── configuracion-panel.tsx      # ConfiguracionPanel: arma la data y compone los managers
    └── subs/                        # API pública consumida por dashboard/
        ├── configuracion-modal.tsx  # ConfiguracionModal: botón + Modal que envuelve el panel
        ├── dollar-inputs.tsx        # DollarInputs: edición rápida de tipo de cambio (oficial/paralelo)
        └── settings/                # managers internos de ConfiguracionPanel, uno por dominio
            ├── registration-toggle.tsx     # RegistrationToggle: abre/cierra el registro de usuarios
            ├── states-manager.tsx          # StatesManager: estados + transiciones de vehículo
            └── help-links-manager.tsx      # HelpLinksManager
```

## Flujo de datos

No tiene ruta propia bajo `src/app/(dashboard)/`. Se renderiza desde
`src/features/dashboard/views/admin-view.tsx`, que importa `PortsMap`,
`DollarInputs`, `ConfiguracionModal` y `ConfiguracionPanel` directamente.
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

## Componentes/hooks principales

- **`configuracion-panel.tsx` (`ConfiguracionPanel`)** — punto de entrada:
  Server Component que trae la data y compone las secciones (aviso de dónde
  está la config del cotizador / Flujos de estado / Acceso / Links de ayuda).
- **`ports-map.tsx` (`PortsMap`)** — mapa interactivo (dibujar zonas, pines) +
  CRUD de puertos. Widget grande pero de una sola responsabilidad, no se
  dividió.
- **`subs/configuracion-modal.tsx` (`ConfiguracionModal`)** — el punto de
  entrada visible: botón "Ver configuración completa" que abre
  `ConfiguracionPanel` dentro de un `Modal` de tamaño completo.
- **`subs/dollar-inputs.tsx` (`DollarInputs`)** — atajo fuera del modal para
  editar rápido el tipo de cambio; llama a `updateDollarRates`
  (`actions/settings-actions.ts`), que escribe vía el mismo RPC
  `update_quote_constants` que `updateQuoteSetting`.

## Escritura de `app_settings` (una clave a la vez)

`updateQuoteSetting(key, value)` es el único camino para cambiar un valor por
defecto del cotizador. Valida la clave contra `QUOTE_SETTING_TYPES`
(`lib/quote-settings.ts`) y escribe por el RPC `update_quote_constants`, que
hace `coalesce` columna a columna: **mandar una sola clave deja el resto
intacto**. El formulario anterior mandaba las 31 de golpe, lo que ponía
`quote_unified_dollar` en 0 en cada guardado.

Los porcentajes se guardan en decimal (`0.12` = 12%). La conversión desde el
entero que escribe el usuario ocurre siempre en la UI del cotizador.

## Dependencias

- Consumida por **`dashboard`** (`dashboard/views/admin-view.tsx`): importa
  `PortsMap`, `DollarInputs`, `ConfiguracionModal`, `ConfiguracionPanel`.
- Consumida por **`cotizaciones`**, que importa `updateQuoteSetting`,
  `tax-actions`, `transport-actions`, `lib/quote-settings` y `types.ts` para
  editar los defaults y las tablas de ayuda desde el wizard.
- **`@/components/ui`** — `Field`, `Card`, `Modal`.
- **`@/features/auth/lib/auth`** — `requireRole` en `port-actions.ts` y
  `updateDollarRates`; `checkAdminOrOwner` (variante que devuelve `{error}` en
  vez de redirigir) en el resto de actions llamadas desde el cotizador.

## Puntos de extensión

- **Nueva constante del cotizador**: añadir la columna en BD (`app_settings`,
  `pnpm gen:types`), la clave a `QUOTE_SETTING_TYPES` en
  `lib/quote-settings.ts`, y la prop `defaultSetting` al `XCell` que la consume
  (ver `cotizaciones/README.md`).
- **Nueva tabla de referencia con CRUD simple**: nuevo archivo en `actions/` +
  su payload en `types.ts`; la UI va donde se consulta el dato.
- **Cambiar el mapa de puertos**: todo vive en `components/ports-map.tsx`
  (un solo archivo, sin sub-componentes).
- Los `revalidatePath('/configuracion')`/`('/dashboard')` en `port-actions.ts`
  son heredados de cuando esta feature pudo haber tenido ruta propia; hoy solo
  `/dashboard` es real. Si se toca esa action, revisar si `/configuracion`
  sigue teniendo sentido.
