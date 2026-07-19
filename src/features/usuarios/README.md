# Usuarios

## Propósito

Página de gestión del equipo (`/usuarios`): lista todos los perfiles, permite
a un `owner` cambiar roles y bloquear/desbloquear usuarios, y a
`admin`/`owner` reasignar los leads de un asesor saliente a otro (o al
"Importador", el perfil receptor por defecto).

## Estructura de carpetas

```
usuarios/
├── types.ts                      # ActionResult (compartido por los 2 componentes)
├── actions.ts                    # setUserRole, setUserBlocked, reassignAdvisor, setImporterProfile
├── queries/
│   └── usuarios-list.ts          # getUsuariosData (server-only): profiles + importer_profile_id
└── components/
    ├── user-row.tsx              # UserRow: fila con selector de rol + bloquear/desbloquear
    └── advisor-reassign.tsx      # AdvisorReassignPanel: elegir "Importador" + reasignar/dar de baja
```

## Flujo de datos

`src/app/(dashboard)/usuarios/page.tsx`: `requireRole('admin', 'owner')` +
`getPerspective()` para saber si la vista activa es de dueño o admin, luego
`getUsuariosData()` (`queries/usuarios-list.ts`) trae todos los `profiles` y
el `importer_profile_id` actual en paralelo. La página decide `canManage`
(solo `owner`) y pasa las 4 server actions de `actions.ts` directamente como
props (sin bind) a `UserRow` (una por usuario) y `AdvisorReassignPanel`.

Cada action llama a un RPC (`set_user_role`, `set_user_blocked`,
`reassign_advisor`) o hace un `update` directo (`setImporterProfile`), y
termina con `revalidatePath('/usuarios')`; los componentes cliente además
llaman `router.refresh()` tras éxito.

## Componentes/hooks principales

- **`user-row.tsx` (`UserRow`)** — selector de rol (deshabilitado si no
  `canManage` o es uno mismo) + botón bloquear/desbloquear (pide motivo al
  bloquear vía `usePrompt`).
- **`advisor-reassign.tsx` (`AdvisorReassignPanel`)** — dos formularios: fijar
  el "Importador" (perfil receptor por defecto al dar de baja un asesor sin
  destino explícito) y reasignar/dar de baja un asesor puntual.

## Dependencias

- **`@/features/auth/lib/auth`** (`requireRole`) en la página de ruta.
- **`@/components/ui`** — `Field`, `PageHeader`, `Card`, `use-confirm`
  (`useConfirm`/`usePrompt`).
- No consume ni es consumida por otras features de `src/features/`.

## Puntos de extensión

- **Nuevo campo editable por fila de usuario**: `components/user-row.tsx` +
  nueva action en `actions.ts` (seguir el patrón RPC + `revalidatePath`).
- **Nueva regla de quién puede gestionar qué**: la lógica de permisos vive
  en la página (`canManage`/`isAdmin`), no en los componentes — ahí se decide
  qué props reciben.
- **Cambiar cómo se elige el destino al reasignar**: `advisor-reassign.tsx`
  (`handleReassign`) + RPC `reassign_advisor` (parámetro `p_to_advisor_id`
  opcional; si no se pasa, la BD usa el importador o el dueño más antiguo).
