# Verificación del objetivo — "Asesor de logística", en caliente

Este documento responde **una sola pregunta**, y se corre a mano:

> **¿Un asesor con el rol "Asesor de logística" ve habilitados los controles de
> la ficha logística?**

Es el flujo que motiva todo el proyecto (§11 P1 del diseño: _"un asesor con
alias «Asesor de logística» que además cargue documentos y gastos
logísticos"_). Nunca se corrió en un navegador: la sesión de la UI lo validó
leyendo el código y lo dejó anotado como pendiente.

**Por qué no alcanza con haberlo leído.** Esa misma sesión arregló
`getEffectivePermissions()`, que pasaba **siempre** el rol base como
perspectiva. Con los tres roles del seed eso es inocuo (`X ∩ X = X`), pero con
el primer rol aditivo la intersección devuelve el **conjunto vacío** y el flujo
objetivo no funciona. Está medido en SQL, y es la razón de ser de este guion:

```
my_permissions()                              = {document.write, expense.write, read.all}
my_effective_permissions(NULL)                = {document.write, expense.write, read.all}   ← "sin simular", lo correcto
my_effective_permissions('advisor')           = {}                                          ← lo que se mandaba antes
```

El arreglo también se validó leyendo. El **paso 8** de este guion es el que lo
prueba en la aplicación real.

|                       |                                                                             |
| --------------------- | --------------------------------------------------------------------------- |
| **Tiempo estimado**   | 25–35 min el recorrido principal; +10 min el anexo de negativos             |
| **Qué hace falta**    | Docker corriendo, `pnpm`, dos navegadores (o uno normal + uno en incógnito) |
| **Qué NO hace falta** | Tocar SQL. Todo el recorrido pasa por la interfaz                           |

> **Nada de este guion pide que decidas.** Los nombres, las claves, el vehículo
> y el orden están fijados a propósito. Si algo no coincide con lo que dice acá,
> **eso es el hallazgo** — anotalo y seguí al criterio de fallo del paso.

---

## 0. Arranque desde cero

### 0.1 Levantar todo

```bash
cd <raíz del repo>
pnpm install
pnpm dlx supabase start        # aplica migraciones + seeds
pnpm dlx supabase db reset     # garantiza el estado canónico del seed
pnpm dlx supabase status       # anotá API URL y ANON_KEY
pnpm dev                       # http://localhost:3000
```

`supabase db reset` es lo que vuelve el guion repetible: reconstruye la base
desde `supabase/migrations/` + `supabase/seed/`, y todo lo que este documento
afirma sobre los datos (qué vehículo es de quién, cuántos permisos tiene cada
rol) se midió sobre ese estado.

### 0.2 Variables de entorno

El repo trae un `.env` ya apuntando a la base local. Confirmá estas tres
líneas antes de empezar:

```env
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54341
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<ANON_KEY de `supabase status`>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

`NEXT_PUBLIC_ENABLE_SW=false` en `.env` — dejalo así. Con el service worker
activo, una respuesta cacheada puede hacerte concluir que un permiso no llegó
cuando en realidad llegó.

### 0.3 Credenciales

El seed (`supabase/seed/01_base.sql`) crea **nueve cuentas, todas con la
contraseña `password123`**. Verificado contra GoTrue: las tres que usa este
guion devuelven `access_token`.

Las otras seis (`admin2@`, `asesor2@` … `asesor5@`, `bloqueado@`) existen para
cubrir casos borde —un segundo admin, un usuario bloqueado, uno inactivo— y no
participan de este guion.

| Correo                   | Rol base | Papel en este guion                                                                     |
| ------------------------ | -------- | --------------------------------------------------------------------------------------- |
| `owner@importadora.bo`   | Dueño    | **Crea el rol.** Es el único que puede: `rbac.role.write` está sembrada solo en `owner` |
| `admin@importadora.bo`   | Admin    | **Asigna el rol.** Tiene `rbac.user_role.write` pero **no** `rbac.role.write` (§11 P6)  |
| `asesor1@importadora.bo` | Asesor   | **El sujeto.** Miguel Torrez, dueño de una parte de los leads del seed                  |

No busques un enlace de "Crear cuenta" en `/auth/login`:
`app_settings.registration_open` viene en `false` y el alta no se dibuja. Es lo
esperado.

### 0.4 Dos sesiones a la vez

Usá **dos navegadores distintos** (o uno normal + uno en incógnito):

- **Ventana A** — `owner@importadora.bo`, y después `admin@importadora.bo`.
- **Ventana B** — `asesor1@importadora.bo`, abierta desde el principio.

Tener la ventana B abierta **antes** de asignar el rol es parte de la prueba:
el paso 7 mide exactamente qué hace falta para que esa sesión ya abierta vea
los permisos nuevos.

---

## 1. Qué claves componen "Asesor de logística"

**Tres**, y las tres salen del catálogo de la base — que es fijo por código
(§4.6). Fuente exacta:

- **`supabase/migrations/20260804190000_rbac_shadow_tables.sql`**, el `INSERT
INTO "public"."permissions"` (líneas ~295–355): es donde viven la `key`, el
  `name` que muestra la pantalla, la `description` y el `enforced_at`.
- **`src/types/database.ts`**, el tipo `PermissionKey`: la unión de las 11
  claves. Un `.has('logistcs.expense.write')` no compila.

| Clave                      | Nombre en pantalla                          | Por qué está                                                                            |
| -------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------- |
| `logistics.document.write` | **Gestionar documentos**                    | Es la que lee `canWriteDocuments` y dibuja el cargador de archivos del panel Documentos |
| `logistics.expense.write`  | **Registrar gastos**                        | Es la que lee `canWriteExpenses` y dibuja el botón "Registrar gasto"                    |
| `logistics.read.all`       | **Ver la logística de todos los vehículos** | Sin ella el recorrido **no se puede completar sobre un vehículo cualquiera**. Ver abajo |

### 🔴 Por qué `logistics.read.all` es obligatoria acá, y no es un capricho

El panel entero está detrás de un portón anterior a los permisos de escritura.
`src/app/(dashboard)/vehiculos/[id]/page.tsx` llama a
`getVehicleLogisticsData(id)`, que arranca así:

```text
const { data: access } = await supabase.rpc('can_access_vehicle_logistics', { p_vehicle_id: vehicleId })
if (access !== true) { return EMPTY }        // ⇒ hasAccess: false
```

y `can_access_vehicle_logistics()` concede acceso si —y solo si—

```
has_permission('logistics.read.all')
  OR el vehículo está vinculado a un lead al que el asesor accede
  OR el asesor creó el vehículo
```

Con `hasAccess = false`, `LogisticaTab` devuelve un `EmptyState` que dice
_"Sin acceso a la logística de este vehículo"_ y **los controles no se dibujan
nunca** — ni habilitados ni deshabilitados. Un guion que no incluyera
`logistics.read.all` y te mandara a un vehículo ajeno te haría concluir que el
rol no funciona, cuando lo que falló es otra cosa.

Las dos claves de escritura **sí** alcanzan si el asesor abre un vehículo
**propio**. Eso está en el [anexo B](#anexo-b--variantes-opcionales) como
variante, no en el recorrido principal, porque obliga a mirar de qué vehículo
se trata en cada paso.

> Lo que **no** hace falta y por eso no está: `logistics.margin.read`
> (agregaría la tarjeta de margen y no es lo que se está verificando),
> `logistics.shipment.write`, `logistics.customs.write`,
> `logistics.catalog.write` y `logistics.state_config.write`.

---

## 2. El recorrido

Cada paso: **dónde**, **qué hacer**, **qué tenés que ver**, **criterio de
fallo**.

---

### Paso 1 · El dueño entra y llega a la pantalla de roles

**Ventana A** · `http://localhost:3000/auth/login` → `owner@importadora.bo` /
`password123`.

Después: barra lateral → sección **Administración** → **Roles y permisos**.
La URL destino es **`/configuracion/roles`**.

**Qué tenés que ver**

- El item de nav **existe**. Se filtra por la clave `rbac.role.read`
  (`src/lib/layout/nav.ts`), no por el rol.
- Arriba del switcher de perspectiva en la barra lateral dice **"Dueño"**.
- La cabecera: kicker "Configuración", título **"Roles y permisos"**.
- Un aviso en rojo: **"Solo una persona puede administrar permisos."** Es
  correcto y esperado — en el seed solo el dueño tiene las dos claves `rbac.*`.

**❌ Criterio de fallo**

| Síntoma                                                    | Qué mirar primero                                                                                                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No aparece "Roles y permisos" en el nav                    | El switcher de perspectiva. Si dice "Admin" o "Asesor", **estás simulando**: los efectivos se intersectan y `rbac.role.read` desaparece. Cicleá hasta "Dueño" |
| Entrás a `/configuracion/roles` y te rebota a `/dashboard` | Lo mismo. La página repite el gate con `getEffectivePermissions()` antes de renderizar                                                                        |

> **Este es el primer lugar donde la perspectiva puede morderte.** La cookie
> `perspective` dura un año. Si alguien la dejó en "asesor" en una corrida
> anterior, la pantalla no existe para vos y no hay ningún mensaje que lo diga.

---

### Paso 2 · La grilla de dos columnas

**Ventana A** · `/configuracion/roles`, sin tocar nada.

**Qué tenés que ver**

- En pantalla ancha (≥ 1024 px), **dos columnas**: izquierda **"Roles"**
  (ancho tope 26 rem), derecha **"Permisos del rol"** ocupando el resto.
  La regla es `lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]`.
- La izquierda lista **tres roles**, ordenados por `sort_order` descendente:
  **Dueño** (30), **Admin** (20), **Asesor** (10). Cada uno con su insignia, la
  etiqueta **"Sistema"**, y debajo `key · N permiso(s) · N usuario(s)`:

  | Rol    | permisos | usuarios |
  | ------ | -------: | -------: |
  | Dueño  |       11 |        1 |
  | Admin  |        8 |        1 |
  | Asesor |        0 |        4 |

- **"Dueño" viene preseleccionado** (borde cobre): el estado inicial es
  `roles[0]`.
- La derecha muestra la matriz del rol Dueño: dos bloques desplegables,
  **"Logística" (8 de 8)** y **"Roles y permisos" (3 de 3)**.
- Arriba de la matriz, la nota gris: _"El catálogo de permisos **no se edita
  desde acá**…"_.
- A la derecha del nombre del rol: **"Sin cambios pendientes"**.

**Achicá la ventana por debajo de 1024 px**: las dos columnas tienen que
apilarse, la lista arriba y la matriz abajo, sin scroll horizontal.

**❌ Criterio de fallo**

| Síntoma                                                  | Qué mirar primero                                                                   |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Las dos columnas se ven pegadas o la derecha se desborda | Los `minmax(0, …)` de la grilla — son lo que evita que el contenido fuerce el ancho |
| Aparece scroll horizontal en la página                   | Lo mismo, y las tablas del `<details>` de `enforced_at`                             |
| Los contadores no dan (p. ej. Asesor con permisos)       | Corré `pnpm dlx supabase db reset`: la base no está en el estado del seed           |

---

### Paso 3 · El modal de alta, con la matriz completa y su scroll

**Ventana A** · botón **"Nuevo rol"** (arriba de la lista, a la derecha).

**Qué tenés que ver antes de escribir nada**

- Un modal titulado **"Nuevo rol"**, ancho `max-w-4xl` (`size="xl"`).
- El modal **no puede pasar del alto de la ventana**: su tope es
  `calc(100dvh - 2rem)`.
- **El scroll es interno del modal, no de la página**: la rueda dentro del
  modal mueve su cuerpo y la página de atrás no se corre.
- Contenido, en orden: "Nombre visible \*", "Clave", "Descripción", "Orden",
  "Color de la insignia", "Basado en", y al final **"Permisos del rol nuevo"**
  con la matriz **completa** (los 11 permisos en sus dos módulos).
- Para ver el botón **"Crear rol"** hay que **scrollear** — la matriz completa
  no entra junto con los metadatos en una ventana de laptop. Que haya que
  scrollear es lo correcto; que el botón quede **inalcanzable** no.

**Cargá esto, exactamente:**

| Campo                | Valor                                                       |
| -------------------- | ----------------------------------------------------------- |
| Nombre visible       | `Asesor de logística`                                       |
| Clave                | _(dejala como se autocompletó)_ → **`asesor_de_logistica`** |
| Descripción          | `Asesor que además carga documentos y gastos logísticos.`   |
| Orden                | `15`                                                        |
| Color de la insignia | activá el interruptor y elegí cualquiera                    |
| Basado en            | **Sin plantilla (empezar vacío)**                           |

La clave se deriva del nombre (`roleKeyFromName`): minúsculas, sin acentos,
separadas por `_`. **Tiene que salir `asesor_de_logistica`.** Si escribís el
nombre y la clave no cambia, es porque tocaste el campo antes — borralo y
reescribí el nombre.

**En la matriz del modal, marcá los tres interruptores:**

- Logística → **Gestionar documentos**
- Logística → **Registrar gastos**
- Logística → **Ver la logística de todos los vehículos**

El contador del bloque "Logística" tiene que pasar a **"3 de 8"**.

Cerrá con **"Crear rol"**.

**❌ Criterio de fallo**

| Síntoma                                      | Qué mirar primero                                                                                                 |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| El botón "Crear rol" queda fuera de alcance  | El `overflow-y-auto` del cuerpo del `Modal` — es lo único que hace scrollear el contenido                         |
| Scrollea la página de atrás en vez del modal | Ídem, más el `overflow-hidden` del contenedor                                                                     |
| La clave no se autocompleta                  | `keyTouched`: una vez que escribís en "Clave", deja de seguir al nombre. Es a propósito                           |
| Error al crear                               | Leelo entero. Si dice _"No podés otorgar un permiso que vos no tenés"_, no estás como dueño (mirá la perspectiva) |

---

### Paso 4 · Que el refresco sea real

Esto es lo que la sesión de la UI no pudo comprobar sin ejecutar: que
`router.refresh()` (cliente) + `revalidatePath('/configuracion/roles')`
(servidor) devuelvan datos nuevos.

**Ventana A**, **sin recargar la página** (nada de F5):

**Qué tenés que ver, inmediatamente después de cerrar el modal**

1. **"Asesor de logística" aparece en la lista de la izquierda**, arriba de
   todo — orden 15 sobre… no: `sort_order` desc pone Dueño (30), Admin (20),
   **Asesor de logística (15)**, Asesor (10). Tiene que quedar **tercero**.
2. Su renglón dice `asesor_de_logistica · 3 permiso(s) · 0 usuario(s)`.
3. Su insignia usa el color que elegiste.
4. **No** tiene la etiqueta "Sistema".
5. **No** tiene la etiqueta "Solo lectura" — el dueño lo domina.
6. **Queda seleccionado solo**: el borde cobre pasa a él y la matriz de la
   derecha muestra sus 3 claves marcadas, **"Logística: 3 de 8"**.
7. Los botones **"Editar"** y **"Borrar"** de su renglón están **habilitados**
   (no es de sistema y no tiene usuarios).

**Ahora probá el guardado explícito de la matriz.** Con "Asesor de logística"
seleccionado, marcá y desmarcá **Ver márgenes**:

- Al marcar: el renglón se tiñe de cobre, aparece la píldora **"Sin guardar"**,
  el contador arriba dice **"1 cambio(s) sin guardar"** y se habilitan
  **"Descartar"** y **"Guardar cambios (1)"**.
- Tocá **"Descartar"**: vuelve a **"Sin cambios pendientes"** y los botones se
  apagan.

**❌ Criterio de fallo**

| Síntoma                                                    | Qué mirar primero                                                                                                                 |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| El rol nuevo no aparece hasta que recargás                 | El `router.refresh()` de `RolesAdmin.onSubmit` y el `revalidatePath` de `createRole` — **este es el hallazgo que el guion busca** |
| Aparece pero con `0 permiso(s)`                            | La matriz del modal no mandó las claves: `permissionKeys: [...checked]`                                                           |
| Aparece pero no queda seleccionado                         | El `setSelectedId(res.roleId)` del `onSubmit`                                                                                     |
| Un cambio de la matriz se guarda solo, sin tocar "Guardar" | Sería un bug: el guardado es explícito a propósito                                                                                |

---

### Paso 5 · El admin asigna el rol (y el salto de las píldoras)

**Ventana A** · cerrá sesión y entrá como **`admin@importadora.bo`**.

Se cambia de usuario a propósito: en producción quien reparte roles es el
admin, y es la población que `set_user_role()` habilitaba antes de retirarse.
El admin **no** puede crear roles (no tiene `rbac.role.write`) pero **sí**
asignarlos.

Barra lateral → **Administración → Usuarios** (`/usuarios`).

**Qué tenés que ver antes de tocar**

- El subtítulo: _"Gestiona los roles y accesos del equipo. El rol base
  reemplaza al anterior; los roles adicionales se suman."_
- El aviso rojo de un solo administrador de permisos.
- **"Roles y permisos" NO está en el nav.** El admin no tiene
  `rbac.role.read`. Es correcto.
- En la fila de **Miguel Torrez** (`asesor1@importadora.bo`), a la derecha: un
  `<select>` de rol base que dice **"Asesor"**, y otro que dice
  **"+ Rol adicional…"**.

**Hacé:** en el `<select>` **"+ Rol adicional…"** de Miguel Torrez, elegí
**"Asesor de logística"**.

**Qué tenés que ver**

1. **No hay confirmación**: agregar un rol aditivo es directo (solo confirman
   _cambiar el rol base_ y _quitar_ un rol). Aparece un spinner breve.
2. **Sin recargar**, aparece una **píldora "Asesor de logística"** con el color
   que elegiste y una **×** para quitarla.
3. **El salto de las píldoras** — miralo con atención: la fila es
   `flex flex-wrap items-center justify-end gap-2`. Al entrar la píldora, el
   bloque de la derecha se ensancha. Tiene que **acomodarse dentro de la fila o
   pasar a una segunda línea de forma limpia**: sin superponerse con el nombre
   ni con el botón "Bloquear", y sin empujar la fila fuera de la tarjeta.
4. El `<select>` de rol base **sigue diciendo "Asesor"**: el rol aditivo no lo
   toca.
5. **"Asesor de logística" ya no aparece** en el `+ Rol adicional…` de Miguel
   (sí en el de las demás personas).

**❌ Criterio de fallo**

| Síntoma                                         | Qué mirar primero                                                                                                                                                |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hay que recargar para ver la píldora            | El `router.refresh()` de `UserRolesEditor.run()` y el `revalidatePath('/usuarios')` de `grantRole`                                                               |
| La píldora se superpone o rompe la fila         | El `flex-wrap` de `UserRolesEditor` y el de `UserRow`                                                                                                            |
| Error _"No podés asignar el rol…"_              | El admin no domina el rol. Con estas 3 claves lo domina (las 3 están entre las 8 del admin) — si sale, mirá qué claves quedaron guardadas de verdad en el paso 4 |
| El rol aparece en el `<select>` de **rol base** | 🔴 Es un fallo: un rol aditivo nunca puede ser primario. Ver [N3](#anexo-a--negativos)                                                                           |

---

### Paso 6 · El contador de usuarios cierra

**Ventana A** · volvé a entrar como **`owner@importadora.bo`** y andá a
`/configuracion/roles`.

**Qué tenés que ver**

- El renglón de "Asesor de logística" ahora dice
  `asesor_de_logistica · 3 permiso(s) · **1 usuario(s)**`.
- Su botón **"Borrar"** está **deshabilitado**, y al pasar el mouse el título
  dice: _"El rol está asignado a 1 persona(s): quitáselo a todas antes de
  borrarlo."_

**❌ Criterio de fallo** — si sigue diciendo `0 usuario(s)`, el `revalidatePath`
de `/usuarios` no alcanza a esta ruta y la lectura viene de caché. Recargá con
F5: si ahí sí cambia, el hallazgo es que la invalidación no cruza de pantalla.

---

### Paso 7 · 🔴 EL PUNTO CRÍTICO — qué necesita la sesión del asesor

**Este es el paso que más fácil te hace concluir mal.** Leelo entero antes de
hacer nada.

**La respuesta corta: el asesor NO tiene que volver a entrar.** No hace falta
cerrar sesión ni volver a loguearse. Los permisos **no viajan en el JWT** —
§5.3 del diseño descartó explícitamente el custom access token hook, y
`supabase/config.toml` no tiene ningún hook configurado. Se resuelven en el
servidor, en cada request, con `my_effective_permissions()`.

**Lo que SÍ hace falta: recargar la página.** Y hay dos motivos distintos, los
dos del lado del cliente:

1. El **Router Cache** de Next.js puede tener ya renderizado el payload de la
   ficha del vehículo.
2. El layout compartido `(dashboard)/layout.tsx` —que dibuja la barra lateral,
   la insignia del rol y el switcher de perspectiva— **no se vuelve a renderizar
   en una navegación de cliente** dentro del mismo segmento. La insignia se
   quedaría vieja aunque los permisos ya estuvieran vigentes.

**Hacé, en la ventana B (la sesión de Miguel Torrez que dejaste abierta):**

1. **Sin recargar**, navegá a `/vehiculos` y abrí un vehículo. Anotá qué ves en
   la pestaña Logística. _(Esto es diagnóstico, no el veredicto.)_
2. **Ahora sí: recargá con `Ctrl+Shift+R`** (recarga forzada).

**Qué tenés que ver después de la recarga**

- En la barra lateral, la **insignia del rol pasó de "Asesor" a "Asesor de
  logística"**, con el color que elegiste. Es `getDisplayRole()`: con multi-rol
  muestra el rol aditivo de mayor `sort_order`.
- **Apareció el switcher de perspectiva**, que antes no estaba. Es un botón
  que cicla, y ahora dice **"Asesor"**. Antes tenía una sola opción y por eso
  no se dibujaba (`allowed.length <= 1`).

**❌ Criterio de fallo — y cómo distinguir los dos casos**

| Síntoma                                     | Qué significa                                                                                                                                                                                                                                                                                  |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Con una recarga simple ya se ve todo        | Perfecto, y es lo esperado                                                                                                                                                                                                                                                                     |
| Hace falta `Ctrl+Shift+R` y no alcanza F5   | Anotalo: es el Router Cache. No invalida el resultado del guion, pero es una fricción real para el usuario final                                                                                                                                                                               |
| **Hay que cerrar sesión y volver a entrar** | 🔴 **Anotalo con esas palabras.** Contradice el diseño: significa que algo quedó pegado a la sesión y no se resuelve por request. Mirá si `.env` no habilita el service worker y si el navegador no tiene un SW registrado de una corrida vieja (`Application → Service Workers → Unregister`) |
| No cambió nada, ni la insignia              | Antes de culpar al frontend: volvé a `/configuracion/roles` como dueño y confirmá que el rol quedó con sus 3 claves y con 1 usuario                                                                                                                                                            |

---

### Paso 8 · **La respuesta**: los controles de la ficha logística

**Ventana B** (Miguel Torrez, ya recargada) ·
`http://localhost:3000/vehiculos` → abrí **`LOT-2024-006` — Toyota Hilux SR5
2024**.

> **El vehículo está elegido a propósito: lo creó el `admin`, no Miguel, y no
> tiene lead vinculado.** Es decir que el único motivo por el que Miguel puede
> ver su logística es `logistics.read.all` — la clave que le acabás de dar.
> Medido: `can_access_vehicle_logistics(LOT-2024-006)` como asesor1 con el rol
> devuelve `true`.

Entrá a la pestaña **"Logística"** (ícono de camión).

**✅ Qué tenés que ver — esto ES la respuesta**

| #   | Control                                                                                                                                     | Estado esperado                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 1   | El `EmptyState` "Sin acceso a la logística de este vehículo"                                                                                | **NO aparece**                                                                                                          |
| 2   | El timeline de estados del vehículo                                                                                                         | aparece                                                                                                                 |
| 3   | Tarjeta **"Documentos"**                                                                                                                    | aparece                                                                                                                 |
| 4   | Debajo de Documentos, sobre una línea divisoria: campo **"Tipo de documento"** con un `<select>` (10 opciones) **+ un selector de archivo** | **aparece y está habilitado** ← `logistics.document.write`                                                              |
| 5   | Tarjeta **"Gastos"**                                                                                                                        | aparece                                                                                                                 |
| 6   | A la derecha del título "Gastos", el botón **"＋ Registrar gasto"**                                                                         | **aparece y está habilitado** ← `logistics.expense.write`                                                               |
| 7   | Tarjeta de **margen**                                                                                                                       | **NO aparece** — no le diste `logistics.margin.read`, y es la prueba de que el rol otorga _exactamente_ lo que marcaste |

**Probá que además funcionan** (no solo que se dibujan):

- Tocá **"Registrar gasto"**: se abre el modal de alta de gasto. Cargá uno
  cualquiera y guardá. Tiene que aparecer en la tabla **sin recargar**, con el
  total actualizado.
- En Documentos, elegí un tipo y subí cualquier PDF o imagen. Tiene que
  aparecer en la tabla con estado, y con la columna de acciones a la derecha
  (esa columna solo se dibuja con `canWrite`).

**❌ Criterio de fallo**

| Síntoma                                                        | Qué mirar primero                                                                                                                                                                                                                           |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **"Sin acceso a la logística de este vehículo"**               | `logistics.read.all` no quedó en el rol. Volvé al paso 4 y verificá que dice `3 permiso(s)`. Es el fallo más probable de todo el guion                                                                                                      |
| Se ven las tablas pero **no** el cargador ni "Registrar gasto" | Llegó `hasAccess` pero no las claves de escritura. 🔴 **Sospechá de la perspectiva antes que de nada**: es exactamente el síntoma del bug que arregló la sesión de la UI (intersección contra el rol base = conjunto vacío). Andá al paso 9 |
| Aparece la tarjeta de margen                                   | El rol tiene más claves de las que pediste                                                                                                                                                                                                  |
| El gasto se guarda pero no aparece hasta recargar              | El `router.refresh()` de `ExpensesPanel`                                                                                                                                                                                                    |
| La subida de archivo falla con error de Storage                | Es otra capa (políticas del bucket `vehicle-files`), no el RBAC. Anotalo aparte                                                                                                                                                             |

---

### Paso 9 · 🔴 El arreglo de `getEffectivePermissions()`, probado en la aplicación

Este paso existe **solo** para verificar el arreglo que la sesión de la UI hizo
y validó leyendo. Es corto y es el más valioso del guion.

**Ventana B** · en la barra lateral, el **switcher de perspectiva** (el botón
con la flecha circular que dice **"Asesor"**).

El asesor tiene ahora **dos perspectivas** que domina: `advisor` (su rol base) y
`asesor_de_logistica`. El botón cicla entre las dos.

**Hacé, quedándote en la ficha de `LOT-2024-006`, pestaña Logística:**

1. **Posición "Asesor"** (la actual, sin cookie o con la cookie en su propio rol
   base) → **los controles de los puntos 4 y 6 del paso 8 tienen que estar
   presentes.**
2. Tocá el switcher → pasa a **"Asesor de logística"** → **los controles siguen
   presentes.**
3. Tocá otra vez → vuelve a **"Asesor"** → **los controles TIENEN que seguir
   presentes.**

**Por qué esto prueba el arreglo.** El paso 3 es el que importa: ahí la cookie
`perspective` vale `advisor`, igual al rol base. La regla nueva es que _simular
el propio rol base no es simular_: `simulating = false` y
`getEffectivePermissions()` manda `p_perspective_role = NULL`. Medido en SQL:

```
my_effective_permissions(NULL)      = {document.write, expense.write, read.all}
my_effective_permissions('advisor') = {}
```

Antes del arreglo se mandaba siempre el rol base, o sea la segunda línea: **los
controles desaparecían** y no había ninguna señal de por qué.

**❌ Criterio de fallo**

| Síntoma                                                        | Qué significa                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| En el paso 3 (vuelta a "Asesor") **desaparecen los controles** | 🔴 **El arreglo se revirtió o no está.** Mirá `getEffectivePermissions()` en `src/features/auth/lib/permissions.ts`: tiene que mandar `{}` (sin `p_perspective_role`) cuando `simulating` es `false`; y `getPerspective()` en `src/lib/layout/perspective.ts` tiene que calcular `simulating = role !== realRole` |
| El switcher no aparece                                         | El rol no quedó asignado, o `is_selectable` da `false`. Un asesor con el rol asignado lo domina por definición                                                                                                                                                                                                    |
| Se ve la ficha logística **con más** permisos al simular       | Sería grave y no debería poder pasar: la intersección se calcula en SQL y solo puede restringir (§6.3)                                                                                                                                                                                                            |

---

## Anexo A — Negativos

**Qué NO tiene que pasar.** Todo esto se corre con el rol ya asignado.

### N1 · El asesor no ve ninguna pantalla de administración de roles

**Ventana B**, como Miguel Torrez:

| Comprobación                                               | Esperado                                                                                                   |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| El nav no tiene la sección **Administración**              | ✅ `/actividad` y `/usuarios` están limitados a `admin`/`owner`; `/configuracion/roles` a `rbac.role.read` |
| Escribí `http://localhost:3000/configuracion/roles` a mano | **Redirige a `/dashboard`**                                                                                |
| Escribí `http://localhost:3000/usuarios` a mano            | **Redirige a `/dashboard`**                                                                                |
| El dashboard no muestra el panel de configuración          | ✅ Solo se monta en la vista de admin                                                                      |

❌ Si alguna de esas dos URLs **renderiza**, parás todo: el gate de la página no
está corriendo.

### N2 · No hay ninguna vía de crear un permiso desde la interfaz

Recorré, como dueño, `/configuracion/roles` y el modal "Nuevo rol":

- **No existe** ningún botón "Nuevo permiso", "Agregar clave" ni equivalente.
- La única forma de que un permiso exista es que esté en el catálogo.
- La nota gris arriba de la matriz explica que **es una decisión**, no una
  funcionalidad faltante.
- Desplegá el `<details>` **"Dónde se aplica"** de cualquier permiso: muestra la
  clave en monoespaciada y el `enforced_at`. Mirá el de `rbac.role.read`: dice
  que **todavía no tiene punto de enforcement**. Que la pantalla lo admita es
  parte de lo que la vuelve honesta.

❌ Si aparece cualquier control que dé de alta una clave, es un fallo de diseño
(§4.6): un permiso creado desde la UI es indistinguible de uno real y no
protege nada.

### N3 · Un rol aditivo no aparece en el selector de rol base

**Ventana A**, como admin, en `/usuarios`:

- Abrí el `<select>` de **rol base** de cualquier persona.
- Tiene que ofrecer **exactamente tres opciones**: "Asesor", "Admin", "Dueño".
- **"Asesor de logística" NO puede estar ahí.** El selector se arma con
  `roles.filter(r => r.isSystem)`.

❌ Si está, es un fallo real: mientras `profiles.role` siga siendo el enum, un
rol aditivo no puede ser primario, y el índice único parcial de rol primario
rechazaría la escritura en la base — el usuario vería un error críptico.

### N4 · El rol base reemplaza; el aditivo sobrevive

**Ventana A**, como admin, en `/usuarios`, sobre **Miguel Torrez**:

1. Cambiá su rol base de "Asesor" a **"Admin"**.
2. Tiene que salir una **confirmación** que dice, textualmente, que el rol base
   **REEMPLAZA** al anterior, y además: _"Conserva sus roles adicionales: Asesor
   de logística."_
3. Aceptá. La píldora **"Asesor de logística" sigue ahí**.
4. **Devolvelo a "Asesor"** (misma confirmación). La píldora **sigue ahí**.

❌ Si la píldora desaparece al cambiar el rol base, el sincronizador está
borrando roles aditivos y no solo los de sistema.

> Este negativo es la contracara del bug de retención que encontró la Fase 1.
> Dejá a Miguel en **Asesor** antes de seguir.

### N5 · Un admin no puede marcar permisos que no tiene, y ve el motivo

> **Desactualizado desde 2026-09-12.** Este recorrido usaba
> `logistics.state_config.write` como la clave que "el Dueño tiene y el admin
> no" para demostrar la dominancia. Desde
> `20260912110000_admin_vehicle_state_config_write.sql`
> (docs/DECISIONES.md, "Admin administra `/configuracion/flujos` igual que el
> dueño") el admin **también** tiene esa clave — hoy owner y admin coinciden en
> las 9 claves `logistics.*`, y las únicas dos que el Dueño conserva en
> exclusiva son `rbac.role.read` y `rbac.role.write` (verificado contra el
> seed: `role_permissions` por `role.key`). Son, además, las dos claves que el
> propio paso de **Preparación** de abajo le otorga al admin para que pueda
> siquiera ver `/configuracion/roles` — con la escritura actual, al terminar
> la preparación el admin queda con el mismo conjunto de claves que el Dueño,
> y la fila "Dueño" deja de mostrar "Solo lectura". El recorrido necesita
> rediseñarse (otra preparación que no entregue las dos claves que distinguen
> al Dueño, u otra clave de ejemplo) antes de volver a usarse — no se
> reescribió acá porque hacerlo sin repetir el recorrido contra la UI real
> sería inventar pasos sin validar.

**Necesita dos pasos de preparación**, porque con el seed el admin **ni siquiera
ve** la pantalla de roles (le falta `rbac.role.read`). Sin la preparación, este
negativo no se puede observar.

**Preparación** — Ventana A, como **dueño**, en `/configuracion/roles`:

1. **"Nuevo rol"** → Nombre `Supervisor de permisos` (clave
   `supervisor_de_permisos`), Orden `25`, sin plantilla. Marcá **solo** dos
   claves del módulo "Roles y permisos": **Ver roles y permisos**
   (`rbac.role.read`) y **Administrar roles** (`rbac.role.write`). → "Crear rol".
2. Andá a `/usuarios` y asignale ese rol aditivo a **Laura Quispe**
   (`admin@importadora.bo`) desde su `+ Rol adicional…`.

**La comprobación** — entrá como `admin@importadora.bo` y andá a
`/configuracion/roles`:

| Qué mirar                                                                                                                                     | Esperado                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| El nav ahora **sí** muestra "Roles y permisos"                                                                                                | ✅ La clave habilita la pantalla sin tocar código                                                                                                |
| El renglón del rol **Dueño**                                                                                                                  | Lleva la etiqueta **"Solo lectura"** con un candado. El admin no lo domina: el Dueño tiene `logistics.state_config.write`, que el admin no tiene |
| Sus botones "Editar" y "Borrar"                                                                                                               | **Deshabilitados**, con el motivo en el `title`                                                                                                  |
| Seleccioná el rol **Dueño** y mirá la matriz                                                                                                  | **Todos** los interruptores deshabilitados, cada uno con el texto: _"No podés modificar «Dueño»: incluye permisos que vos no tenés…"_            |
| Seleccioná **"Asesor de logística"** (que sí domina) y mirá el permiso **"Configurar requisitos de estado"** (`logistics.state_config.write`) | **Deshabilitado**, con un candado y el texto exacto: **"No podés otorgar un permiso que vos no tenés."** ← esto es el negativo pedido            |
| Los otros permisos de Logística en ese mismo rol                                                                                              | **Habilitados** — la regla no es más estricta de lo que dice                                                                                     |

❌ Si el admin puede marcar `logistics.state_config.write`, la UI no está
anticipando la dominancia. **No es una brecha** —la RPC lo rechaza igual con
`42501`— pero es exactamente la mala experiencia que la pantalla existe para
evitar.

**Deshacé la preparación**: como dueño, quitale el rol "Supervisor de permisos"
a Laura Quispe en `/usuarios`, y borrá el rol en `/configuracion/roles`.

### N6 · Los tres candados del rol Dueño

**Ventana A**, como dueño, en `/configuracion/roles`, seleccioná **Dueño**:

- Los tres interruptores del módulo "Roles y permisos" (**Ver roles y
  permisos**, **Administrar roles**, **Asignar roles a usuarios**) están
  **deshabilitados**, con el motivo: _"El rol Dueño no puede quedarse sin esta
  clave…"_. Ni el dueño puede quitárselos (§9.1).
- El botón **"Borrar"** de los tres roles de sistema está deshabilitado, con el
  motivo sobre los fan-outs de notificación.
- Abrí **"Editar"** en el rol Dueño: el campo **"Clave"** está deshabilitado y
  el interruptor de color también, cada uno con su motivo.

---

## Anexo B — Variantes opcionales

**No hacen falta para responder la pregunta.** Están acá porque son las dos
preguntas que el recorrido principal deja abiertas.

### B1 · Sin `logistics.read.all` — el alcance por vehículo

Como dueño, en `/configuracion/roles`, seleccioná "Asesor de logística",
**desmarcá "Ver la logística de todos los vehículos"** y **"Guardar cambios
(1)"**.

Como Miguel Torrez, **recargá** y comparé dos vehículos:

| Vehículo                                   | Quién lo creó | Esperado                                                                                              |
| ------------------------------------------ | ------------- | ----------------------------------------------------------------------------------------------------- |
| **`LOT-2024-001` — Toyota RAV4 XLE 2022**  | Miguel Torrez | ✅ La pestaña Logística funciona **igual que en el paso 8**: cargador y "Registrar gasto" habilitados |
| **`LOT-2024-006` — Toyota Hilux SR5 2024** | el admin      | ❌ **"Sin acceso a la logística de este vehículo"**                                                   |

Eso es el comportamiento correcto y es lo que hace obligatoria la clave en el
recorrido principal. **Volvé a marcarla** al terminar.

### B2 · Qué ve el asesor en `/logistica`

El item **Logística** del nav no tiene restricción de rol ni de permiso, así
que Miguel siempre lo vio. Con `logistics.read.all` ve más filas que antes.
Está fuera del alcance de esta verificación y no tiene criterio de fallo acá;
se anota para que no te sorprenda.

---

## Cómo dejar el entorno como estaba

**La forma corta y segura**, que devuelve la base al estado exacto del seed:

```bash
pnpm dlx supabase db reset
```

Después, en cada navegador abierto: **cerrá sesión** y **borrá la cookie
`perspective`** (DevTools → Application → Cookies → `localhost:3000`). Es la
que dura un año y la que te va a hacer perder media hora la próxima vez.

**Si preferís deshacerlo a mano por la interfaz**, en este orden:

1. `/usuarios` como admin o dueño → quitá la píldora "Asesor de logística" de
   **Miguel Torrez** (la **×**; pide confirmación).
2. `/usuarios` → quitá "Supervisor de permisos" de **Laura Quispe**, si hiciste
   el [N5](#n5--un-admin-no-puede-marcar-permisos-que-no-tiene-y-ve-el-motivo).
3. `/configuracion/roles` como dueño → **"Borrar"** en "Asesor de logística" y
   en "Supervisor de permisos". Recién ahora se puede: con usuarios asignados
   el botón está cerrado.
4. Verificá que Miguel Torrez quedó con rol base **Asesor** y sin píldoras.
5. Si subiste un documento o cargaste un gasto en el paso 8, borralos desde la
   misma ficha.

**Comprobación final, cualquiera de los dos caminos:** `/configuracion/roles`
tiene que volver a mostrar **exactamente tres roles**, los tres con la etiqueta
"Sistema", con 11 / 8 / 0 permisos y 1 / 1 / 4 usuarios.

Y si querés la garantía dura de que no quedó nada:

```bash
./scripts/rbac-smoke.sh --check     # tiene que decir "idéntico al baseline"
```

---

## Qué NO cubre este guion

Para que nadie le pida más de lo que responde:

- **No es una prueba de seguridad.** Todo lo que verifica es lo que la interfaz
  **muestra**. Los candados reales son las políticas RLS y las seis RPC del
  RBAC, y están medidos aparte: el baseline (`baseline.csv`,
  `baseline-policies.sql`) y las pruebas por HTTP con JWT firmado documentadas
  en [README.md](README.md).
- **No verifica la escritura contra la base más allá de un gasto y un
  documento.** Si el objetivo es probar los límites, eso va por HTTP, no por el
  navegador.
- **No cubre las Fases 4–7** (diferidas): las ~90 políticas que todavía comparan
  el enum siguen ahí, así que un rol aditivo **suma** capacidades pero no puede
  **restar** ninguna de las del rol base.
- **No cubre `logistics.margin.read`, `shipment.write`, `customs.write`,
  `catalog.write` ni `state_config.write`.** Se pueden verificar con el mismo
  método: agregá la clave al rol y mirá qué control aparece —
  `src/features/logistica/queries/logistics-permissions.ts` es el mapa de clave
  → booleano → componente.
