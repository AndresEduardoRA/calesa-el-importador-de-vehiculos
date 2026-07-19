# Perfil

## Propósito

Página de perfil del usuario autenticado (`/perfil`): editar datos
personales/avatar, redes sociales, ver un resumen de cuenta de solo lectura, y
gestionar "mis etiquetas" (`lead_tags` propias, usadas para clasificar leads).

## Estructura de carpetas

```
perfil/
├── queries/
│   └── tags.ts                   # getMyTags (server-only)
├── actions/
│   ├── actions.ts                # updateProfile, updateSocial
│   └── tag-actions.ts            # createMyTag, updateMyTag, deleteMyTag
└── components/
    ├── profile-form.tsx          # ProfilePersonalForm + ProfileSocialForm (2 formularios relacionados)
    └── my-tags-manager.tsx       # MyTagsManager: CRUD completo de etiquetas propias
```

## Flujo de datos

`src/app/(dashboard)/perfil/page.tsx` (Server Component, no delgada — define
inline `SectionCard`/`InfoRow`/`SocialLink` y todo el bloque de resumen de
cuenta de solo lectura, ver Puntos de extensión): `requireProfile()` +
`getMyTags()` (`queries/tags.ts`). Pasa `updateProfile`/`updateSocial`
(`actions/actions.ts`) a `ProfilePersonalForm`/`ProfileSocialForm`, y
`myTags` a `MyTagsManager` (que internamente llama
`createMyTag`/`updateMyTag`/`deleteMyTag` de `actions/tag-actions.ts`). Todas
las actions hacen `revalidatePath('/perfil')`; los formularios usan
`router.refresh()` tras éxito.

## Componentes/hooks principales

- **`profile-form.tsx`** — `ProfilePersonalForm` (avatar con recorte/resize a
  webp vía `@/lib/supabase/avatar`, nombre, teléfono con código de país,
  handle, bio, dirección) y `ProfileSocialForm` (7 redes/sitio web). Comparten
  helpers internos (`useFormAction`, `FormFooter`) — un solo archivo porque
  son dos formularios chicos y relacionados, no ameritó dividirlos.
- **`my-tags-manager.tsx` (`MyTagsManager`)** — CRUD completo de etiquetas
  (crear/editar/eliminar con modales), usa `ColorPicker`/`TagPill` de
  `@/components/ui`.

## Dependencias

- **`@/components/ui`** — `Card`, `RoleBadge`, `ColorPicker`, `TagPill`,
  `Modal`, `country-dial-code-select`.
- **`@/lib/supabase/avatar`** (`resizeToWebp`, `uploadAvatar`).
- Es dependencia de **`leads`**: `leads/components/lead-tags-panel.tsx`
  importa `createMyTag` desde `@/features/perfil/actions/tag-actions` para
  crear etiquetas al vuelo desde el detalle de un lead (dependencia real,
  `leads` no se tocó en este refactor).
- `getMyTags()` (aquí) y `getMyLeadTags()` (`leads/queries/lead-tags.ts`)
  ejecutan la misma query a `lead_tags` por separado en dos features —
  duplicación conocida, no unificada por tocar `leads`.

## Puntos de extensión

- **Nuevo campo de perfil**: `profile-form.tsx` (input) → `actions/actions.ts`
  (`updateProfile`/`updateSocial`, columna ya viene con `select('*')` desde
  `requireProfile()`) → si es de solo lectura, agregar un `InfoRow` en
  `perfil/page.tsx`.
- **Bloque de resumen de cuenta** (columna derecha de la página): vive
  entero en `perfil/page.tsx` (`SectionCard`/`InfoRow`/`SocialLink`), no en la
  feature — candidato a mover a `perfil/components/` si crece, no se tocó en
  este refactor por ser un cambio estructural mayor al alcance ligero.
- **Nueva acción sobre etiquetas**: `actions/tag-actions.ts` (seguir el
  patrón `revalidatePath('/perfil')`) + UI en `my-tags-manager.tsx`.
