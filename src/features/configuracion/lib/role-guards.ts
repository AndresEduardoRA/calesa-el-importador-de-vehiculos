/**
 * Las reglas que la base ya aplica, escritas una vez para que la interfaz
 * pueda **anticiparlas**: control deshabilitado + motivo visible, en vez de
 * dejar intentar y mostrar el error después.
 *
 * ⚠ Nada de acá es un control de seguridad. Las seis RPC del RBAC vuelven a
 * evaluar todo esto en la base y son las que deciden; si estas funciones se
 * equivocaran, lo que se pierde es la explicación anticipada, no el candado.
 *
 * El conjunto de claves que reciben viene de `getEffectivePermissions()` —la
 * puerta única del frontend—, mientras que la base compara contra los permisos
 * REALES. La asimetría es deliberada y cae siempre del lado seguro: estas
 * funciones pueden deshabilitar un control que el servidor habría aceptado,
 * nunca habilitar uno que va a rechazar. El detalle está en
 * `getRolesAdminData()`.
 *
 * Funciones puras, sin I/O y sin React: se usan desde componentes de cliente.
 */

/** Un rol, con lo mínimo que hace falta para decidir qué se puede tocar. */
export interface RoleGuardInput {
  key: string
  name: string
  isSystem: boolean
  /** `permisos(rol) ⊆ permisos(yo)` — §4.5, calculada en SQL. */
  isDominated: boolean
  userCount: number
}

/**
 * Las tres claves que el rol de sistema `owner` no puede perder (§9.1). El
 * refuerzo vive en un `CONSTRAINT TRIGGER` y además lo anticipa
 * `rbac_set_role_permissions()`; acá se anticipa una vez más, en el toggle.
 */
export const OWNER_LOCKED_KEYS: readonly string[] = [
  'rbac.role.read',
  'rbac.role.write',
  'rbac.user_role.write',
]

/**
 * Las claves que ningún rol puede dejar de tener: si el último rol que las
 * otorga las pierde, nadie podría volver a darlas, porque la dominancia de §4.5
 * exige tener una clave para otorgarla. Es el arreglo `v_protected_keys` del
 * guardián (`rbac_guard_permission_admin_exists` y `rbac_set_role_permissions`);
 * `role-guards.sql-parity.test.ts` lo fija contra el catálogo. Una clave nueva
 * entra en los dos lugares de la base y acá (docs/flujos-por-origen.md §6.6).
 */
export const PROTECTED_PERMISSION_KEYS: readonly string[] = [
  'logistics.state_config.write',
  'flows.parts.write',
  'flows.china.write',
]

/**
 * Las claves protegidas de las que `role` es el único portador: el guardián
 * rechazaría quitárselas (`23514`). `name` es el del catálogo de permisos.
 */
export function lastHolderKeys({
  role,
  roles,
  permissionNames,
}: {
  role: { id: string; permissionKeys: readonly string[] }
  roles: readonly { id: string; permissionKeys: readonly string[] }[]
  permissionNames: Readonly<Record<string, string>>
}): ReadonlyMap<string, string> {
  const out = new Map<string, string>()
  for (const key of PROTECTED_PERMISSION_KEYS) {
    const holds = role.permissionKeys.includes(key)
    const otherHolder = roles.some(
      (r) => r.id !== role.id && r.permissionKeys.includes(key),
    )
    if (holds && !otherHolder) {
      out.set(key, permissionNames[key] ?? key)
    }
  }
  return out
}

/** El permiso que gobierna toda la escritura de roles y de la matriz. */
export const ROLE_WRITE_KEY = 'rbac.role.write'

/** El permiso que gobierna asignar y quitar roles a personas. */
export const USER_ROLE_WRITE_KEY = 'rbac.user_role.write'

const NO_WRITE =
  'Necesitás el permiso "Administrar roles" (rbac.role.write) para editar esto.'

