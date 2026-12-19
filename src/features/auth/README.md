# Auth

Quién es el usuario, si está bloqueado, qué permisos y roles tiene; alta sólo por invitación y recuperación de contraseña.

Es infraestructura transversal: casi toda página y action pasa por aquí. Sus `lib/` hacen I/O a propósito (la feature es su
propia capa de lectura). Las reglas y sus porqués están en [`DECISIONES.md`](../../../docs/DECISIONES.md) › «Base, RLS y
permisos».

## Sesión y gates (`lib/auth.ts`)

- `getCurrentProfile()` (una vez por request) lee la identidad con `getClaims()` más la fila de `profiles`. `null` significa sin
  sesión o sin perfil, **nunca** «falló la lectura».
- `requireProfile()` manda a `/auth/login` o a `/bloqueado`; `requireRole()` manda además a `/dashboard`.
- Una action que responde `{ error }` usa `checkAdminOrOwner()`: un `redirect` ahí no sirve.
- Un cambio en estos gates afecta a todo el proyecto.

## Permisos: una sola puerta

`getEffectivePermissions()` (`lib/permissions.ts`) devuelve las claves **ya intersectadas con la perspectiva**.

- La intersección se calcula en SQL (`my_effective_permissions`): una cookie manipulada no amplía nada. No reimplementarla.
  Llamar `has_permission`, `my_permissions` o `my_effective_permissions` desde otro archivo es error de lint.
- **«Sin simular» se manda como `NULL`, no como el rol base.** Con roles aditivos, `permisos ∩ permisos(rol base)` puede ser
  vacío: el síntoma de romperlo es que otorgar un rol aditivo no surte efecto.
- **Un fallo de la RPC no es «sin permisos»**: perfil, permisos y roles se leen con `readWithRetry`, que reintenta una vez y
  lanza `SupabaseReadError` al error boundary.
- No es un límite de seguridad: RLS evalúa el rol real.
- `getRealPermissions()` (sin perspectiva) es para espejar lo que el servidor resuelve con `has_permission`.
- Una clave nueva nace por migración (catálogo y `role_permissions`) y en `PermissionKey`; sin policy o función que la consulte
  no protege nada.

## Roles

- `getRoleContext()` (`lib/roles.ts`): por cada rol del catálogo, `isAssigned`, `isPrimary` e `isSelectable` (lo domino). Lo usan
  el selector de perspectiva, la insignia y las pantallas de roles y equipo.
- `getDisplayRole()`: el rol aditivo asignado de mayor `sort_order`, o el base.
- `getRoleSubjects()` (`lib/role-subjects.ts`): la excepción a decidir por clave. `change_vehicle_state()` decide por **rol**, y su
  espejo (`vehiculos/lib/state-targets.ts`) necesita los sujetos `real` y `perspective` y los **intersecta**: la perspectiva sólo
  esconde. Vive aparte porque `perspective.ts` ya importa `roles.ts`.
- Los tipos del RBAC dinámico llevan prefijo `Rbac`; `UserRole` es el enum viejo, que sigue en `profiles.role`.
- Muchas páginas todavía comparan el rol de la perspectiva porque su clave no existe; por eso `getPerspective()` conserva el
  clampeo.

## Alta sólo por invitación

No hay registro público. Un dueño o admin invita desde `/configuracion/equipo` ([`configuracion`](../configuracion/README.md))
eligiendo el rol base.

- **Dos paredes**: `[auth] enable_signup = false` (en producción, «Allow new users to sign up» apagado) y un trigger en
  `auth.users` que exige invitación pendiente. No tocar `[auth.email] enable_signup`: desactiva el login con contraseña.
- El rol vive en `team_invitations` (sólo lo escriben las RPC `team_invitation_*`) y el perfil **nace al aceptar**; nunca desde
  `user_metadata`, que el usuario edita.
