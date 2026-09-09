# Finanzas

## Propósito

`/finanzas`: la pantalla de plata del dueño. Un período elegible (mes en curso
o mes anterior), seis tarjetas clicables que abren su detalle en un drawer, y
abajo la tabla de vehículos cerrados del mes con **Desviación / Venta /
Margen**.

Es una pantalla **de solo lectura**: no tiene `actions/`, no muta nada. Su
referencia visual es `docs/rediseno/finanzas.dc.html`.

## Acceso: la primera ruta exclusiva del dueño

⚠ **Este es el punto más importante de la feature.** Hasta acá, _todo_ lo
administrativo del repo era admin+owner: `/actividad`, `/configuracion`,
`/logistica` y hasta las 11 claves de `permissions` (admin tiene 8 de las 11
del dueño; las 3 que le faltan son de RBAC y de configuración de estados —
ninguna habla de finanzas). `/finanzas` es el primer item con
`roles: ['owner']` a secas en `src/lib/layout/nav.ts`, así que es la primera
vez que **esconder el link no alcanza**.

El guard vive en `src/app/(dashboard)/finanzas/page.tsx` y son **dos**
condiciones, las dos necesarias:

1. **`profile.role !== 'owner'` → `redirect('/dashboard')`.** Es el rol
   **real**, el mismo que lee `get_my_role()` en la base. Un admin que escriba
   la URL a mano cae acá, antes de que se dispare ninguna consulta.
2. **Perspectiva ≠ `owner` → `redirect('/dashboard')`.** Un dueño "viendo
   como admin" no ve esta pantalla, igual que no ve el item en el nav
   (`visibleNav` filtra por perspectiva). Sin la segunda condición, simular
   admin escondería el link pero la URL seguiría abriendo la pantalla — que es
   exactamente la incoherencia que el modo perspectiva existe para no tener.

**Por qué por rol y no por clave de permiso.** No existe ninguna clave que
distinga dueño de admin, y crear una sería una migración (fuera de alcance de
esta tanda). El precedente de gatear por rol real ya está en la base:
`get_analytics()` levanta `'Acceso denegado'` si `get_my_role() <> 'owner'`.

**Qué NO protege este guard.** Las RLS de `sales` y `vehicle_payments` dejan
leer a admin+owner, y la de `vehicle_expenses` pide `logistics.read.all`, que
admin tiene. O sea: lo que hace exclusiva a esta pantalla es el `redirect`, no
la base. Si alguna vez tiene que ser un límite de **datos** y no de
navegación, hace falta una migración con su propia clave de permiso y su
política.

### Cómo se verificó (no solo que falte el link)

Con sesiones reales del seed (`owner@importadora.bo` / `admin@importadora.bo`,
clave `password123`), armando la cookie `sb-127-auth-token` con el mismo
`@supabase/ssr` que usa la app y pegándole al servidor:

```bash
# La cookie sale de un signInWithPassword real, no de un token fabricado.
curl -s -i --cookie "$ADMIN_COOKIE" http://localhost:3210/finanzas
# → 307 · location: /dashboard          ← el admin NO entra

curl -s -i --cookie "$ADMIN_COOKIE" http://localhost:3210/dashboard
# → 200                                  ← control: la sesión de admin sirve

curl -s -i --cookie "$OWNER_COOKIE" http://localhost:3210/finanzas
# → 200 (sin Location)                   ← el dueño sí

curl -s -i --cookie "$OWNER_COOKIE; perspective=admin" http://localhost:3210/finanzas
# → 307 · location: /dashboard          ← dueño simulando admin tampoco
```

Y el nav, en el HTML servido: `href="/finanzas"` aparece **0** veces para
admin y **1** para el dueño. Las dos cosas, no una: el link escondido es la
cortesía, el `redirect` es el control.

## Estructura de carpetas