/** Por qué NO se puede marcar/desmarcar un permiso — o `null` si sí se puede. */
export function permissionDisabledReason({
  permissionKey,
  role,
  canWrite,
  myPermissionKeys,
  lastHolderOf,
}: {
  permissionKey: string
  /** El rol que se está editando, o `null` si es uno que todavía no existe. */
  role: RoleGuardInput | null
  canWrite: boolean
  /** Las claves que el usuario posee (`getEffectivePermissions()`). */
  myPermissionKeys: ReadonlySet<string>
  /**
   * Las claves protegidas de las que `role` es el último portador, con su
   * nombre (`lastHolderKeys`). Ausente = no se anticipa el guardián.
   */
  lastHolderOf?: ReadonlyMap<string, string>
}): string | null {
  if (!canWrite) {
    return NO_WRITE
  }

  // Dominancia "antes" (§4.5): si el rol ya contiene claves que no tengo, no
  // puedo tocarlo en absoluto. Sin esta condición, un admin podría vaciar el
  // rol `owner` — no escala, pero destruye el sistema.
  if (role && !role.isDominated) {
    return `No podés modificar "${role.name}": incluye permisos que vos no tenés. Solo se pueden administrar roles cuyo conjunto de permisos esté contenido en el propio (regla de dominancia).`
  }

  // El refuerzo de §9.1 sobre el rol `owner`. La comparación es contra el rol
  // que se está EDITANDO, no contra el rol de quien mira: es el mismo literal
  // que usa el CONSTRAINT TRIGGER (`r.key = 'owner' and r.is_system`), no una
  // decisión de permisos tomada por nombre de rol.
  if (
    role &&
    role.isSystem &&
    role.key === 'owner' &&
    OWNER_LOCKED_KEYS.includes(permissionKey)
  ) {
    return 'El rol Dueño no puede quedarse sin esta clave: es lo que garantiza que siempre exista alguien capaz de reparar el sistema de permisos.'
  }

  // El guardián de claves protegidas: anticipado, en vez del `23514` después de
  // guardar. Va antes de la dominancia «después» porque es la razón que
  // realmente frena al toggle.
  const lastHolderName = lastHolderOf?.get(permissionKey)
  if (lastHolderName != null) {
    return `Es el último rol con «${lastHolderName}»: nadie podría volver a otorgarla. Dásela primero a otro rol y después quitásela a este.`
  }

  // Dominancia "después" (§4.5): no se otorga lo que no se tiene.
  if (!myPermissionKeys.has(permissionKey)) {
    return 'No podés otorgar un permiso que vos no tenés.'
  }

  return null
}

/** Por qué NO se pueden editar los metadatos de un rol — o `null`. */
export function roleEditDisabledReason(
  role: RoleGuardInput,
  canWrite: boolean,
): string | null {
  if (!canWrite) {
    return NO_WRITE
  }
  if (!role.isDominated) {
    return `No podés editar "${role.name}": incluye permisos que vos no tenés (regla de dominancia).`
  }
  return null
}

/** Por qué NO se puede borrar un rol — o `null`. */
export function roleDeleteDisabledReason(
  role: RoleGuardInput,
  canWrite: boolean,
): string | null {
  if (!canWrite) {
    return NO_WRITE
  }
  if (role.isSystem) {
    return 'Los roles de sistema no se borran: hay funciones de notificación que nombran su clave literalmente y dejarían de avisar en silencio. Sí se les puede cambiar el nombre visible, el color y el orden.'
  }
  if (!role.isDominated) {
    return `No podés borrar "${role.name}": incluye permisos que vos no tenés (regla de dominancia).`
  }
  if (role.userCount > 0) {
    return `El rol está asignado a ${role.userCount} persona(s): quitáselo a todas antes de borrarlo.`
  }
  return null
}

/**
 * Por qué la `key` de un rol nunca se puede editar. Es un motivo, no una
 * condición: aplica a todos los roles, de sistema y aditivos.
 */
export const ROLE_KEY_IMMUTABLE_REASON =
  'La clave es inmutable: es lo que empareja la cookie de perspectiva con el rol. Cambiarla dejaría esas cookies apuntando a un rol inexistente. La etiqueta visible es el nombre, que sí se edita.'

/**
 * Advertencia anticipada del invariante anti-bloqueo (§9.1) al guardar la
 * matriz: quitar una clave `rbac.*` cuando queda poca gente capaz de
 * administrar permisos puede abortar la transacción entera.
 *
 * Es una **advertencia, no un candado**: quién queda como administrador
 * depende de qué personas tienen qué roles, y el veredicto real lo da el
 * `CONSTRAINT TRIGGER` al COMMIT. Acá solo se detecta la forma de la operación
 * que puede dispararlo.
 */
export function lockoutWarning({
  removedKeys,
  permissionAdminCount,
}: {
  removedKeys: readonly string[]
  permissionAdminCount: number
}): string | null {
  const removesAdmin = removedKeys.some(
    (k) => k === ROLE_WRITE_KEY || k === USER_ROLE_WRITE_KEY,
  )
  if (!removesAdmin || permissionAdminCount > 1) {
    return null
  }
  return `Estás quitando una clave de administración de permisos y hoy ${
    permissionAdminCount === 1
      ? 'solo una persona puede administrarlos'
      : 'ninguna persona puede administrarlos'
  }. Si la operación deja al sistema sin nadie capaz de hacerlo, la base la va a rechazar entera.`
}
