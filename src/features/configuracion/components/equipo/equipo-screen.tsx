'use client'

import { useMemo, useState } from 'react'
import { GitCompareArrows, UserPlus } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { useMediaQuery } from '@/hooks/use-media-query'
import {
  countEquipoUsers,
  filterEquipoUsers,
  type EquipoFilterValue,
} from '@/features/configuracion/lib/equipo-filters'
import type { EquipoActionResult } from '@/features/configuracion/actions/equipo-actions'
import type { InvitationActionResult } from '@/features/configuracion/actions/invitation-actions'
import type { PendingInvitationsPage } from '@/features/configuracion/queries/invitations'
import type { PublicProfileInput } from '@/features/configuracion/lib/public-profile'
import type { RoleActionResult } from '@/features/configuracion/actions/role-actions'
import type { RoleFormSubmit } from '@/features/configuracion/components/roles/role-form-modal'
import type { AssignableRole } from '@/features/configuracion/queries/equipo'
import type { Profile } from '@/types/database'
import { EquipoFilters } from './equipo-filters'
import { EquipoTable } from './equipo-table'
import { EquipoCardList } from './equipo-card-list'
import { PersonDrawer } from './person-drawer'
import { ImporterModal } from './importer-modal'
import { InviteMemberModal } from './invite-member-modal'
import { PendingInvitations } from './pending-invitations'