```
finanzas/
├── lib/                        # puros, sin I/O ni React
│   ├── aging.ts                # AGING_BUCKETS + agingBucketFor + daysBetween   (+ test)
│   ├── payment-buckets.ts      # classifyPayment/splitPayments: la partición    (+ test)
│   ├── finance-headline.ts     # buildFinanceHeadline: titular + bajada         (+ test)
│   ├── month-param.ts          # MONTH_PARAM + sanitizeMonthParam (único lector del ?mes=)
│   └── tone.ts                 # TONE_TEXT / TONE_FILL / amountTone / barWidth
├── queries/                    # solo lectura, `import 'server-only'`
│   ├── monthly-profit.ts       # getMonthlyProfit: 6 meses de ganancia (vía getOwnerMargins)
│   ├── budget-variance.ts      # getBudgetVariance: cotizado vs. real en curso
│   ├── expense-breakdown.ts    # getExpenseBreakdown: gasto del mes por categoría
│   ├── receivables.ts          # getReceivables: saldo abierto por antigüedad
│   └── month-payments.ts       # getMonthPayments: los pagos del mes en 4 estados
└── components/
    ├── finanzas-screen.tsx     # composición (Server Component dueño de sus queries)
    ├── period-tabs.tsx         # las 2 pestañas de período (router.push, NO shallow)
    ├── finance-card.tsx        # la cáscara de tarjeta clicable + "?"
    ├── card-trigger.tsx        # el overlay que abre el drawer (?panel=)
    ├── profit-by-month-card.tsx
    ├── budget-variance-card.tsx
    ├── expense-category-card.tsx
    ├── committed-money-card.tsx
    ├── receivables-aging-card.tsx
    ├── month-payments-card.tsx
    ├── closed-sales-table.tsx  # + sumClosed / closedVarianceUsd (totales y su universo)
    ├── detail-list.tsx         # la lista de los 7 drawers, una sola vez (tope 50 filas)
    └── finanzas-drawers.tsx    # los SectionDrawer, montados fuera de la grilla
```

## Flujo de datos

`src/app/(dashboard)/finanzas/page.tsx` es delgada: guard, `sanitizeMonthParam`
y `<FinanzasScreen>`. La pantalla es un Server Component dueño de sus consultas
(mismo patrón que las vistas del panel): todo lo independiente sale en un
`Promise.all`, y **`getBudgetVariance` es la única encadenada** porque se arma
_sobre_ los vehículos que ya trajo `getOwnerCommittedMoney()` en vez de volver
a leerlos.

Dos grupos de cifras conviven en la pantalla y la UI los distingue **con
palabras**, no solo con posición:

| Depende del mes elegido     | Es la foto de hoy                    |
| --------------------------- | ------------------------------------ |
| Ganancia del mes / cerrados | Desviación presupuestaria (en curso) |
| Gasto por categoría         | Plata comprometida                   |
| Pagos del mes               | Por cobrar, por antigüedad           |

Las tres de la derecha llevan "No cambia al cambiar de mes" en su nota al pie,
y la bajada del titular las introduce con "Hoy, …".

### El período (`?mes=`)

`sanitizeMonthParam` es el **único punto de lectura** del param (mismo criterio
que `sanitizeReturnTo()` con `returnTo`): angosta a `YYYY-MM` dentro de la
ventana de 6 meses y cae al mes en curso ante cualquier otra cosa — basura, un
mes futuro, uno de hace tres años. Una pantalla vacía se leería como "no hubo
movimiento", que sería falso.

`PeriodTabs` navega con **`router.push`, no con `useUrlState`**: ese hook usa
`shallow: true` porque su contenido ya está en el cliente, y acá cambiar de mes
cambia lo que hay que _consultar_. Es el mismo motivo por el que los filtros de
los listados usan `shallow: false`. El mes en curso se escribe como URL limpia
(sin `?mes=`), así el link del nav y la pestaña "en curso" son la misma URL.

### Reúso, no reimplementación

