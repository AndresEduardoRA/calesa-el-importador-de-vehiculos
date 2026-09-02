import type { Profile, UserRole } from '@/types/database'

export type EquipoFilterValue = 'all' | 'blocked' | UserRole

/** Sin acentos y en minúscula, para que "Peñaloza" matchee "penaloza". */
function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/** Busca por nombre o correo, sin distinguir mayúsculas ni acentos. */
export function matchesEquipoSearch(user: Profile, search: string): boolean {
  const q = fold(search.trim())
  if (q === '') {
    return true
  }
  return fold(user.full_name).includes(q) || fold(user.email).includes(q)
}

/** `all` no filtra, `blocked` mira `is_blocked`, cualquier otro valor es una `role` key. */
export function matchesEquipoFilter(
  user: Profile,
  filter: EquipoFilterValue,
): boolean {
  if (filter === 'all') {
    return true
  }
  if (filter === 'blocked') {
    return user.is_blocked
  }
  return user.role === filter
}

export function filterEquipoUsers(
  users: Profile[],
  search: string,
  filter: EquipoFilterValue,
): Profile[] {
  return users.filter(
    (u) => matchesEquipoSearch(u, search) && matchesEquipoFilter(u, filter),
  )
}

export interface EquipoFilterCounts {
  all: number
  blocked: number
  byRole: Record<string, number>
}

/** Conteos por píldora, sobre la lista completa (no la ya filtrada por búsqueda). */
export function countEquipoUsers(users: Profile[]): EquipoFilterCounts {
  const byRole: Record<string, number> = {}
  let blocked = 0
  for (const u of users) {
    byRole[u.role] = (byRole[u.role] ?? 0) + 1
    if (u.is_blocked) {
      blocked += 1
    }
  }
  return { all: users.length, blocked, byRole }
}