export function EquipoScreen({
  currentUserId,
  canManageRoles,
  canCreateRoles,
  canBlock,
  canManage,
  canManagePublicProfile,
  canInvite,
  users,
  roles,
  assignments,
  permissionAdminCount,
  importerProfileId,
  leadCounts,
  invitations,
  onInvite,
  onResendInvitation,
  onRevokeInvitation,
  onGrantRole,
  onRevokeRole,
  onCreateRole,
  onSetBlocked,
  onReassignAdvisor,
  onSetImporter,
  onSetPublicProfile,
  onUpdatePublicProfile,
}: {
  currentUserId: string
  canManageRoles: boolean
  /** El usuario posee `rbac.role.write` — puede crear un rol aditivo nuevo. */
  canCreateRoles: boolean
  /** Los admins pueden bloquear/desbloquear, además del dueño. */
  canBlock: boolean
  /** Owner-only: reasignación de leads y dar de baja. */
  canManage: boolean
  /** Puede prender/apagar el perfil público (misma población que canBlock). */
  canManagePublicProfile: boolean
  /** Tiene `rbac.user_role.write`: puede invitar, reenviar y revocar. */
  canInvite: boolean
  users: Profile[]
  roles: AssignableRole[]
  assignments: Record<string, string[]>
  permissionAdminCount: number
  importerProfileId: string | null
  leadCounts: Record<string, number>
  /** Las invitaciones pendientes (null si no puede verlas). */
  invitations: PendingInvitationsPage | null
  onInvite: (email: string, roleId: string) => Promise<InvitationActionResult>
  onResendInvitation: (id: string) => Promise<InvitationActionResult>
  onRevokeInvitation: (id: string) => Promise<InvitationActionResult>
  onGrantRole: (userId: string, roleId: string) => Promise<EquipoActionResult>
  onRevokeRole: (userId: string, roleId: string) => Promise<EquipoActionResult>
  onCreateRole: (input: RoleFormSubmit) => Promise<RoleActionResult>
  onSetBlocked: (
    id: string,
    blocked: boolean,
    reason: string | null,
  ) => Promise<EquipoActionResult>
  onReassignAdvisor: (
    advisorId: string,
    toAdvisorId: string | null,
  ) => Promise<EquipoActionResult>
  onSetImporter: (profileId: string | null) => Promise<EquipoActionResult>
  onSetPublicProfile: (
    userId: string,
    isPublic: boolean,
  ) => Promise<EquipoActionResult>
  onUpdatePublicProfile: (
    userId: string,
    input: PublicProfileInput,
  ) => Promise<EquipoActionResult>
}) {
  const isMobile = useMediaQuery('(max-width: 767px)')

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<EquipoFilterValue>('all')
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [importerModalOpen, setImporterModalOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)

  const systemRoles = useMemo(
    () =>
      roles.filter((r) => r.isSystem).sort((a, b) => a.sortOrder - b.sortOrder),
    [roles],
  )

  const filtered = useMemo(
    () => filterEquipoUsers(users, search, filter),
    [users, search, filter],
  )
  const counts = useMemo(() => countEquipoUsers(users), [users])

  // Se deriva de `users` (la lista completa), no de `filtered`: si la
  // búsqueda excluye a la persona abierta, el drawer sigue mostrándola.
  const selectedUser = users.find((u) => u.id === selectedUserId) ?? null

  const allAdvisors = useMemo(
    () => users.filter((u) => u.is_active && !u.is_blocked),
    [users],
  )
  const importer = allAdvisors.find((u) => u.id === importerProfileId)

  const bannerVisible = canManageRoles && permissionAdminCount <= 1

  const emptyReason: 'search' | 'filter' | null =
    filtered.length > 0 ? null : search.trim() !== '' ? 'search' : 'filter'

  return (
    <div className="space-y-4">
      {bannerVisible && (
        <Card className="border-(--color-rust) p-4 text-sm">
          <p className="font-medium">
            {permissionAdminCount === 1
              ? 'Solo una persona puede administrar permisos.'
              : 'Nadie puede administrar permisos.'}
          </p>
          <p className="mt-1 text-(--color-ink-soft)">
            Cualquier operación que se lo quite a la última —quitarle el rol o
            bloquearla— va a ser rechazada por la base de datos, y la
            transacción entera se aborta. Conviene que haya al menos dos.
          </p>
        </Card>
      )}

      {canInvite && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="btn btn-copper btn-sm"
            data-testid="invite-person"
          >
            <UserPlus size={14} />
            Invitar persona
          </button>
        </div>
      )}

      {canInvite && invitations && (
        <PendingInvitations
          data={invitations}
          roles={roles}
          people={users}
          onResend={onResendInvitation}
          onRevoke={onRevokeInvitation}
        />
      )}

      <EquipoFilters
        search={search}
        onSearchChange={setSearch}
        filter={filter}
        onFilterChange={setFilter}
        systemRoles={systemRoles}
        counts={counts}
      />

      {emptyReason ? (
        <div className="rounded-2xl border border-dashed border-(--color-line-strong) p-8 text-center">
          <p className="text-sm text-(--color-ink-soft)">
            {emptyReason === 'search'
              ? `Sin resultados para «${search}».`
              : 'Nadie con este filtro.'}
          </p>
          <button
            type="button"
            onClick={() =>
              emptyReason === 'search' ? setSearch('') : setFilter('all')
            }
            className="btn btn-ghost btn-sm mt-2"
          >
            {emptyReason === 'search' ? 'Limpiar búsqueda' : 'Ver todos'}
          </button>
        </div>
      ) : isMobile ? (
        <EquipoCardList
          rows={filtered}
          roles={roles}
          currentUserId={currentUserId}
          leadCounts={leadCounts}
          onRowClick={setSelectedUserId}
        />
      ) : (
        <EquipoTable
          rows={filtered}
          roles={roles}
          assignments={assignments}
          leadCounts={leadCounts}
          currentUserId={currentUserId}
          onRowClick={setSelectedUserId}
        />
      )}

      {canManage && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-(--color-line-strong) bg-(--color-surface-2)/40 p-3.5">
          <GitCompareArrows
            size={16}
            className="shrink-0 text-(--color-ink-faint)"
          />
          <p className="flex-1 text-[13px] text-(--color-ink-soft)">
            Los leads de un asesor dado de baja pasan a{' '}
            <strong className="text-(--color-ink)">
              {importer?.full_name ?? 'el dueño más antiguo'}
            </strong>
            .
          </p>
          <button
            type="button"
            onClick={() => setImporterModalOpen(true)}
            className="btn btn-ghost btn-sm"
          >
            Cambiar receptor
          </button>
        </div>
      )}

      <PersonDrawer
        user={selectedUser}
        onClose={() => setSelectedUserId(null)}
        currentUserId={currentUserId}
        canManageRoles={canManageRoles}
        canCreateRoles={canCreateRoles}
        canBlock={canBlock}
        canManage={canManage}
        canManagePublicProfile={canManagePublicProfile}
        roles={roles}
        assignments={assignments}
        permissionAdminCount={permissionAdminCount}
        leadCounts={leadCounts}
        advisors={allAdvisors}
        onGrantRole={onGrantRole}
        onRevokeRole={onRevokeRole}
        onCreateRole={onCreateRole}
        onSetBlocked={onSetBlocked}
        onReassignAdvisor={onReassignAdvisor}
        onSetPublicProfile={onSetPublicProfile}
        onUpdatePublicProfile={onUpdatePublicProfile}
      />

      {canInvite && (
        <InviteMemberModal
          open={inviteOpen}
          onClose={() => setInviteOpen(false)}
          roles={roles}
          onInvite={onInvite}
        />
      )}

      {canManage && (
        <ImporterModal
          open={importerModalOpen}
          onClose={() => setImporterModalOpen(false)}
          advisors={allAdvisors}
          currentImporterId={importerProfileId}
          onSetImporter={onSetImporter}
        />
      )}
    </div>
  )
}
