# Finanzas

`/finanzas`: la pantalla de plata del dueño (ganancia, costos y cobranza del mes), sólo lectura.

Seis tarjetas que abren su detalle en un drawer (`?panel=`) y la tabla de vehículos cerrados del mes. No tiene `actions/`.
`lib/` es puro y testeado; `queries/` sólo lee; `components/finanzas-screen.tsx` es un Server Component dueño de sus consultas.

## Acceso: sólo el dueño

El guard está en `app/(dashboard)/finanzas/page.tsx` y son **dos** condiciones, las dos necesarias: rol real `owner` y
perspectiva `owner` (un dueño «viendo como admin» tampoco entra por URL). Esconder el link del nav no es control de acceso.

**El `redirect` es el único candado.** No hay clave de permiso que distinga dueño de admin y las RLS de `sales`,
`vehicle_payments` y `vehicle_expenses` dejan leer a admin. Si tiene que ser un límite de datos, hace falta una migración (clave y
policies). `get_vehicle_margin` exige además `logistics.margin.read`, y el gasto, `logistics.read.all`.

## De dónde sale cada cifra

| Depende del mes (`?mes=`)   | Es la foto de hoy                   |
| --------------------------- | ----------------------------------- |
| Ganancia del mes y cerrados | Desviación presupuestaria, en curso |
| Gasto por categoría         | Plata comprometida                  |
| Pagos del mes               | Por cobrar, por antigüedad          |

La UI lo distingue con palabras («No cambia al cambiar de mes»), no sólo con posición.

- **Todo lo de ventas sale de la tabla `sales`, y la app no la escribe** (`convert_quote_to_sale` marca la cotización final, no
  inserta una venta). Sin filas cargadas por fuera, ganancia, cerrados y por cobrar salen vacíos y «comprometida» es todo el
  gasto.
- **`?mes=`** se lee sólo por `sanitizeMonthParam`: ventana de 6 meses y cualquier otra cosa cae al mes en curso (una pantalla
  vacía se leería como «no hubo movimiento»). El mes en curso es la URL sin param. `PeriodTabs` usa `router.push`, no
  `useUrlState` (shallow): cambiar de mes cambia lo que hay que consultar.

### Ganancia y margen

- El margen **no se recalcula aquí**: sale de `getOwnerMargins(mes)` de `dashboard`, que llama a `get_vehicle_margin`. La barra
  del mes, la tabla de cerrados y su drawer son el mismo array, y la barra del mes en curso es el número de `/dashboard`.
- **Etiquetas**: aquí «Desviación» es `cost_variance_usd` (cotizado − costo real) y «Margen» es `margin_usd` (venta − costo real).
  El inicio llama «Margen» a lo primero y «Ganancia» a lo segundo: por eso las tablas llevan la fórmula en el encabezado.
- **Antes de restar dos sumas, comprobar que cubren las mismas filas.** El total de desviación usa sólo los cerrados con
  cotización activa (`sumClosed` acumula `quotedRows` y `quotedRealCostUsd` aparte); la columna de costo real suma todos. Sin
  ninguna cotizada, el titular lidera con la ganancia.
- **No existe columna de presupuesto.** Para un vehículo sin venta es el total de su última cotización activa (el mismo criterio
  que el aviso de gasto por encima). Quedan fuera los sin cotización (se cuentan en pantalla) y los sin gasto.
- **Sin histórico de «comprometida»**: el esquema no dice qué estaba sin vender en un mes pasado. No dibujar una curva derivada de
  los gastos de hoy, que sería otra cantidad.

### Cobranza

- **Saldo = `sale_price_usd` − pagos `is_confirmed` y con `refund_status = 'none'`**, casados por (vehículo, cliente). Una
  devolución o un anticipo retenido (`forfeited`) no descuentan. La antigüedad se cuenta desde `sale_date`, no desde el último
  pago. Ventana de 24 meses; las ventas sin precio o sin vehículo se excluyen.
- **Los tramos no son 30/60/90** (≤15, 16–30, 31–45, +45 días): un plan de cuatro pagos cierra en torno a un mes. Están en
  `lib/aging.ts`; cambiarlos cambia también el texto del «?» de la tarjeta.
- **Pagos del mes es una partición** (`lib/payment-buckets.ts`): `refund_status` decide primero e `is_confirmed` sólo desempata
  dentro de `none`. En devoluciones suma `refund_amount_usd ?? amount_usd`. Sin eso, un confirmado con devolución parcial contaría
  dos veces.
- **Un pago sólo en bolivianos no suma**: la fila no guarda tipo de cambio. Se cuenta en `rowsWithoutUsd` y se avisa. El gasto,
  en cambio, usa `amount_usd` generada con el TC de la fila.

### Lectura y escala

- Las sumas se hacen en JS porque PostgREST tiene los agregados apagados (`PGRST123`).
- **Los topes de lectura mayores que 1000 no cortan donde dicen**: PostgREST devuelve 1000 filas como máximo, así que
  `truncated` de gastos (5000) y pagos (2000) nunca se enciende, y la lectura de pagos de «Por cobrar» no tiene tope propio.
- Los cerrados de un mes tienen tope de 40 (una llamada al RPC por vehículo, en tandas).

## Estados vacíos

Un mes sin ventas dibuja la barra punteada con «—» y cambia el titular; un `$0` afirmaría «no ganamos nada». Una venta sin precio
no suma `$0`: el pie dice cuántas quedaron fuera. En 380 px las tarjetas necesitan `min-w-0` para reflowear.

## Puntos de extensión

Tarjeta nueva: query acotada en `queries/`, `FinanceCard` con su `panelId` y su `SectionDrawer` en `finanzas-drawers.tsx`. Si el
número es un proxy o puede quedar incompleto, decirlo en el `footer` y en su «?». Ventana de meses: `MONTH_PARAM_WINDOW` y
`MONTHS_IN_SERIES` (cada mes suma una lectura y sus llamadas al RPC).

## Dependencias

- **`dashboard`** (un solo sentido, `finanzas` → `dashboard`): `queries/owner-margins.ts`, `queries/owner-committed.ts`,
  `lib/bolivia-month.ts` (único dueño de la aritmética de meses), `lib/admin-alert-display.ts` (`vehicleHref`), `SectionDrawer`,
  `PANEL_PARAM` e `InfoModalButton`. El inicio sólo enlaza a `/finanzas` con un `href`.
- **`auth`** y `@/lib/layout/perspective`: `requireProfile`, `getPerspective`, `getEffectivePermissions`.
