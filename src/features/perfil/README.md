# Perfil

## Propósito

Página de perfil del usuario autenticado (`/perfil`): cabecera con avatar,
roles, medidor de completitud y handle copiable; editar datos
personales/avatar y redes sociales; ver un resumen de cuenta de solo
lectura y el selector de tema; **cambiar la contraseña** (o pedir un enlace por
correo para crearla); gestionar "mis etiquetas" (`lead_tags`
propias); limpiar el historial de "visto".

## Estructura de carpetas

```
perfil/
├── lib/
│   ├── password.ts               # textos de la tarjeta «Contraseña» (actual incorrecta, límite, enlace enviado) — puro, testeado
│   ├── password.test.ts
│   ├── handle.ts                 # formato del usuario (handle_format): HANDLE_CHARS_RE + validateHandle + mensajes — lo comparten /perfil y el equipo
│   ├── personal-form-data.ts     # setPersonalFormFields(): qué le agrega el form al FormData (avatar_url sólo si cambió, phone) — puro, testeado
│   ├── personal-form-data.test.ts
│   ├── whatsapp.ts               # whatsappFieldValue / whatsappHint / whatsappLinkValue: el campo WhatsApp de Redes y contacto — puro, testeado
│   ├── whatsapp.test.ts
│   ├── profile-completeness.ts   # computeProfileCompleteness() — puro, testeado
│   └── profile-completeness.test.ts
├── queries/
│   └── tags.ts                   # getMyTags (server-only)
├── actions/
│   ├── actions.ts                # updateProfile, updateSocial
│   ├── actions.test.ts           # updateProfile y updateSocial: avatar_url sólo si viene, handle, WhatsApp único, errores traducidos
│   ├── password-actions.ts       # changePassword, sendMyPasswordLink
│   ├── password-actions.test.ts  # actual incorrecta no cambia nada, orden verificar→guardar→cerrar otras, bloqueado, aviso
│   ├── tag-actions.ts            # createMyTag, updateMyTag, deleteMyTag
│   └── visited-actions.ts        # clearMyVisited
└── components/
    ├── profile-form.tsx          # ProfilePersonalForm + ProfileSocialForm
    ├── profile-header.tsx        # ProfileHeader: avatar (solo lectura) + roles + bio + handle + medidor
    ├── handle-chip.tsx           # HandleChip: copiar handle + "Ver perfil público"
    ├── profile-completeness-meter.tsx
    ├── perfil-screen.tsx         # PerfilScreen: dueño de la barra de guardado unificada
    ├── account-card.tsx          # AccountCard: correo/estado/miembro desde/ID
    ├── password-card.tsx         # PasswordCard: contraseña actual + nueva, y «Envíame un enlace por correo»
    ├── session-card.tsx          # SessionCard: ThemeSegmented + cerrar sesión
    ├── clear-visited.tsx         # ClearVisited: variant 'section' | 'compact'
    └── my-tags-manager.tsx       # MyTagsManager: CRUD completo de etiquetas propias
```

## Flujo de datos

`src/app/(dashboard)/perfil/page.tsx` (Server Component delgado):
`requireProfile()` + `getRoleContext()` (roles asignados, ordenados) +
`getMyTags()`. Pasa `profile`/`roles`/`siteUrl` a `ProfileHeader`, y
`profile`/`updateProfile`/`updateSocial` a `PerfilScreen` (grid de dos
columnas: Datos personales + Redes a la izquierda, Cuenta + Contraseña + Sesión
a la derecha, con la barra de guardado sticky al fondo). `MyTagsManager` y
`ClearVisited` (`variant="section"`) van al pie, fuera del grid.

**Barra de guardado unificada**: `ProfilePersonalForm`/`ProfileSocialForm`
siguen con su propio `useFormAction`. Cada form acepta
`onDirtyChange?: (fields: string[]) => void` (llamado sincrónicamente desde
sus `onChange`, nunca desde un efecto) y un `formRef` para que
`PerfilScreen` pueda disparar `requestSubmit()` desde la barra. "Descartar"
incrementa un `resetToken` que se pasa como `key` a ambos forms — React los
remonta y su estado local vuelve a los valores derivados de `profile`, sin
tocar nada del servidor.

**Aviso de resultado**: la barra es lo único que está siempre a la vista — el
"Guardado"/error de cada tarjeta queda a su pie y, según la pantalla, tapado
por la propia barra o fuera de vista (diagnóstico del 2026-10-10: se guardaba
bien y parecía que no pasaba nada). Por eso el resultado sube a `PerfilScreen`
por `onStatusChange?: (status: SaveStatus) => void` (`{ saving, error }`,
avisado desde el propio submit, nunca desde un efecto):

