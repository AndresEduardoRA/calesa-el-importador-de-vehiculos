# Usuarios

## Propósito

Página de gestión del equipo (`/usuarios`): lista todos los perfiles, asigna
**roles** a las personas, bloquea/desbloquea usuarios y reasigna los leads de
un asesor saliente a otro (o al "Importador", el perfil receptor por defecto).

La asignación de roles vive acá —y no en `configuracion`— porque la membresía
es un atributo del usuario. La **definición** de los roles (qué permisos tiene
cada uno) vive en `configuracion`, en `/configuracion/roles`.

## Estructura de carpetas

```
usuarios/
├── types.ts                      # ActionResult + AssignableRole (compartidos por los componentes)
├── actions.ts                    # grantRole, revokeRole, setUserBlocked, reassignAdvisor, setImporterProfile
├── queries/
│   └── usuarios-list.ts          # getUsuariosData (server-only): profiles + roles + asignaciones + importer
└── components/
    ├── user-row.tsx              # UserRow: identidad + roles + bloquear/desbloquear
    ├── user-roles-editor.tsx     # UserRolesEditor: rol base (select) + roles aditivos (píldoras)
    └── advisor-reassign.tsx      # AdvisorReassignPanel: elegir "Importador" + reasignar/dar de baja
```

## Flujo de datos

`src/app/(dashboard)/usuarios/page.tsx`: `requireRole('admin', 'owner')`,
`getEffectivePermissions()` y `getPerspective()`, luego `getUsuariosData()`
(`queries/usuarios-list.ts`), que trae en paralelo los `profiles`, el catálogo
de roles con su **dominancia**, quién tiene qué rol, el `importer_profile_id`
y `rbac_permission_admin_count()`. La página pasa las server actions
directamente como props (sin bind) a `UserRow` (una por usuario) y
`AdvisorReassignPanel`.

Cada action llama a un RPC (`rbac_grant_role`, `rbac_revoke_role`,
`set_user_blocked`, `reassign_advisor`) o hace un `update` directo
(`setImporterProfile`), y termina con `revalidatePath('/usuarios')`; los
componentes cliente además llaman `router.refresh()` tras éxito.

### Quién puede qué, y con qué criterio

- **Asignar/quitar roles** → clave de permiso `rbac.user_role.write`, resuelta
  por `getEffectivePermissions()`. Con el seed vigente la tienen dueño y
  admin, que es la misma población que la base ya habilitaba.
- **Bloquear/desbloquear** y **reasignar asesores** → siguen expresados por
  rol (`owner`, `admin`): no tienen clave de permiso todavía, llegan con las
  Fases 4–7 del RBAC, hoy diferidas.

## Roles: base y aditivos

`UserRolesEditor` distingue los dos mecanismos, porque la base los trata
distinto:

|            | Rol base                                            | Roles aditivos                                          |
| ---------- | --------------------------------------------------- | ------------------------------------------------------- |
| Cuáles     | los 3 de sistema                                    | los creados en `/configuracion/roles`                   |
| Control    | un `<select>`                                       | píldoras (`TagPill`) con "+" para sumar                 |
| Al asignar | **reemplaza** al anterior (escribe `profiles.role`) | se suma                                                 |
| Al quitar  | no se quita: se reemplaza                           | se quita con la ✕                                       |
| Primario   | sí                                                  | **no puede serlo** mientras `profiles.role` sea el enum |

Tres reglas que la interfaz anticipa en vez de dejar fallar:

1. **Cambiar el rol base reemplaza.** La confirmación dice con qué permisos
   queda la persona y qué roles adicionales conserva. La versión ingenua de
   esto —acumular— dejaba a un admin degradado a asesor con sus permisos.
2. **Solo se ofrecen roles dominados** (`permisos(rol) ⊆ permisos(yo)`, §4.5).
   El resto aparece deshabilitado con el motivo, no oculto.
3. **El invariante anti-bloqueo** (§9.1) aborta cualquier transacción que deje
   al sistema sin nadie capaz de administrar permisos. Si solo queda una
   persona, la página lo avisa arriba y la confirmación de quitar un rol lo
   repite.

## Componentes/hooks principales

- **`user-row.tsx` (`UserRow`)** — identidad, `UserRolesEditor` y el botón
  bloquear/desbloquear (pide motivo al bloquear vía `usePrompt`). No decide
  nada de permisos: recibe `canBlock` / `canManageRoles` ya resueltos.
- **`user-roles-editor.tsx` (`UserRolesEditor`)** — rol base + píldoras de
  roles aditivos, con `rbac_grant_role` / `rbac_revoke_role` detrás.
- **`advisor-reassign.tsx` (`AdvisorReassignPanel`)** — dos formularios: fijar
  el "Importador" (perfil receptor por defecto al dar de baja un asesor sin
  destino explícito) y reasignar/dar de baja un asesor puntual.

## Dependencias

- **`@/features/auth/lib/auth`** (`requireRole`) en la página de ruta.
- **`@/features/auth/lib/permissions`** (`getEffectivePermissions`) para
  `rbac.user_role.write`, y **`@/features/auth/lib/roles`**
  (`getRoleContext`) para la dominancia del catálogo.
- **`@/components/ui`** — `Field`, `PageHeader`, `Card`, `TagPill`,
  `use-confirm` (`useConfirm`/`usePrompt`).
- La **definición** de los roles vive en `configuracion`
  (`/configuracion/roles`); acá solo se asignan.

## Puntos de extensión

- **Nuevo campo editable por fila de usuario**: `components/user-row.tsx` +
  nueva action en `actions.ts` (seguir el patrón RPC + `revalidatePath`).
- **Nueva regla de quién puede gestionar qué**: la lógica vive en la página
  (`canManageRoles` por clave, `canBlock` por rol), no en los componentes —
  ahí se decide qué props reciben.
- **Nuevo rol asignable**: no se toca código. Se crea en
  `/configuracion/roles` y aparece solo, para todo el que lo domine.
- **Cambiar cómo se elige el destino al reasignar**: `advisor-reassign.tsx`
  (`handleReassign`) + RPC `reassign_advisor` (parámetro `p_to_advisor_id`
  opcional; si no se pasa, la BD usa el importador o el dueño más antiguo).