- **`getOwnerMargins()` de `dashboard`** — es el dueño del margen y **no se
  tocó su cálculo**. Solo ganó un parámetro `month` (default: el mes en curso),
  así que el panel de inicio lo sigue llamando igual. La barra de un mes en
  "Ganancia por mes", la tabla de cerrados de ese mes y el drawer de cerrados
  son **el mismo array reducido de tres maneras**: no pueden decir cosas
  distintas.
- **`getOwnerCommittedMoney()` de `dashboard`** — la tarjeta "Plata
  comprometida" muestra su resultado tal cual, y `getBudgetVariance` reusa su
  `byVehicle` como universo de "vehículos en curso con gasto".
- **`SectionDrawer` + `PANEL_PARAM` de `dashboard`** — los siete drawers son
  ese componente sin cambios (mismo `?panel=`, mismo Back que cierra). Lo único
  propio es `FinanceCardTrigger`: el mockup pide que **toda la tarjeta** sea
  clicable, y `SectionDrawerButton` es un botón chico con etiqueta. Es otra
  superficie de disparo sobre el mismo mecanismo.
- **`InfoModalButton` de `dashboard`** — los "?" son ese componente. No se
  creó ningún modal nuevo.
- **`fmtUsd` de `@/lib/utils`** en toda la pantalla, y la clase `.tabular`
  (que ya trae `var(--font-mono)` + `tabular-nums`) para la plata. **No se
  escribió ningún formateador ni ninguna fuente nueva.**

## Las decisiones que había que tomar

### 1. "Desviación presupuestaria": el presupuesto **no** es una columna

Se buscó y **no existe**: `information_schema.columns` no tiene ningún
`%budget%` ni `%presup%` en `public`. Pero la noción sí existe en el schema,
con nombre y dueño propios, y es la que se usa:

- `get_vehicle_margin()` llama `cost_variance_usd` a
  `computed_total_usd − Σ gastos vivos`, y su `COMMENT` la nombra literalmente
  **"desviación presupuestaria"**.
- `notify_expense_over_budget()` —el trigger que emite "Gasto por encima de lo
  previsto"— usa **la misma referencia**: el precio de venta si hay venta
  registrada y, si no, **lo cotizado al cliente**.

Como esta tarjeta mira exactamente el caso "sin venta", la referencia es el
cotizado, igual que el trigger. **La tarjeta se queda y no se inventó ningún
presupuesto.**

Dos exclusiones, las dos contadas y dichas en la UI:

- **Sin cotización activa** → no hay contra qué comparar (es el mismo
  `return null` del trigger). Se muestra "N vehículos con gasto quedan fuera
  por no tener cotización activa".
- **Sin gasto cargado** → no entra, porque el universo sale de `byVehicle`, que
  solo lista vehículos con gasto. Es correcto: su desviación sería el
  presupuesto entero en verde y se comería la escala de las barras. Un vehículo
  que no gastó nada todavía no se desvió de nada.

### 2. "Ganancia por mes" y el dashboard: una definición, dos superficies

La tarjeta que el prompt 4 dejó afuera del panel por no tener query ahora
existe acá. Su barra del mes en curso es, por construcción, **el mismo número**
que el dueño ya ve en `/dashboard` (los dos salen de `getOwnerMargins`).

**Decisión: la cifra de un vistazo se queda en el panel; el detalle se muda
acá.** El inicio del dueño lidera con la plata y quitarle el número lo dejaría
más pobre sin ganar nada. Lo que sí era duplicación real es el **desglose**:
hasta ahora los dos drawers del panel eran el único lugar donde existía, porque
no había listado de ventas ni de gastos en la app. Ahora lo hay, así que los
dos `SectionDrawer` de `finance-cards.tsx` llevan `href` a `/finanzas` y
`/finanzas?panel=comprometida`.

No hay riesgo de deriva: las dos pantallas llaman a **las mismas funciones**,
no a dos definiciones parecidas.

### 3. Los tramos de "Por cobrar" no son 30/60/90

