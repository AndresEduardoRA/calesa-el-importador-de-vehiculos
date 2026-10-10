# Auth

## Propósito

Infraestructura de autenticación/autorización base: quién es el usuario
actual, si está bloqueado, qué **permisos** tiene y qué **roles** ocupa.
Es la feature más consumida de todo el proyecto — prácticamente cada página y
cada `actions.ts` de `src/app/(dashboard)/**` empieza con
`requireProfile()`/`requireRole()`.

Desde la **Fase 3 del RBAC** (`docs/rbac/00-diseno-rbac.md`) es además **la
única puerta del frontend para resolver permisos**: `getEffectivePermissions()`.

## Estructura de carpetas

```
auth/
├── lib/
│   ├── auth.ts                   # getCurrentProfile, requireProfile, requireRole
│   ├── permissions.ts            # getEffectivePermissions — LA puerta de permisos
│   ├── roles.ts                  # getRoleContext, getDisplayRole
│   └── role-subjects.ts          # getRoleSubjects — «qué roles tengo», real + perspectiva
└── components/
    └── panel-form.tsx            # AdvisorLoginForm: único formulario de login
```

> Los cuatro archivos de `lib/` hacen I/O, a contramano de la convención general
> (`lib/` = helpers puros). Es deliberado y precede a esta fase: esta feature
> **es** su propia capa de lectura, no tiene dominio que separar en `queries/`,
> y partirla en dos carpetas por un archivo de cada lado sería peor.

## Flujo de datos

`lib/auth.ts` no tiene `actions/`/`queries/` propios porque es en sí mismo la
capa de lectura: `getCurrentProfile()` (envuelto en `cache()` de React, para
que varios Server Components de una misma request no dupliquen el
round-trip) lee la identidad con `auth.getClaims()` (JWT verificado en local
contra el JWKS cacheado, sin GET a `/auth/v1/user`; ver
`src/lib/supabase/claims.ts`) + la fila de `profiles`. `requireProfile()`
redirige a `/auth/login` si no hay sesión, o a `/bloqueado` si
`profile.is_blocked`. `requireRole(...roles)` además redirige a `/dashboard`
si el rol no está permitido.

Rutas que usan esta feature (fuera de `src/features/`, no se tocan):

- `src/app/(auth)/auth/login/page.tsx` — si ya hay sesión, redirige a
  `/dashboard`; si no, renderiza `AdvisorLoginForm`.
- `src/app/auth/callback/route.ts` — intercambia el `code` de OAuth/magic
  link por una sesión (`exchangeCodeForSession`).
- `src/app/auth/signout/route.ts` — cierra sesión y redirige a login.
- `src/app/bloqueado/page.tsx` — destino de `requireProfile()` cuando
  `is_blocked`.

## Permisos: una sola puerta

`getEffectivePermissions()` (`lib/permissions.ts`) devuelve un
`ReadonlySet<PermissionKey>` con los permisos del usuario **ya intersectados
con la perspectiva activa**:

```ts
const can = await getEffectivePermissions()
if (can.has('logistics.expense.write')) { … }
```

Tres cosas que hay que saber antes de tocarla:

1. **La intersección se calcula en SQL**, dentro de
   `my_effective_permissions(p_perspective_role)`. Eso hace que el invariante
   _"la perspectiva solo puede restringir, nunca ampliar"_ se cumpla por
   construcción: una cookie manipulada devuelve como mucho los permisos
   propios, y una con un rol inexistente devuelve el conjunto vacío. **No
   reimplementes la intersección acá.**
2. **Una llamada por request**, no una por clave. Está envuelta en
   `React.cache()`. Antes de la Fase 3 esto eran 7 RPC `has_permission` en
   paralelo más un mapa `ROLE_GATE` que duplicaba el `CASE` de SQL en
   TypeScript; el mapa se borró y una regla de ESLint impide que vuelva
   (llamar `has_permission`/`my_permissions`/`my_effective_permissions` desde
   cualquier otro archivo es error de lint).
3. **No es un límite de seguridad.** La perspectiva es simulación de UI: RLS
   evalúa siempre el rol real. El candado real son las políticas y los gates
   de las funciones `SECURITY DEFINER`.
