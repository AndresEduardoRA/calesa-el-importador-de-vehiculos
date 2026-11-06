# Auth

## Propósito

Infraestructura de autenticación/autorización base: quién es el usuario
actual, si está bloqueado, qué **permisos** tiene y qué **roles** ocupa.
Desde el 2026-11-06 también el **alta por invitación**: el panel no tiene
registro público ([abajo](#alta-sólo-por-invitación)), y la **recuperación de la
contraseña** desde el login ([abajo](#recuperar-la-contraseña)).
Es la feature más consumida de todo el proyecto — prácticamente cada página y
cada `actions.ts` de `src/app/(dashboard)/**` empieza con
`requireProfile()`/`requireRole()`.

Desde la **Fase 3 del RBAC** (`docs/rbac/00-diseno-rbac.md`) es además **la
única puerta del frontend para resolver permisos**: `getEffectivePermissions()`.

## Estructura de carpetas

```
auth/
├── actions/
│   ├── accept-invitation.ts      # 'use server': acceptInvitation, finishInvitationPassword
│   ├── request-recovery.ts       # 'use server': requestPasswordRecovery (pedir el enlace; respuesta idéntica para todos)
│   └── reset-password.ts         # 'use server': resetPassword, finishPasswordReset
├── queries/
│   └── login-account.ts          # profileExistsByEmail (server-only): ¿hay perfil con ese correo?
├── hooks/
│   ├── use-mounted.ts            # el botón espera a la hidratación
│   └── use-cooldown.ts           # cuenta atrás en sessionStorage (los 60 s entre pedidos)
├── lib/
│   ├── auth.ts                   # getCurrentProfile, requireProfile, requireRole
│   ├── permissions.ts            # getEffectivePermissions — LA puerta de permisos
│   ├── roles.ts                  # getRoleContext, getDisplayRole
│   ├── role-subjects.ts          # getRoleSubjects — «qué roles tengo», real + perspectiva
│   ├── password-rules.ts         # reglas de contraseña (espejo de config.toml) y vencimiento del enlace
│   ├── invitation.ts             # estado de las pantallas de enlace (invite/recovery) y mensajes (puro)
│   ├── recovery.ts               # rutas, textos, correo normalizado y espera de «¿Olvidaste tu contraseña?» (puro)
│   ├── verify-link-and-set-password.ts # validar → verifyOtp → updateUser → signOut(others); lo comparten invitación y restablecer
│   ├── send-recovery-email.ts    # resetPasswordForEmail con el cliente efímero
│   └── login-errors.ts           # mensajes del login y del callback de OAuth (puro)
└── components/
    ├── panel-form.tsx            # AdvisorLoginForm: único formulario de login (con «¿Olvidaste tu contraseña?»)
    ├── auth-card-shell.tsx       # el cascarón de las pantallas públicas de auth (logo, tema, tarjeta)
    ├── set-password-form.tsx     # la máquina de estados «contraseña con un enlace del correo» (invitación y restablecer)
    ├── accept-invitation-form.tsx# «Elige tu contraseña» / «Repítela»
    ├── reset-password-form.tsx   # «Nueva contraseña» / «Repítela»
    ├── password-fields.tsx       # los campos, el aviso de error y el botón (también los usa /perfil)
    ├── recover-password-form.tsx # pedir el enlace: correo + cuenta atrás
    ├── link-dead.tsx             # «este enlace ya no sirve», genérico
    ├── invitation-link-dead.tsx  # …sin botón para pedir otro (lo pide el administrador)
    └── recovery-link-dead.tsx    # …con «Pedir otro enlace»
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
- `src/app/(auth)/auth/invitacion/page.tsx` — destino del enlace del correo de
  invitación. Pública (`PUBLIC_PATHS` de `src/lib/supabase/session.ts`).
- `src/app/(auth)/auth/recuperar/page.tsx` — «¿Olvidaste tu contraseña?»: pide el
  correo y manda el enlace. Pública.
- `src/app/(auth)/auth/restablecer/page.tsx` — destino del enlace del correo de
  recuperación: la contraseña nueva. Pública.
- `src/app/auth/callback/route.ts` — intercambia el `code` de OAuth por una
  sesión (`exchangeCodeForSession`) y traduce el error de una cuenta no
  invitada (`?error=no-invitado`).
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

## Alta sólo por invitación

El alta pública no existe (docs/DECISIONES.md, 2026-11-06). Un dueño o admin invita desde
`/configuracion/equipo` ([README de `configuracion`](../configuracion/README.md)) y elige el rol **base**; la persona recibe un
correo, abre el enlace, fija su contraseña y entra con ese rol. Desde entonces puede entrar con contraseña o con Google (el
mismo correo).

**Cómo se cierra.** `[auth] enable_signup = false` en `supabase/config.toml` (producción: «Allow new users to sign up» apagado)
cierra el alta pública y la de Google (`signup_disabled`) pero deja andar `auth.admin.inviteUserByEmail`. ⚠ No tocar
`[auth.email] enable_signup`: no cierra el alta, desactiva el login con contraseña. La segunda pared está en la base: el trigger
de `auth.users` (`trg_block_signup_when_closed`, función `auth_users_require_invitation()`) sólo deja insertar con una invitación
pendiente para ese correo. `auth-config.test.ts` lee `config.toml` y la plantilla.

**Dónde queda el rol.** En `team_invitations` (la escriben sólo las RPC `team_invitation_*`, con el gate de `rbac_grant_role`:
`rbac.user_role.write` y dominancia). El perfil **nace al aceptar** (`_accept_team_invitation`), con el rol de esa fila: nunca de
`user_metadata`, que el propio usuario edita con `updateUser`. El metadata sólo da nombre y avatar.

**El flujo.**

1. La action `inviteMember` (`configuracion`) llama a la RPC con la sesión del admin y, si salió bien, a
   `auth.admin.inviteUserByEmail(email, { redirectTo: <origen>/auth/invitacion })` con el cliente de servicio.
2. El correo (`supabase/templates/invitacion.html`, en español) enlaza a `{{ .RedirectTo }}?token_hash=…&type=invite`, **no** al
   `/verify` de Auth: así el GET sólo muestra el formulario y un escáner de correo que abre enlaces no gasta el token.
3. `/auth/invitacion` muestra «Elige tu contraseña / Repítela». La contraseña se valida (`validateNewPassword`, espejo de
   `config.toml`: 8 o más con letras y números) **antes** de verificar el enlace; después `acceptInvitation` hace
   `verifyOtp({ type: 'invite' })` + `updateUser({ password })` y redirige a `/dashboard`.
4. Un enlace vencido (1 hora), ya usado o de una invitación retirada muestra «Este enlace ya no sirve… pídele al administrador una
   nueva», **sin botón para pedir otro**.

**Casos.**

- _Google con un correo no invitado_: Auth devuelve `signup_disabled` al callback → `/auth/login?error=no-invitado`, sin crear nada.
- _Google con un correo invitado_: Auth lo vincula y lo confirma; el trigger `AFTER UPDATE OF email_confirmed_at` acepta la invitación.
- _Cerrar la pestaña tras verificar y antes de guardar la contraseña_: la invitación cuenta como aceptada pero sin contraseña;
  se entra con Google, o se crea una con [«¿Olvidaste tu contraseña?»](#recuperar-la-contraseña) (parte 4b).
- _Contraseña débil que Auth rechaza igual_: el enlace ya se gastó pero hay sesión; el formulario sigue en modo «sólo
  contraseña» (`finishInvitationPassword`).
- _Si `redirectTo` no está en `additional_redirect_urls`_, Auth cae a la Site URL y el enlace llega a `/?token_hash=…`; la raíz
  lo reenvía a `/auth/invitacion` (`authLinkRedirectFromRoot`, que también reenvía `type=recovery` a `/auth/restablecer`).

**Sin cubrir por automatización:** el viaje real a Google (consentimiento y el `signup_disabled` del Supabase alojado) y el SMTP
de producción. Se apoya en el código de Supabase Auth y en los tests del callback y de la configuración.

## Recuperar la contraseña

«¿Olvidaste tu contraseña?» (parte 4b, docs/DECISIONES.md, 2026-11-06) sirve al que la olvidó y al que **nunca tuvo una**: quien sólo
entra con Google, o el invitado que cerró la pestaña antes de guardarla. Cambiarla estando dentro es la tarjeta «Contraseña» de
`/perfil` ([README de `perfil`](../perfil/README.md)).

**El enlace es el mismo patrón que el de la invitación**, no el callback: la plantilla `supabase/templates/recuperacion.html` (en
español, `[auth.email.template.recovery]`) enlaza a `{{ .RedirectTo }}?token_hash=…&type=recovery`. El callback es PKCE (`code`)
y exige el code-verifier en una cookie **del mismo navegador**: quien pide el enlace en la PC y lo abre en el celular fallaría. Con
`token_hash` + `verifyOtp` anda entre dispositivos, y el GET no gasta el token (un escáner de correo que abre enlaces no lo usa).

**El flujo.**

1. `/auth/recuperar` (`RecoverPasswordForm`): correo → `requestPasswordRecovery`.
2. **La respuesta es idéntica para cualquier correo con formato válido**: «Si el correo está registrado, te enviamos un enlace…».
   El correo sólo sale si hay un **perfil** (`profileExistsByEmail`, cliente de servicio, por el índice único de `profiles.email`).
   Eso deja fuera —sin decirlo— al correo inexistente, a la **invitación pendiente** (medido: sin el filtro Auth le manda un
   correo de confirmación igual) y a la **revocada**. Un **bloqueado** tiene perfil: recibe el enlace, restablece y cae en
   `/bloqueado` (el bloqueo no es un ban de Auth). El envío corre en `after()`: la respuesta sale igual de rápido haya o no que
   mandar. **Todo error de Auth se registra y se traga** —el límite de correos incluido—: mostrarlo distinto por correo diría
   cuáles existen, porque sólo esas llegan a Auth.
3. **Pedidos repetidos**: el botón espera 60 s con una cuenta atrás (`useCooldown`, en `sessionStorage`, por correo; sobrevive a un
   F5). Es igual para todos los correos: es lo que se ve del límite de Auth, que se respeta sin insistir.
4. `/auth/restablecer` (`ResetPasswordForm`, sobre `SetPasswordForm`, el mismo de la invitación): «Nueva contraseña / Repítela».
   Se valida (`validateNewPassword`) **antes** de verificar; después `resetPassword` hace `verifyOtp({ type: 'recovery' })` +
   `updateUser({ password })` + `signOut({ scope: 'others' })` y redirige a `/dashboard`.
5. Enlace vencido (1 hora), usado, o con `?error_code=otp_expired`: «Este enlace ya no sirve», **con «Pedir otro enlace»**
   (`RecoveryLinkDead`; la invitación no lo ofrece, porque quien la recibe se la pide al administrador).
6. Si Auth rechaza la contraseña con el enlace ya verificado (p. ej. `same_password`), el formulario sigue en modo «sólo
   contraseña» (`finishPasswordReset`): el enlace no se puede volver a usar.

**Sesiones.** Restablecer cierra las **demás** sesiones de la persona (`signOut({ scope: 'others' })`) y deja la de ahora: quien
olvidó su contraseña puede tenerla comprometida. GoTrue 2.189 ya lo hace al cambiarla (medido); se pide igual, explícito, para que
el criterio sea nuestro. El JWT ya emitido de las otras sesiones vale hasta `jwt_expiry` (≤ 1 h); lo que muere en el acto es su
refresh token. «Cerrar sesión» (`/auth/signout`) sigue siendo global.

**Login.** El enlace «¿Olvidaste tu contraseña?» (lleva el correo ya escrito, `?email=`) está siempre visible, y el mensaje de un
login fallido lo sugiere: «Correo o contraseña incorrectos. Si no recuerdas tu contraseña, o hasta ahora sólo entrabas con
Google, usa «¿Olvidaste tu contraseña?»». Es el mismo texto para una contraseña mala, un correo inexistente y una cuenta que nunca
tuvo contraseña: no dice si la cuenta existe.

**Cliente efímero.** El envío y la comprobación de la contraseña actual de `/perfil` usan `createEphemeralClient()`
(`@/lib/supabase/ephemeral`): sin sesión ni cookies, para no pisar la sesión de nadie ni dejar un code-verifier.

**Sin cubrir por automatización:** el SMTP de producción y el límite de correos por hora del Supabase alojado (el recuperar
comparte ese tope con las invitaciones).

## Componentes/hooks principales

- **`lib/auth.ts`** — `getCurrentProfile`, `requireProfile`, `requireRole`:
  el gate que usa el resto del proyecto.
- **`lib/permissions.ts`** — `getEffectivePermissions`: la única puerta de
  permisos del frontend.
- **`lib/roles.ts`** — `getRoleContext`, `getDisplayRole`.
- **`components/panel-form.tsx`** (`AdvisorLoginForm`) — login por
  email/contraseña o Google OAuth (`signInWithPassword`/`signInWithOAuth`).
  Muestra el mensaje de `?error=` (`lib/login-errors.ts`) y la nota fija «El
  acceso al panel es sólo por invitación». Ya no hay interruptor de «registro
  abierto» ni llamada a `get_registration_open`.
- **`components/accept-invitation-form.tsx`** + **`actions/accept-invitation.ts`**
  — fijar la contraseña desde el enlace de invitación.
- **`components/reset-password-form.tsx`** + **`actions/reset-password.ts`** — fijar la
  contraseña nueva desde el enlace de recuperación. Los dos formularios son envoltorios de
  **`components/set-password-form.tsx`** (la máquina de estados: validar, verificar al enviar,
  «sólo contraseña» si Auth la rechaza) y las dos actions de **`lib/verify-link-and-set-password.ts`**.
- **`components/recover-password-form.tsx`** + **`actions/request-recovery.ts`** — pedir el enlace.
- **`components/password-fields.tsx`** — los campos, el aviso y el botón; también los usa la
  tarjeta «Contraseña» de `/perfil`.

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
  y su handler en `components/panel-form.tsx`. Con `enable_signup = false` un proveedor nuevo tampoco da de alta: sólo vincula
  a quien ya fue invitado.
- **Otra regla de contraseña**: cambiarla en `supabase/config.toml` **y** en `lib/password-rules.ts` (el test de configuración
  falla si no coinciden), y en el panel de Supabase en producción.
- **Otro vencimiento de enlaces**: `[auth.email] otp_expiry` y `EMAIL_LINK_TTL_SECONDS` (el test de configuración los compara).
  Es uno solo para la invitación y la recuperación.
- **Otro correo de Auth** (cambio de correo, magic link…): el mismo patrón que `invitacion.html` / `recuperacion.html` —una sección
  `[auth.email.template.<tipo>]` en `config.toml`, `{{ .RedirectTo }}?token_hash=…&type=<tipo>`, su URL en
  `additional_redirect_urls`, su ruta en `PUBLIC_PATHS` y su caso en `linkPageState`/`authLinkRedirectFromRoot`— y, en
  producción, su plantilla en el panel.
- **Nuevo campo en el gate** (ej. verificación de email): `getCurrentProfile()`
  ya trae la fila completa de `profiles` — el campo está disponible, solo
  falta la condición de redirect correspondiente.
- **Migrar un gate de rol a clave de permiso**: reemplazar
  `requireRole('admin','owner')` / `role === 'admin'` por
  `getEffectivePermissions()`. **Falta la clave**: las de configuración,
  vehículos, cotizaciones y leads llegan con las Fases 4–7 del RBAC, hoy
  diferidas. Hasta entonces ~20 páginas siguen comparando el rol de la
  perspectiva, y por eso `getPerspective()` conserva su clampeo.
