# Auth

## Propósito

Infraestructura de autenticación/autorización base: quién es el usuario
actual, si está bloqueado, y si tiene el rol requerido para ver una página.
Es la feature más consumida de todo el proyecto — prácticamente cada página y
cada `actions.ts` de `src/app/(dashboard)/**` empieza con
`requireProfile()`/`requireRole()`.

## Estructura de carpetas

```
auth/
├── lib/
│   └── auth.ts                   # getCurrentProfile, requireProfile, requireRole
└── components/
    └── panel-form.tsx            # AdvisorLoginForm: único formulario de login
```

## Flujo de datos

`lib/auth.ts` no tiene `actions/`/`queries/` propios porque es en sí mismo la
capa de lectura: `getCurrentProfile()` (envuelto en `cache()` de React, para
que varios Server Components de una misma request no dupliquen el
round-trip) lee `auth.getUser()` + la fila de `profiles`. `requireProfile()`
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

## Componentes/hooks principales

- **`lib/auth.ts`** — `getCurrentProfile`, `requireProfile`, `requireRole`:
  el gate que usa el resto del proyecto.
- **`components/panel-form.tsx`** (`AdvisorLoginForm`) — login por
  email/contraseña o Google OAuth (`signInWithPassword`/`signInWithOAuth`),
  con aviso si el registro de nuevas cuentas está cerrado
  (`registrationOpen`, viene de `app_settings` vía RPC en la página).

## Dependencias

- **`@/lib/supabase/server`** / **`@/lib/supabase/client`**.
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
