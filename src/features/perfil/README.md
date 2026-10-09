# Perfil

## Propósito

Página de perfil del usuario autenticado (`/perfil`): cabecera con avatar,
roles, medidor de completitud y handle copiable; editar datos
personales/avatar y redes sociales; ver un resumen de cuenta de solo
lectura y el selector de tema; gestionar "mis etiquetas" (`lead_tags`
propias); limpiar el historial de "visto".

## Estructura de carpetas

```
perfil/
├── lib/
│   ├── handle.ts                 # formato del usuario (handle_format): HANDLE_CHARS_RE + validateHandle — lo comparten /perfil y el equipo
│   ├── profile-completeness.ts   # computeProfileCompleteness() — puro, testeado
│   └── profile-completeness.test.ts
├── queries/
│   └── tags.ts                   # getMyTags (server-only)
├── actions/
│   ├── actions.ts                # updateProfile, updateSocial (sin cambios)
│   ├── tag-actions.ts            # createMyTag, updateMyTag, deleteMyTag
│   └── visited-actions.ts        # clearMyVisited
└── components/
    ├── profile-form.tsx          # ProfilePersonalForm + ProfileSocialForm
    ├── profile-header.tsx        # ProfileHeader: avatar (solo lectura) + roles + bio + handle + medidor
    ├── handle-chip.tsx           # HandleChip: copiar handle + "Ver perfil público"
    ├── profile-completeness-meter.tsx
    ├── perfil-screen.tsx         # PerfilScreen: dueño de la barra de guardado unificada
    ├── account-card.tsx          # AccountCard: correo/estado/miembro desde/ID
    ├── session-card.tsx          # SessionCard: ThemeSegmented + cerrar sesión
    ├── clear-visited.tsx         # ClearVisited: variant 'section' | 'compact'
    └── my-tags-manager.tsx       # MyTagsManager: CRUD completo de etiquetas propias
```

## Flujo de datos

`src/app/(dashboard)/perfil/page.tsx` (Server Component delgado):
`requireProfile()` + `getRoleContext()` (roles asignados, ordenados) +
`getMyTags()`. Pasa `profile`/`roles`/`siteUrl` a `ProfileHeader`, y
`profile`/`updateProfile`/`updateSocial` a `PerfilScreen` (grid de dos
columnas: Datos personales + Redes a la izquierda, Cuenta + Sesión a la
derecha, con la barra de guardado sticky al fondo). `MyTagsManager` y
`ClearVisited` (`variant="section"`) van al pie, fuera del grid.

**Barra de guardado unificada**: `ProfilePersonalForm`/`ProfileSocialForm`
siguen con su propio `useFormAction`/submit — nada cambió del lado del
servidor (`actions/actions.ts` intacto). Cada form ahora acepta
`onDirtyChange?: (fields: string[]) => void` (llamado sincrónicamente desde
sus `onChange`, nunca desde un efecto) y un `formRef` para que
`PerfilScreen` pueda disparar `requestSubmit()` desde la barra. "Descartar"
incrementa un `resetToken` que se pasa como `key` a ambos forms — React los
remonta y su estado local vuelve a los valores derivados de `profile`, sin
tocar nada del servidor.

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
- Es dependencia de **`leads`**: `leads/components/lead-tags-panel.tsx`
  importa `createMyTag` desde `@/features/perfil/actions/tag-actions`.
- Es dependencia de **`configuracion`**: `lib/handle` (formato del handle, para
  el formulario de perfil público del equipo) y `hub/clear-visited-card.tsx`
  importa `ClearVisited` (`components/clear-visited.tsx`, submódulo
  concreto) — la lógica de "limpiar vistos" vive acá porque la action
  (`actions/visited-actions.ts`) es de esta feature.
- `getMyTags()` (aquí) y `getMyLeadTags()` (`leads/queries/lead-tags.ts`)
  ejecutan la misma query a `lead_tags` por separado en dos features —
  duplicación conocida, no unificada.

## Puntos de extensión

- **Ruta pública `/u/[handle]`**: no existe. Si se construye, `HandleChip`
  es el lugar natural para agregar el link de vuelta; las columnas
  `public_*` de `profiles` (`is_public_profile`, `public_title`,
  `public_specialties`, `public_started_at`, `public_whatsapp`,
  `public_sort_order`) ya existen en la BD sin usar en ningún lado del
  código — parecen haber sido pensadas justo para esto.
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