30/60/90 es el default de un negocio que factura a 30 días. Acá el cobro tiene
otra forma, y está en los datos: cada venta se cobra con una escalera de cuatro
pagos —`Reserva`, `Cuota 1`, `Cuota 2`, `Saldo final`— separados **~8 días**
entre sí (`vehicle_payments.concept` + `payment_date`: 2026-08-07 / 08-15 /
08-23 / 08-31). **Un plan completo cierra en torno a un mes, no en un
trimestre.**

Con cortes trimestrales sobre esa realidad, un cliente que va perfecto y otro
que ya venció su `Saldo final` caen en el mismo tramo, y los dos últimos quedan
vacíos casi siempre: cuatro barras diciendo lo que dirían dos. Medido sobre la
base local (24 ventas, antigüedades de 12 a 48 días), 30/60/90 deja **dos
tramos de cuatro en cero**.

Los cortes elegidos parten la escalera donde la escalera se parte, y los cuatro
tienen filas:

| Tramo                | Qué significa                                      | Seed |
| -------------------- | -------------------------------------------------- | ---- |
| Al día · ≤ 15 d      | No llegó ni a la `Cuota 2`. Nada que reclamar.     | 2    |
| En plan · 16 – 30 d  | El plan corre; el `Saldo final` no venció.         | 8    |
| Se pasó · 31 – 45 d  | Pasó el plan completo. Acá empieza el seguimiento. | 12   |
| Deuda vieja · + 45 d | Ya no es demora: es una venta con problema.        | 1    |

Están en `lib/aging.ts` con su porqué, y el modal "?" de la tarjeta lo explica
en las mismas palabras. El test verifica además que los tramos **cubren la
recta sin huecos ni solapes**.

### 4. Qué descuenta del saldo (y qué no)

**Saldo = `sale_price_usd` − pagos confirmados.** Un pago descuenta solo si
cumple **las dos**: `is_confirmed` **y** `refund_status = 'none'`. La segunda
no es un detalle — una devolución significa que esa plata volvió al cliente, y
seguir restándola mostraría como cobrado algo que ya no está. Un `forfeited`
(anticipo retenido de una reserva perdida) tampoco descuenta: queda a favor de
la casa, pero no se imputó a esa venta.

La antigüedad se cuenta desde `sale_date`, no desde el último pago: lo que
envejece es la venta.

### 5. "Pagos del mes": una partición, nada contado dos veces

Los cuatro estados del mockup son una **partición mutuamente excluyente** de
`vehicle_payments` (`lib/payment-buckets.ts`, puro y con test). La regla que la
hace partición: **`refund_status` decide primero, `is_confirmed` solo desempata
dentro de `none`**.

| Bucket         | Condición                                 | Monto                             |
| -------------- | ----------------------------------------- | --------------------------------- |
| Confirmados    | `refund_status = 'none'` y `is_confirmed` | `amount_usd`                      |
| Por confirmar  | `refund_status = 'none'` y no confirmado  | `amount_usd`                      |
| Devoluciones   | `pending` / `partial` / `refunded`        | `refund_amount_usd ?? amount_usd` |
| Anticipos ret. | `forfeited`                               | `amount_usd`                      |

Sin ese orden, un pago confirmado con devolución **parcial** contaría entero
como cobrado _y_ otra vez como devuelto. El caso está en la base local: hay un
pago de $4.000 confirmado con `refund_status='refunded'` y
`refund_amount_usd = 1.500`; suma **$1.500 una sola vez**, en Devoluciones.

⚠ **El total en USD de pagos puede quedar incompleto, y la UI lo dice.** El
CHECK `payment_needs_amount` exige `amount_usd` **o** `amount_bob`, y la fila
**no guarda el TC** con el que se hizo el pago —a diferencia de
`vehicle_expenses.amount_usd`, que es una columna generada con el TC del
momento—. Un pago cargado solo en bolivianos no se puede convertir a posteriori
sin inventar un tipo de cambio, así que no suma: se cuenta en `rowsWithoutUsd`
y se avisa al pie de la tarjeta. Es la misma limitación de schema que ya
documenta `getOwnerCommittedMoney`.