- **Mientras guarda** cualquiera de los dos forms, el botón dice «Guardando…»
  y los dos botones de la barra quedan deshabilitados.
- **Con `ok`**, el form vacía sus campos sucios y llama `onDirtyChange([])`
  (el personal además olvida la foto ya subida o quitada, para no reenviarla):
  la barra se va sola cuando no queda nada pendiente. Si guardaron las dos
  tarjetas y una falló, queda sólo lo de esa.
- **Con error**, los campos siguen marcados y el mensaje se lee en la barra
  (`role="alert"`). Vale mientras esa tarjeta tenga algo pendiente.

El envío va por `onSubmit` + `preventDefault`, **no** por
`<form action={fn}>`: dentro de una action de form React retiene hasta el
final los cambios de estado hechos antes del primer `await` (son de su
transición), así que «Guardando…» no se pintaba nunca; y al terminar resetea
los inputs no controlados, también si el guardado falló. Por lo segundo
Nombre, Dirección y Bio son controlados: lo tipeado no depende del DOM.

**Qué viaja en "Datos personales"** (`lib/personal-form-data.ts` →
`updateProfile`): `avatar_url` va **sólo si la foto cambió** (la URL nueva, o
vacío si se quitó), y la action lo valida y lo escribe sólo si viene. Reenviar
el valor guardado hacía que un avatar que no es del bucket propio (todos los
del seed) rechazara cualquier guardado de Nombre, Dirección o Bio. El handle
se valida con `validateHandle` antes de enviar (con error no sale ningún POST)
y de nuevo en la action; un rechazo de la base vuelve traducido
(`profiles_handle_key`, `handle_format`) o como mensaje genérico con el
original en el log del servidor — nunca el texto de Postgres. `updateSocial`
traduce igual (`profiles_public_whatsapp_chk`, y lo no reconocido va al log).

**WhatsApp: un solo número** (`docs/DECISIONES.md`, 2026-10-10). El campo
WhatsApp de «Redes y contacto» muestra `public_whatsapp` (o `social_wa` si
todavía es `null`) y `updateSocial` escribe el mismo valor normalizado en las
dos columnas, con `normalizePublicWhatsapp`/`validatePublicWhatsapp` de
`configuracion/lib/public-profile`: espacios, guiones y paréntesis se
limpian; una letra se rechaza. Vacío es `null` en las dos. Un asesor con
`is_public_profile` activo no puede dejarlo vacío (`saveBlockReason`, el mismo
mensaje que Equipo, que se lee en la barra) — la decisión usa el rol y el
estado que tiene la base, no lo que mande el cliente. `updatePublicProfile`
(Equipo) escribe `social_wa = public_whatsapp` para que los dos lados no se
separen. Es lo que permite que un asesor cumpla desde acá el requisito
«Falta el WhatsApp público».

La barra reserva `lg:pr-20` a su derecha: desde 1024px la burbuja del chat
(`chat/components/widget/chat-widget-bubble.tsx`, `fixed right-6 bottom-6`)
flota sobre esa esquina y tapaba un cuarto de «Guardar cambios». Bajo `sm` el
texto ocupa su propia fila y los botones bajan a la siguiente.

Cobertura: `lib/personal-form-data.test.ts`, `actions/actions.test.ts` y
`e2e/perfil-guardado.spec.ts`.

### Contraseña (parte 4b de `auth`)

La card «Contraseña» (`PasswordCard`) va **fuera de la barra de guardado unificada**: una contraseña a medio escribir no es un
«cambio sin guardar» de los datos personales, y la barra remonta los forms con un `key`. Tiene su propio botón.

`changePassword(actual, nueva, confirmación)` (`actions/password-actions.ts`) hace, en este orden:

1. `getCurrentProfile()`: sin sesión o **bloqueado** → «No autenticado» (`updateUser` pega a GoTrue; la RLS no lo frena).
2. La nueva se valida (`validateNewPassword` de `auth`) y se compara con la actual **antes** de tocar Auth.
3. La actual se comprueba con `signInWithPassword` en un **cliente sin sesión** (`createEphemeralClient`, `@/lib/supabase/ephemeral`):
   con el cliente de la request esa llamada reemplazaría las cookies de la sesión real. La sesión que crea se cierra enseguida
   (`signOut({ scope: 'local' })`).
4. `updateUser({ password })` con la sesión real.
5. `signOut({ scope: 'others' })`: las demás sesiones se cierran y ésta queda. Si eso falla, la contraseña ya cambió: devuelve
   `{ ok: true, warning }`.