4. 🔴 **"Sin simular" se manda como `NULL`, no como el rol base.**
   `getPerspective()` devuelve `simulating: false` cuando no hay cookie (o
   cuando apunta al propio rol base), y entonces la RPC recibe `NULL` y
   devuelve `my_permissions()` tal cual. Mandar siempre el rol base parecía
   equivalente —y lo era mientras los permisos de una persona fueran
   exactamente los de su rol base—, pero con **roles aditivos** la
   intersección los borra: un asesor con el rol "Asesor de logística" tiene
   las claves de logística y su rol base `advisor` no tiene ninguna, así que
   `permisos ∩ permisos(advisor) = ∅`. Es el "Sin simular" de §8.2 ④ del
   diseño. **Si tocás esto, el síntoma de romperlo es que otorgar un rol
   aditivo no surta ningún efecto visible.**
5. 🔴 **Un fallo de la RPC no es «sin permisos».** Antes, un 502 en
   `my_effective_permissions` o en `my_role_context` dejaba `data` en `null` y
   `data ?? []` lo volvía un conjunto vacío **sin registro**: el dueño veía
   «Solo lectura», o un 404 en las rutas que se cierran por clave. Ahora las
   dos (y `getCurrentProfile()`, con el mismo riesgo: un fallo se leía como
   «sin sesión» y mandaba al login) leen con `readWithRetry()`
   (`@/lib/supabase/read-retry`): registran con el prefijo `[supabase-read]`,
   reintentan **una vez** ante 502/503/504 o error de red y, si siguen
   fallando, **lanzan** `SupabaseReadError` para que lo muestre el error
   boundary (`app/error.tsx`, y el `error.tsx` de cada route group con
   chrome, con botón «Reintentar»). Un vacío sólo sale de una respuesta
   exitosa que de verdad venga vacía. El reintento es **por llamada y sólo en
   lecturas**: nunca global en `fetch`, porque reintentar un POST que escribe
   no es seguro. «Sin la clave → `notFound()`» no cambia: sigue dando 404
   cuando la RPC responde bien y la clave falta.

**Una clave nueva** se agrega por migración —al catálogo `public.permissions`
y a algún rol en `role_permissions`— y después al tipo `PermissionKey` de
`src/types/database.ts`. Sin la política o la función que la consulte, el
permiso no protege nada (§4.6 del diseño).

## Roles: contexto y presentación

`getRoleContext()` (`lib/roles.ts`) devuelve una fila por rol del catálogo con
tres banderas del usuario actual: `isAssigned`, `isPrimary` e `isSelectable`
(lo domino ⇒ puedo adoptarlo como perspectiva). Una sola llamada alimenta el
selector de perspectiva y la insignia de rol.

`getDisplayRole()` resuelve **qué** rol muestra la insignia: el rol aditivo
asignado de mayor `sort_order`, con caída al rol base. Un asesor con el rol
"Asesor de logística" se ve como "Asesor de logística".

`isSelectable` es además lo que consumen las dos pantallas de administración
—`configuracion/queries/roles.ts` y `configuracion/queries/equipo.ts`— para
saber qué roles se pueden editar, otorgar y quitar: es la regla de dominancia
de §4.5 calculada en SQL para todo el catálogo de una vez, la misma que
aplican las seis RPC. `rbac_role_is_dominated_by_me(uuid)` responde lo mismo
para un rol puntual; en una lista serían N llamadas para el mismo dato.

### «Qué roles tengo» para reglas por rol (`getRoleSubjects`)

Casi todo se decide por **clave** (`getEffectivePermissions()`). La excepción
es el gate de `change_vehicle_state()`, que decide por **rol**: el enum
`allowed_roles`, la exención de owner/admin y, desde A7
(`docs/repuestos-y-flujos.md` §4.2), los roles aditivos concedidos en una fase
o transición. Su espejo (`vehiculos/lib/state-targets.ts`) necesita entonces
los roles de la persona, no una clave. Desde R2
(`docs/flujos-por-origen.md` §6.2) el gate suma una clave,
`logistics.state.transition.any`: cada sujeto lleva `canTransitionAny`, que para
`real` sale de `getRealPermissions()` (los permisos sin perspectiva: lo que mira
el servidor) y para la perspectiva de la intersección `getEffectivePermissions()`.