### 6. La curva de "Plata comprometida" del mockup **no se dibujó**

El mockup tiene un sparkline de seis meses en esa tarjeta. Dibujarlo exigiría
saber, para cada mes pasado, **qué vehículos estaban sin vender en ese
momento**, y el schema no lo guarda: `sales` tiene la fecha de venta de los que
_ya_ se vendieron, pero un vehículo vendido en julio estuvo comprometido en
mayo y hoy no aparece en la lista.

La única serie derivable de verdad —"de la plata parada **hoy**, cuánta ya se
había gastado a fin de cada mes"— es una cantidad **distinta** que se leería
como la del mockup. Un número inventado es peor que un gráfico menos, así que
el desglose externo/interno ocupa su lugar y el modal "?" dice por qué no hay
histórico.

### 7. Los nombres de las columnas: los del schema, no los del panel

En esta tabla **Desviación** es `cost_variance_usd` (cotizado − costo real) y
**Margen** es `margin_usd` (venta − costo real) — como los nombran
`get_vehicle_margin()` y `margin-card.tsx`. El panel de inicio llama "Margen"
a la desviación y "Ganancia" al margen: son etiquetas distintas para los mismos
dos números. Por eso **las dos tablas llevan la fórmula en el encabezado**, que
es lo único que impide confundirlas.

### 8. Dónde se agrega, y por qué no todo va en SQL

Todas las lecturas están **acotadas en SQL** —rango de mes sobre columnas
`date`, `deleted_at is null`, y proyección de 2-4 columnas— y las queries de
seguimiento se acotan **con los ids de la página** (`.in('vehicle_id', …)`),
que es la regla de `CLAUDE.md` nacida del incidente de `414 URI Too Long` en
`logistica`. Ninguna trae una tabla entera.

El `GROUP BY` final, en cambio, va en JS, y no por comodidad: **PostgREST
rechaza las funciones de agregado en esta instancia** —`PGRST123`, _"Use of
aggregate functions is not allowed"_, verificado contra la API local— y
empujarlo a SQL de verdad exigiría una vista o un RPC nuevos, o sea una
migración, que esta tanda tiene prohibida. Es la misma solución que ya toma
`getOwnerCommittedMoney`, con el mismo tope explícito (`EXPENSE_SCAN_LIMIT`).
Si algún día se habilita `db-aggregates-enabled`, o se agrega una vista
agregada, los cuatro reduce de estas queries son lo único a cambiar.

### 9. El total de desviación se calcula sobre un universo cerrado

Lo destapó el render contra datos reales, no el diseño. En agosto 2026 la
pantalla decía *"Cotizamos $75,800 y gastamos $85,736: el mes cerró $9,937 por
encima de lo cotizado"* — y era **falso**. Los $85,736 son el costo real de las
**20** ventas del mes; los $75,800 son el cotizado de las **4** que tienen
cotización activa. Restarlos compara universos distintos, y el resultado se lee
como "nos pasamos del presupuesto" cuando lo único que pasó es que a 16
vehículos les falta la cotización.

`sumClosed` acumula por eso `quotedRows` y `quotedRealCostUsd` aparte, y
`closedVarianceUsd()` resta **solo esas filas**: en agosto, $75,800 contra
$10,886 → **+$64,914**, o sea muy por debajo de lo cotizado, que es lo
contrario de lo que decía antes. La columna "Costo real" del pie sigue sumando
las 20 (es el costo del mes, y esa suma sí es correcta), y una nota bajo la
tabla dice explícitamente sobre qué universo se calculó la desviación.

El titular sigue la misma regla y tiene una tercera forma para cuando
`quotedRows === 0`: sin ninguna cotización activa no hay promesa contra la que
medir, así que lidera con la ganancia en vez de inventar una comparación. Los
dos casos tienen test en `finance-headline.test.ts`.

Regla general que deja, y por eso está escrita acá: **antes de restar dos
sumas, verificar que cubren las mismas filas.** Saltear los nulos es la
decisión correcta fila por fila, pero deja de serlo en cuanto dos columnas con
distinta cantidad de nulos se restan entre sí.

