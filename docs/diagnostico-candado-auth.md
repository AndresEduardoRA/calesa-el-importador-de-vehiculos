# Diagnóstico: el candado de auth de supabase-js y el intermitente de `catalogo-dealer` «archivar»

**Estado: causa NO probada.** Se reconstruyó el fallo, se descartaron dos de tres hipótesis y se encontró un defecto relacionado y
reproducible (abajo), pero **no se sabe qué retuvo el candado en el fallo real** ni por qué su espera duró 5,3 s. Pendiente registrado en
[`PLAN.md`](PLAN.md) («el candado de auth…»). Fecha del diagnóstico: 2026-11-04/05.

## El fallo

`e2e/catalogo-dealer.spec.ts`, caso «archivar la saca de «Activas» y la pone en «Archivadas»; desarchivar la devuelve», proyecto `movil`
(390 px), en la corrida de las seis specs de D4. Falló una vez y no se reprodujo (spec solo, spec entero 38/38, suite completa 535 verdes).
El log de esa corrida sobrevivió fuera del repo (test 86, 9,0 s):

- **Línea que falló: `catalogo-dealer.spec.ts:396`**, el último paso: `goto(&estado=active)` y `expect(cardOf(page, title)).toHaveCount(1)`
  recibió `0` durante 5000 ms (14 sondeos).
- La línea 394 (`dealerVehicleByTitle(title).is_active === true`) **pasó**: la base ya tenía la ficha activa.
- La traza y el `error-context.md` se perdieron (la suite completa pisó `test-results/`). De ahí `e2e/reporters/failure-artifacts.ts`.

## Línea de tiempo (access log de Kong)

`docker logs supabase_kong_ip` conserva semanas (el contenedor se reinicia pero no se recrea). Kong escribe cada línea **al terminar** el
pedido. Ventana 02:29 UTC del 5/11:

- **Escrituras**: exactamente 2 `PATCH` a la ficha (archivar 02:29:02, desarchivar 02:29:04). Ni un tercero ni un `DELETE`.
- **Tamaño de la respuesta de `search_dealer_vehicles`**: 303 B = fila activa, 304 B = archivada (`false` pesa un byte más que `true`),
  2 B = `[]`. La secuencia calza paso por paso con el spec.
- **La lista del último paso devolvió la fila activa (303 B), pero terminó a las 02:29:10**, 5,3 s después del render del servidor
  (02:29:04.661, dato que sale del parámetro `visited_at` de `visited_items`, que pide el servidor en cada render). La primera lectura
  de la campanita terminó en ese mismo segundo. Ningún otro pedido del navegador en medio.
- **Ningún 502 ni error de upstream**: las 246 llamadas a la RPC dieron 200.
- **Rareza**: la firma «≥4 s de silencio entre el render y la primera lectura del navegador» aparece **una vez** en todo el log desde el
  30/10 (≈14.500 cargas con campanita, 799 móviles): este fallo.

## Las tres hipótesis

1. **Datos viejos del producto (la revalidación contra el estado del hook de lista, un cursor o caché)**: descartada. La RPC del último
   paso trajo la fila correcta y la base pasó por archivada → activa y quedó ahí.
2. **Carrera de la prueba**: no en la forma propuesta. La action había terminado (línea 394 en verde); no falló ningún clic ni hubo un
   selector doble. Falló un conteo tras un `goto` completo porque **la lista llegó a los 5,3 s** y la espera de `expect` es de 5 s.
3. **Datos compartidos**: descartada. `workers: 1`, ninguna otra corrida e2e sobre la base en esa ventana, y los dos `PATCH` son los
   únicos sobre esa fila.

## Reproducción: 0 fallos

| Corrida                                                                                    | Fallos   | Cargas móviles | Esperas ≥1 s |
| ------------------------------------------------------------------------------------------ | -------- | -------------- | ------------ |
| A1: spec solo, `--repeat-each=40`, sin carga                                               | 0 de 40  | 280            | 0            |
| A2: lo mismo con 8 procesos ocupando los 8 núcleos (cada repetición 6–7 s en vez de 2,9 s) | 0 de 40  | 279            | 0            |
| B: sonda que repite 250 veces la secuencia de los pasos 7→9 (sin throttle)                 | 0 de 250 | 1.555          | 0            |

Con ≈1 evento por 3.000 cargas móviles, 80 repeticiones tenían poca probabilidad de verlo: **no es evidencia de que no exista**. No se
corrió la variante de B con `Emulation.setCPUThrottlingRate`.

## Lo medido con el candado retenido: no se roba a los 5 s

`@supabase/auth-js` 2.106.1 declara `lockAcquireTimeout: 5000` y, vencido, `lib/locks.js` avisa («Lock … was not released within 5000ms…»)
y lo roba con `steal: true`; el bundle compilado (`.next-e2e`) contiene ese código. La sospecha era que los 5,3 s del fallo eran ese
temporizador. **La prueba lo desmiente en su forma simple**: con otra pestaña del mismo origen reteniendo `lock:sb-127-auth-token`, la lista
**no llegó ni en 14 s** (2 pedidos pendientes en `navigator.locks`, ningún aviso, ningún robo). El síntoma de la prueba (`Expected 1,
Received 0, Timeout 5000ms`, 14 sondeos) es idéntico al del fallo real, pero el tiempo no: el real se resolvió solo a los 5,3 s. No se sabe
por qué el robo no ocurre aquí (¿temporizador de una pestaña en segundo plano?, ¿otra ruta de `_acquireLock` sin límite?) ni qué retuvo el
candado en el fallo real. Que **un candado retenido por otra pestaña deja la app sin cargar** sí está demostrado.