`getRoleSubjects()` (`lib/role-subjects.ts`) sale de la misma fuente que
`getEffectivePermissions()` —`getPerspective()` + `my_role_context()`— y
devuelve dos sujetos: `real` (rol base real + todos los roles asignados) y
`perspective` (como una persona que sólo tuviera el rol simulado; `null` sin
simular). Quien los consume los **intersecta**: la perspectiva sólo puede
esconder, nunca mostrar algo que el servidor le rechazaría a quien mira — el
mismo invariante que `my_effective_permissions()` garantiza para las claves.
Vive en su propio archivo porque `perspective.ts` ya importa `roles.ts`.

### Convención de nombres de los tipos de RBAC

`UserRole` está tomado por el alias del **enum** `public.user_role` — el
modelo viejo, que sigue vivo en `profiles.role` como espejo del rol primario
hasta la Fase 9. Los tipos del modelo **dinámico** llevan por eso el prefijo
`Rbac`, en `src/types/database.ts`:

| Tipo                 | Tabla              |
| -------------------- | ------------------ |
| `RbacRole`           | `roles`            |
| `RbacPermission`     | `permissions`      |
| `RbacRolePermission` | `role_permissions` |
| `RbacUserRole`       | `user_roles`       |

Más `PermissionKey`, la unión de literales de las claves del catálogo. No se
usan `Role`/`Permission` a secas: dos tipos de nombre parecido para dos
modelos distintos es exactamente la confusión que esta migración existe para
cerrar.

## Componentes/hooks principales

- **`lib/auth.ts`** — `getCurrentProfile`, `requireProfile`, `requireRole`:
  el gate que usa el resto del proyecto.
- **`lib/permissions.ts`** — `getEffectivePermissions`: la única puerta de
  permisos del frontend.
- **`lib/roles.ts`** — `getRoleContext`, `getDisplayRole`.
- **`components/panel-form.tsx`** (`AdvisorLoginForm`) — login por
  email/contraseña o Google OAuth (`signInWithPassword`/`signInWithOAuth`),
  con aviso si el registro de nuevas cuentas está cerrado
  (`registrationOpen`, viene de `app_settings` vía RPC en la página).

## Dependencias

- **`@/lib/supabase/server`** / **`@/lib/supabase/client`**.
- **`@/lib/layout/perspective`** — `getEffectivePermissions()` le pide la
  perspectiva activa para pasarla a la RPC. `perspective.ts` a su vez llama a
  `getRoleContext()` de acá, así que la dependencia es mutua entre archivos
  distintos, sin ciclo de módulos.
- Es consumida por **todas** las demás features de `src/features/` a través
  de `requireProfile`/`requireRole` — no se listan los ~24 consumidores
  individualmente, es infraestructura transversal por diseño.

## Puntos de extensión

- **Nuevo criterio de bloqueo/acceso**: `requireProfile()`/`requireRole()`
  en `lib/auth.ts` — cualquier cambio aquí afecta a todo el proyecto, tocar
  con cuidado.
- **Nuevo proveedor de login** (además de password/Google): agregar el botón
  y su handler en `components/panel-form.tsx`.
- **Nuevo campo en el gate** (ej. verificación de email): `getCurrentProfile()`
  ya trae la fila completa de `profiles` — el campo está disponible, solo
  falta la condición de redirect correspondiente.
- **Migrar un gate de rol a clave de permiso**: reemplazar
  `requireRole('admin','owner')` / `role === 'admin'` por
  `getEffectivePermissions()`. **Falta la clave**: las de configuración,
  vehículos, cotizaciones y leads llegan con las Fases 4–7 del RBAC, hoy
  diferidas. Hasta entonces ~20 páginas siguen comparando el rol de la
  perspectiva, y por eso `getPerspective()` conserva su clampeo.