## Cifras cuadradas contra SQL escrito a mano

Corrido contra la base local (`docker exec supabase_db_ip psql -U postgres`) el
2026-09-09, mirando **agosto 2026** (`/finanzas?mes=2026-08`). Las consultas no
llaman a `get_vehicle_margin()` a propósito: son una derivación **independiente**
de la que usa la app, así que cuadrar es una verificación y no una tautología.

### (1) Ganancia del mes + los totales de la tabla de cerrados

```sql
with veh as (
  -- Una fila por vehículo con venta en el mes, con el MISMO desempate que
  -- get_vehicle_margin(): sale_date desc, created_at desc.
  select distinct on (s.vehicle_id) s.vehicle_id
    from public.sales s
   where s.deleted_at is null and s.vehicle_id is not null
     and s.sale_date >= '2026-08-01' and s.sale_date < '2026-09-01'
   order by s.vehicle_id, s.sale_date desc, s.created_at desc
),
m as (
  select v.vehicle_id, q.computed_total_usd as cotizado,
         s.sale_price_usd as venta, coalesce(e.total,0) as real_cost
    from veh v
    left join lateral (select q2.computed_total_usd from public.quotes q2
                        where q2.vehicle_id=v.vehicle_id and q2.status='active'
                        order by q2.created_at desc limit 1) q on true
    left join lateral (select s2.sale_price_usd from public.sales s2
                        where s2.vehicle_id=v.vehicle_id and s2.deleted_at is null
                        order by s2.sale_date desc, s2.created_at desc limit 1) s on true
    left join lateral (select sum(amount_usd) as total from public.vehicle_expenses
                        where vehicle_id=v.vehicle_id and deleted_at is null) e on true
)
select count(*) as ventas, sum(venta - real_cost) as ganancia,
       count(*) filter (where venta is null) as sin_precio,
       sum(cotizado) as tot_cotizado, sum(real_cost) as tot_costo,
       sum(venta) as tot_venta, sum(cotizado) - sum(real_cost) as tot_desviacion
  from m;
```

```
 ventas | ganancia  | sin_precio | tot_cotizado | tot_costo | tot_venta
--------+-----------+------------+--------------+-----------+-----------
     20 | 474093.96 |          0 |     75799.50 |  85736.04 | 559830.00
```

Y el **universo comparable** de la desviación (decisión 9) — la misma CTE, con
un solo `where` más:

```sql
select count(*) as con_cotizacion, sum(cotizado) as cotizado,
       sum(real_cost) as costo_de_esas, sum(cotizado) - sum(real_cost) as desviacion
  from m where cotizado is not null;
```

```
 con_cotizacion | cotizado | costo_de_esas | desviacion
----------------+----------+---------------+------------
              4 | 75799.50 |      10885.55 |   64913.95
```

Restar `75799.50 − 85736.04` daría **−9936.54**, que es exactamente el número
equivocado que la pantalla mostraba antes del arreglo.

### (2) Por cobrar, por antigüedad

```sql
with saldo as (
  select (current_date - s.sale_date) as dias,
         s.sale_price_usd - coalesce(p.paid,0) as saldo
    from public.sales s
    left join lateral (
      -- Solo confirmados Y sin devolución: la regla de la decisión 4.
      select sum(vp.amount_usd) as paid from public.vehicle_payments vp
       where vp.vehicle_id = s.vehicle_id and vp.lead_id = s.lead_id
         and vp.deleted_at is null and vp.is_confirmed and vp.refund_status = 'none'
    ) p on true
   where s.deleted_at is null and s.vehicle_id is not null
     and s.sale_price_usd is not null
     and s.sale_date >= (date_trunc('month', current_date) - interval '24 months')::date
)
select case when dias <= 15 then '1. al-dia (<=15)'
            when dias <= 30 then '2. plan (16-30)'
            when dias <= 45 then '3. vencido (31-45)'
            else '4. viejo (+45)' end as tramo,
       count(*) as ventas, sum(saldo) as usd
  from saldo where saldo > 0 group by 1 order by 1;
```