No se usa `secure_password_change` / `reauthenticate()` de Auth (un código por correo en cada cambio, otra plantilla y otro ajuste en
el panel de producción): pedir la actual es lo que la gente espera y no depende de la configuración alojada.

**Quien nunca tuvo contraseña** (sólo Google, o un invitado que cerró la pestaña) no se puede detectar de forma fiable
(`auth.users.encrypted_password` no se expone; `identities` está vacío en el seed y `app_metadata.providers` no distingue), y
detectarlo costaría una función `SECURITY DEFINER` y una migración. En cambio **todos ven el mismo formulario**, y debajo:
«¿Entras con Google y nunca creaste una contraseña, o no recuerdas la actual? Te enviamos un enlace…».
`sendMyPasswordLink()` manda ese enlace al correo **de la sesión** (nunca uno que llegue del cliente) y abre el mismo
`/auth/restablecer` que «¿Olvidaste tu contraseña?». Como quien lo pide ya está autenticado, acá los errores (el límite de correos
incluido) se dicen tal cual; la espera de 60 s es la misma clave que en la pantalla del login (`useCooldown`).

Cobertura: `actions/password-actions.test.ts`, `lib/password.test.ts` y `e2e/auth-recuperar.spec.ts` (casos 8, 9 y 10).

## Componentes/hooks principales