### La prueba roja (hoy en rojo; el control, en verde)

Es un spec temporal: se copia a `e2e/`, se corre con `E2E_PROD=1 pnpm exec playwright test e2e/rojo-candado.spec.ts --project=movil` y se
borra. **No está en el repo** (rojo a propósito). `lock:sb-127-auth-token` sale de `storageKey` = `sb-<primera etiqueta del host>-auth-token`
con la URL local `127.0.0.1`.

```ts
import { expect, test } from '@playwright/test'
import {
  cleanupDealerVehicles,
  DEALER_VEHICLE_PREFIX,
  seedDealerVehicle,
} from './fixtures/db'

/**
 * Roja hoy: otro documento del mismo origen retiene el candado de auth de supabase-js
 * (navigator.locks, 'lock:sb-127-auth-token') y la lista del catálogo dealer, que espera ese
 * candado en getSession(), tarda lockAcquireTimeout (5 s) + el robo: el conteo de la línea 396
 * del spec no llega a 1 dentro de sus 5 s. Sin esa retención (control) pasa.
 */
const LIST = '/vehiculos?origen=dealer'
test.beforeEach(() => cleanupDealerVehicles())
test.afterAll(() => cleanupDealerVehicles())

async function lockName(page: import('@playwright/test').Page) {
  const q = await page.evaluate(
    async () => (await navigator.locks.query()).held?.map((l) => l.name) ?? [],
  )
  return q
}

test('control: sin otro documento reteniendo el candado, la lista llega en 5 s', async ({
  page,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} rojo`
  seedDealerVehicle({ title, priceUsd: 15000 })
  await page.goto(`${LIST}&estado=active`)
  await expect(
    page.getByTestId('dealer-vehicle-card').filter({ hasText: title }),
  ).toHaveCount(1)
})

test('ROJO: otra pestaña retiene el candado de auth; la lista tarda más de 5 s (como la línea 396)', async ({
  page,
  context,
}) => {
  const title = `${DEALER_VEHICLE_PREFIX} rojo`
  seedDealerVehicle({ title, priceUsd: 15000 })
  // Aprender el nombre real del candado desde una carga normal.
  await page.goto(`${LIST}&estado=active`)
  await expect(
    page.getByTestId('dealer-vehicle-card').filter({ hasText: title }),
  ).toHaveCount(1)
  const other = await context.newPage()
  await other.goto('/auth/login')
  const name = await other.evaluate(
    () =>
      new Promise<string>((resolve) => {
        // Retiene (sin soltar) el mismo candado que usa supabase-js en este origen.
        const n = 'lock:sb-127-auth-token'
        navigator.locks.request(
          n,
          { mode: 'exclusive' },
          () => new Promise(() => {}),
        )
        resolve(n)
      }),
  )
  const warns: string[] = []
  page.on('console', (m) => {
    if (/was not released/.test(m.text())) warns.push(m.text())
  })
  await page.goto(`${LIST}&estado=active`)
  await expect(
    page.getByTestId('dealer-vehicle-card').filter({ hasText: title }),
  ).toHaveCount(1) // 5 s por defecto, como el spec
  console.log('candado retenido:', name, '| avisos de robo:', warns.length)
})
```

### La medición (cuándo llega la lista y qué dice `navigator.locks`)

```ts
import { expect, test } from '@playwright/test'
import {
  cleanupDealerVehicles,
  DEALER_VEHICLE_PREFIX,
  seedDealerVehicle,
} from './fixtures/db'
const LIST = '/vehiculos?origen=dealer'
test.afterAll(() => cleanupDealerVehicles())
test('medida: cuánto tarda la lista con el candado retenido y qué avisa la consola', async ({
  page,
  context,
}) => {
  cleanupDealerVehicles()
  const title = `${DEALER_VEHICLE_PREFIX} medida`
  seedDealerVehicle({ title, priceUsd: 15000 })
  const other = await context.newPage()
  await other.goto('/auth/login')
  await other.evaluate(() => {
    navigator.locks.request(
      'lock:sb-127-auth-token',
      { mode: 'exclusive' },
      () => new Promise(() => {}),
    )
  })
  const warns: string[] = []
  page.on('console', (m) => {
    if (/Lock|released/.test(m.text())) warns.push(m.text().slice(0, 140))
  })
  const t0 = Date.now()
  await page.goto(`${LIST}&estado=active`)
  const card = page
    .getByTestId('dealer-vehicle-card')
    .filter({ hasText: title })
  for (let k = 0; k < 14; k++) {
    await page.waitForTimeout(1000)
    const n = await card.count()
    const locks = await page.evaluate(async () => {
      const q = await navigator.locks.query()
      return { held: q.held?.length, pending: q.pending?.length }
    })
    console.log(
      'MEDIDA t=' +
        (Date.now() - t0) +
        ' tarjetas=' +
        n +
        ' locks=' +
        JSON.stringify(locks) +
        ' avisos=' +
        warns.length,
    )
    if (n === 1) {
      break
    }
  }
  console.log('MEDIDA avisos:', JSON.stringify(warns))
})
```

Salida: `tarjetas=0 locks={"held":1,"pending":2} avisos=0` en cada segundo, de t=1,2 s a t=14,3 s.

## Cómo se reconstruyó (y cómo se hará la próxima vez)

Con el log de la corrida y el de Kong. La técnica y dónde quedan los rastros: sección de e2e de `CLAUDE.md`. Desde 2026-11-05 cada fallo
deja la traza, el `error-context.md`, la consola y el tramo de Kong en `e2e-fallos/<corrida>/<test>/`
(`e2e/reporters/failure-artifacts.ts`), así que la próxima falla de este caso trae la advertencia de consola que aquí se perdió.