```
       tramo        | ventas |    usd
--------------------+--------+-----------
 1. al-dia (<=15)   |      2 |  26780.00
 2. plan (16-30)    |      8 |  98320.00
 3. vencido (31-45) |     12 | 176910.00
 4. viejo (+45)     |      1 |  12830.00
                    Total: 23 ventas · $314,840.00
```

Lo que renderiza `/finanzas?mes=2026-08` con esas mismas filas: 20 ventas,
`$474,094` de ganancia, y en el pie de la tabla `$75,800` / `$85,736` /
`+$64,914` / `$559,830` / `$474,094`. Cuadra dígito a dígito con el redondeo de
`fmtUsd` (`maximumFractionDigits: 0`).

### (3) Las otras tres, para referencia

```sql
-- Gasto por categoría (total del mes)
select coalesce(sum(amount_usd),0) as total,
       coalesce(sum(amount_usd) filter (where kind='external'),0) as externo,
       coalesce(sum(amount_usd) filter (where kind='internal'),0) as interno
  from public.vehicle_expenses
 where deleted_at is null
   and expense_date >= '2026-08-01' and expense_date < '2026-09-01';
-- → 92391.25 | 81391.25 | 11000.00

-- Pagos del mes, con la partición de lib/payment-buckets.ts
select case when refund_status='forfeited' then 'retenidos'
            when refund_status<>'none'     then 'devoluciones'
            when is_confirmed              then 'confirmados'
            else 'por-confirmar' end as bucket,
       count(*) as n,
       sum(case when refund_status not in ('none','forfeited')
                then coalesce(refund_amount_usd, amount_usd) else amount_usd end) as usd
  from public.vehicle_payments
 where deleted_at is null
   and payment_date >= '2026-08-01' and payment_date < '2026-09-01'
 group by 1 order by 1;
-- → confirmados 68 · $329,500 | devoluciones 1 · $1,500 | por-confirmar 23 · $34,500

-- Plata comprometida (foto de hoy)
select coalesce(sum(e.amount_usd),0) as total, count(distinct e.vehicle_id) as vehiculos
  from public.vehicle_expenses e
 where e.deleted_at is null
   and not exists (select 1 from public.sales s
                    where s.vehicle_id = e.vehicle_id and s.deleted_at is null);
-- → 59750.14 en 35 vehículos
```

## Casos no felices cubiertos