- **Flujo**: `inviteMember` llama a la RPC con la sesión del admin y sólo si salió bien a `auth.admin.inviteUserByEmail`. El
  correo enlaza a `/auth/invitacion?token_hash=…&type=invite`, no al `/verify` de Auth, para que un escáner de correo no gaste el
  token. El formulario valida la contraseña **antes** de `verifyOtp`, y luego `updateUser`.
- Enlace vencido, usado o retirado: «Este enlace ya no sirve», **sin** botón para pedir otro (lo pide al administrador).
- Google con correo no invitado vuelve al callback con `signup_disabled` → `/auth/login?error=no-invitado`. Con correo invitado,
  Auth lo vincula y el trigger acepta la invitación.
- Si cierra la pestaña tras verificar y antes de guardar, entra con Google o usa «¿Olvidaste tu contraseña?».
- Si Auth rechaza la contraseña con el enlace ya gastado, el formulario sigue en modo «sólo contraseña».
- Si `redirectTo` no está en `additional_redirect_urls`, Auth cae a la Site URL y la raíz reenvía a la pantalla que toca
  (`authLinkRedirectFromRoot`).

## Recuperar la contraseña

Sirve también a quien **nunca tuvo una** (sólo Google, o invitado a medias). Cambiarla estando dentro es de
[`perfil`](../perfil/README.md).

- Mismo patrón `token_hash` + `verifyOtp` que la invitación, no PKCE: el enlace debe abrir en otro dispositivo.
- **La respuesta es idéntica para cualquier correo válido.** Sólo se envía si hay perfil (`queries/login-account.ts`): así no
  recibe nada el correo inexistente, la invitación pendiente (Auth le mandaría uno de confirmación) ni la revocada. El bloqueado
  sí, y cae en `/bloqueado`. El envío corre en `after()` y todo error de Auth se registra y se traga, también el límite de
  correos: distinguirlo diría qué cuentas existen.
- El botón espera 60 s por correo (`useCooldown`, en `sessionStorage`).
- Restablecer cierra las **demás** sesiones (`signOut({ scope: 'others' })`); su JWT ya emitido vale hasta que expira.
  `/auth/signout` sigue siendo global.
- El login fallido dice lo mismo para contraseña mala, correo inexistente y cuenta sin contraseña.
- El envío (y la comprobación de la contraseña actual en `/perfil`) usa `createEphemeralClient()`: sin cookies, no pisa la sesión
  ni deja code-verifier.

Sin cubrir por automatización: el viaje real a Google, el SMTP de producción y su límite de correos por hora (compartido entre
invitaciones y recuperación).

## Rutas

`app/(auth)/auth/{login,invitacion,recuperar,restablecer}`, `app/auth/{callback,signout}` y `app/bloqueado`. Las que se abren sin
sesión van una por una en `PUBLIC_PATHS` (`lib/supabase/session.ts`).

## Puntos de extensión

- **Otro proveedor de login**: botón en `components/panel-form.tsx`; no da de alta, sólo vincula a quien ya fue invitado.
- **Regla de contraseña**: `supabase/config.toml` y `lib/password-rules.ts` (un test los compara), y el panel en producción.
- **Vencimiento de enlaces**: `otp_expiry` y `EMAIL_LINK_TTL_SECONDS`, uno solo para invitación y recuperación.
- **Otro correo de Auth**: plantilla en `config.toml` con `token_hash`, URL en `additional_redirect_urls`, ruta en `PUBLIC_PATHS`,
  su caso en `linkPageState` y `authLinkRedirectFromRoot`, y la plantilla en el panel de producción.

## Dependencias

- `@/lib/supabase/*` (server, client, claims, read-retry, ephemeral).
- `@/lib/layout/perspective`: `getEffectivePermissions()` le pide la perspectiva y `perspective.ts` llama a `getRoleContext()`;
  la dependencia es mutua entre archivos distintos, sin ciclo de módulos.
- La consumen todas las demás features. `components/password-fields.tsx` también lo usa `perfil`, y
  `components/profile-provider.tsx` publica el id del perfil en los layouts `(dashboard)` y `(logistica)`.