- **`profile-form.tsx`** — `ProfilePersonalForm` (avatar con recorte/resize a
  webp vía `@/lib/supabase/avatar`, nombre, teléfono con código de país,
  handle, bio, dirección) y `ProfileSocialForm` (7 redes/sitio web, con chip
  "visible"/"vacío" por campo). Comparten helpers internos
  (`useFormAction`, `SaveStatusLine`) — un solo archivo porque son dos
  formularios chicos y relacionados. Sube al bucket `avatars` (`webp/jpeg/png`,
  ver la tabla completa de buckets en
  [`catalogo/README.md`](../catalogo/README.md#storage-los-8-buckets-del-repo-auditoría-2026-09-17));
  el `catch` de `onPick` alrededor de `resizeToWebp` muestra el `.message` del
  error si es un HEIC ilegible por el navegador, no un genérico — antes lo
  reemplazaba siempre (auditoría 2026-09-17).
- **`profile-header.tsx` (`ProfileHeader`)** — avatar de **solo lectura**
  (la edición sigue exclusivamente en `ProfilePersonalForm`; ponerla también
  acá requeriría sacar el estado del avatar del formulario, fuera de
  alcance), nombre + `RoleBadge` por rol, bio corta, `HandleChip` (solo si
  hay `handle`), `ProfileCompletenessMeter`.
- **`profile-completeness-meter.tsx`** — Server Component puro sobre
  `computeProfileCompleteness()` (`lib/profile-completeness.ts`): cuenta 12
  campos opcionales reales de `profiles` (`avatar_url`, `phone`, `address`,
  `bio`, `handle`, `website`, los 6 `social_*`) — `full_name`/`email` quedan
  afuera por ser `NOT NULL`.
- **`handle-chip.tsx` (`HandleChip`)** — botón para copiar `/u/{handle}`.
  **No es un link**: la ruta pública `/u/[handle]` no existe en el proyecto
  (decisión explícita) — mostrar un link ahí daría 404 siempre, así que el
  chip queda como referencia rápida y copiable, sin apuntar a nada.
- **`perfil-screen.tsx` (`PerfilScreen`)** — dueño de la barra de guardado
  unificada (ver "Flujo de datos" arriba) y del grid de dos columnas.
- **`password-card.tsx` (`PasswordCard`)** — «Contraseña actual», «Contraseña nueva» y «Repítela» (los campos y el aviso son los de
  `auth/components/password-fields.tsx`, con `label`/`htmlFor`) y, debajo, el enlace por correo. Al cambiar: `toast.success` y
  los campos se vacían. Importa de `auth` submódulos concretos (`components/password-fields`, `hooks/use-cooldown`,
  `lib/recovery`), nunca el barrel.
- **`session-card.tsx` (`SessionCard`)** — `ThemeSegmented`
  (`@/components/layout/theme-segmented`, selector Claro/Oscuro de 2 estados
  explícitos, no el `ThemeToggle` de un click) + "Cerrar sesión" (mismo
  `<form action="/auth/signout" method="post">` que usa `TopbarApp`,
  confirmado con `useConfirm()` en vez del modal manual inline del topbar).
- **`clear-visited.tsx` (`ClearVisited`)** — unifica lo que antes eran
  `ClearVisitedSection` (perfil) y `ClearVisitedCard` (hub de
  `configuracion`), duplicadas con la misma lógica y el mismo texto.
  `variant="section"` para la card de `/perfil`, `variant="compact"` para
  la fila del hub — `configuracion/components/hub/clear-visited-card.tsx`
  es ahora un wrapper delgado que importa este submódulo concreto (no el
  barrel de `perfil`, ver dirección de dependencias en el CLAUDE.md raíz).
- **`my-tags-manager.tsx` (`MyTagsManager`)** — CRUD completo de etiquetas
  (crear/editar/eliminar con modales), usa `ColorPicker`/`TagPill` de
  `@/components/ui`. Sin cambios.

## Dependencias

- **`@/components/ui`** — `Card`, `RoleBadge`, `ColorPicker`, `TagPill`,
  `Modal`, `use-confirm`, `country-dial-code-select`.
- **`@/components/layout`** — `ThemeSegmented`/`useTheme` (nuevo, junto a
  `theme-toggle.tsx`: es infraestructura del `ThemeProvider`, no algo
  específico de esta feature).
- **`@/lib/supabase/avatar`** (`resizeToWebp`, `uploadAvatar`).
- **`auth`** (la tarjeta «Contraseña»): `lib/password-rules` (`validateNewPassword`), `lib/invitation`
  (`passwordUpdateErrorMessage`, `SAME_PASSWORD_MESSAGE`), `lib/login-errors` (`RATE_LIMITED_MESSAGE`), `lib/recovery`,
  `lib/send-recovery-email`, `lib/auth` (`getCurrentProfile`), `components/password-fields` y `hooks/use-cooldown`/`use-mounted`.
  `perfil` depende de `auth`, nunca al revés. Además `@/lib/supabase/ephemeral` y `@/lib/request-origin`.
- Es dependencia de **`leads`**: `leads/components/lead-tags-panel.tsx`
  importa `createMyTag` desde `@/features/perfil/actions/tag-actions`.
- **`configuracion/lib/public-profile`** (`validatePublicWhatsapp`,
  `saveBlockReason`, `PUBLIC_WHATSAPP_MESSAGE`): las reglas del WhatsApp y de
  «no dejar sin WhatsApp a un asesor publicado» viven allá y `updateSocial` las
  reutiliza. Es un submódulo de `lib/` sin estado (no el barrel), y ese archivo
  a su vez importa `lib/handle` de acá: la dependencia entre las dos features
  es en los dos sentidos, pero por archivos que no se importan en círculo.
- Es dependencia de **`configuracion`**: `lib/handle` (formato del handle, para
  el formulario de perfil público del equipo) y `hub/clear-visited-card.tsx`
  importa `ClearVisited` (`components/clear-visited.tsx`, submódulo
  concreto) — la lógica de "limpiar vistos" vive acá porque la action
  (`actions/visited-actions.ts`) es de esta feature.
- `getMyTags()` (aquí) y `getMyLeadTags()` (`leads/queries/lead-tags.ts`)
  ejecutan la misma query a `lead_tags` por separado en dos features —
  duplicación conocida, no unificada.

## Puntos de extensión

- **Ruta pública `/u/[handle]`**: no existe en este repo. Si se construye,
  `HandleChip` es el lugar natural para agregar el link de vuelta. Las
  columnas `public_*` de `profiles` (`is_public_profile`, `public_title`,
  `public_specialties`, `public_started_at`, `public_whatsapp`,
  `public_sort_order`) sí se usan: las carga Equipo
  (`configuracion/components/equipo/public-profile-*`) y las lee el sitio por
  `web.asesores` y `web.guias` (`docs/web-publica.md`); desde acá se edita sólo
  `public_whatsapp`, a través del campo WhatsApp de «Redes y contacto».
- **Nuevo campo de perfil**: `profile-form.tsx` (input) → `actions/
actions.ts` (`updateProfile`/`updateSocial`) → si cuenta para el medidor,
  agregarlo a `FIELDS` en `lib/profile-completeness.ts`; si es de solo
  lectura, un `InfoRow` en `account-card.tsx`.
- **`SessionCard`'s botón de logout duplica ~15 líneas con `topbar-app.tsx`**
  (mismo `/auth/signout`, distinta confirmación) — unificarlos en un
  `SignOutButton` compartido es un follow-up chico, no se hizo para no tocar
  `topbar-app.tsx` fuera de alcance.
- **Nueva acción sobre etiquetas**: `actions/tag-actions.ts` (seguir el
  patrón `revalidatePath('/perfil')`) + UI en `my-tags-manager.tsx`.