- **Mes sin ventas** — el titular cambia de forma ("Van $X de gasto y todavía
  ninguna venta cerrada"), la barra del mes se dibuja **punteada y con "—"**,
  no aplastada contra el eje, y la tabla muestra un vacío con CTA al mes
  anterior. Un `$0` se leería como "no ganamos nada", que es otra afirmación.
- **Mes enteramente vacío** (sin ventas _y_ sin gasto) — tercera forma del
  titular, sin ninguna cifra en cero.
- **Vehículo vendido sin gastos cargados** — `realCostUsd` es 0, nunca `null`
  (lo garantiza el `coalesce` del RPC), así que su margen es el precio entero.
- **Venta sin precio** — queda fuera de los totales de venta y margen (no suma
  `$0`) y el pie de la tabla dice cuántas.
- **Venta que perdió su vehículo** (`vehicle_id` es `ON DELETE SET NULL`) — se
  excluye de "Por cobrar" y se cuenta aparte: `vehicle_payments.vehicle_id` es
  `NOT NULL`, así que no se le puede atribuir ningún pago y aparecería como
  deuda entera.
- **Pago con `refund_status='partial'`** — cae solo en Devoluciones y por el
  monto devuelto. Test dedicado en `payment-buckets.test.ts`.
- **Pago solo en bolivianos** — no suma, se cuenta y se avisa (decisión 5).
- **Cero cerrados en el período** — la tabla muestra su vacío con explicación
  y CTA, y los drawers dicen qué habría habido.
- **380 px con las seis tarjetas en una columna** — la grilla es
  `flex-wrap` con `flex-[1_1_340px]` (`flex-[2_1_400px]` en las anchas) y
  **`min-w-0` en cada tarjeta**: sin eso un ítem flex no baja de su contenido y
  la fila empuja scroll horizontal en vez de reflowear. La tabla de cerrados
  scrollea dentro de su `TableContainer` (`overflow-x-auto`), no en el body.
  El **selector de período** era el punto que sí se rompía: es `shrink-0`, y
  "agosto · cerrado" + "septiembre · en curso" suman ~317 px contra los ~308
  disponibles a 380 px. El sufijo (`· cerrado` / `· en curso`) se oculta bajo
  `sm:`; el nombre del mes solo alcanza porque el período completo ya está
  escrito arriba del titular.

## Dependencias

- **`dashboard`** (solo lectura, un solo sentido — `finanzas` → `dashboard`,
  nunca al revés): `queries/owner-margins.ts` (`getOwnerMargins`, al que se le
  agregó el parámetro `month`), `queries/owner-committed.ts`
  (`getOwnerCommittedMoney`), `lib/bolivia-month.ts` (que ganó `shiftMonth`,
  `boliviaMonthRange`, `monthsEndingAt` y `shortMonthLabel` — la aritmética de
  meses sigue teniendo **un solo dueño**), `lib/admin-alert-display.ts`
  (`vehicleHref`), `components/section-drawer/` y
  `components/info-modal-button.tsx`. Ninguna importación al barrel raíz de
  otra feature.
  La única dependencia en el otro sentido es de **composición de UI**:
  `finance-cards.tsx` enlaza a `/finanzas` con un `href` string, no importa
  nada de esta feature.
- **`auth` / `@/lib/layout/perspective`** — `requireProfile` y `getPerspective`
  en la página; `getEffectivePermissions()` dentro de `getExpenseBreakdown`
  (`logistics.read.all`) y, heredado, en las dos queries reusadas del panel.
- **`@/components/ui`** — `EmptyState`, `Table`/`TableCell`/… (`ui/table`),
  `Drawer` y `Modal` a través de `SectionDrawer` e `InfoModalButton`.
- **`@/lib/utils`** — `fmtUsd`, `fmtDate`, `cn`. Sin helpers nuevos.

## Puntos de extensión

- **Una tarjeta nueva**: query en `queries/` (solo lectura, acotada en SQL,
  tope explícito), su `FinanceCard` con `panelId` propio, y un `SectionDrawer`
  con ese id en `finanzas-drawers.tsx`. Si el número es un proxy o puede quedar
  incompleto, **decirlo en el `footer` de la tarjeta y en su modal "?"**, no
  solo en un comentario.
- **Una explicación nueva en un "?"**: el texto sale de lo que el repo ya
  documenta (`COMMENT ON FUNCTION`, la cabecera de la query, el README de la
  feature dueña). Si hubo que deducirla del código, **escribirla acá primero**
  para que el próximo no la deduzca de nuevo — es lo que hicieron las ocho
  decisiones de arriba.
- **Otra ventana de meses**: `MONTH_PARAM_WINDOW` (`lib/month-param.ts`) y
  `MONTHS_IN_SERIES` (`queries/monthly-profit.ts`). Ojo con el costo: la serie
  es 1 lectura + N llamadas al RPC **por mes**.
- **Cambiar los tramos de antigüedad**: `AGING_BUCKETS` en `lib/aging.ts` es el
  único lugar, y su test verifica que sigan cubriendo la recta sin huecos. Si
  cambian, cambia también el texto del modal "?" de la tarjeta — están
  escritos para explicar _estos_ cortes.
- **Hacer de `/finanzas` un límite de datos y no de navegación**: hace falta
  una migración (clave de permiso nueva + políticas), y es el único punto de
  esta feature que no se puede resolver desde `src/`.
