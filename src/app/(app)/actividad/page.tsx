import { Activity } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageHeader, Card, EmptyState } from "@/components/ui";
import { FilterBar } from "@/components/filter-bar";
import { PaginationBar } from "@/components/pagination";
import { AuditActionSelect, ACTION_LABELS } from "@/components/audit-action-select";
import { fmtDateTime, normalizeSearch } from "@/lib/utils";
import type { AuditLog, LogAction } from "@/types/database";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const SEARCH_CAP = 500;

type AuditLogRow = AuditLog & {
  actor: { full_name: string } | null;
};

const TABLE_LABELS: Record<string, string> = {
  vehicles: "Vehículos",
  leads: "Leads",
  vehicle_payments: "Pagos",
  follow_ups: "Seguimientos",
  vehicle_follow_ups: "Notas vehículo",
  quotes: "Cotizaciones",
  profiles: "Usuarios",
  app_settings: "Configuración",
  lead_state_history: "Estado lead",
  vehicle_state_history: "Estado vehículo",
  lead_advisors: "Acceso lead",
  vehicle_state_transitions: "Transiciones",
  lead_state_transitions: "Transiciones lead",
};

const IDENTIFYING_KEYS = [
  "name", "full_name", "lot", "concept", "summary", "title", "handle", "label",
];

function summarize(row: AuditLog): string {
  if (row.action.endsWith("_updated") && row.old_data && row.new_data) {
    const nd = row.new_data;
    const od = row.old_data;
    const changed = Object.keys(nd).filter(
      (k) => JSON.stringify(nd[k]) !== JSON.stringify(od[k]),
    );
    if (changed.length > 0) return changed.slice(0, 4).join(", ");
  }
  const data = row.new_data ?? row.old_data;
  if (!data) return "—";
  const idKey = IDENTIFYING_KEYS.find((k) => data[k] != null);
  if (idKey) return String(data[idKey]);
  return Object.keys(data).slice(0, 3).join(", ") || "—";
}

function actionStyle(action: LogAction): React.CSSProperties {
  if (
    action.endsWith("_created") ||
    action.endsWith("_linked") ||
    action === "login"
  ) {
    return { background: "var(--color-pine)", color: "#fff", borderColor: "transparent" };
  }
  if (
    action.endsWith("_deleted") ||
    action.endsWith("_unlinked") ||
    action === "user_blocked" ||
    action === "logout"
  ) {
    return { background: "var(--color-rust)", color: "#fff", borderColor: "transparent" };
  }
  return { background: "var(--color-copper)", color: "#fff", borderColor: "transparent" };
}

export default async function ActividadPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; accion?: string; page?: string }>;
}) {
  await requireRole("owner", "admin");
  const sp = await searchParams;
  const { q, accion, page: pageParam } = sp;
  const lq = q ? normalizeSearch(q.trim()) : "";
  const supabase = await createClient();

  let rows: AuditLogRow[] | null = null;
  let total = 0;
  let page = 1;
  let fetchError: { message: string } | null = null;

  if (lq) {
    // Free-text search includes actor.full_name (a join field) so we fetch a
    // capped batch and filter client-side. Pagination is disabled while searching.
    let query = supabase
      .from("audit_logs")
      .select("*, actor:profiles!actor_id(full_name)")
      .order("created_at", { ascending: false })
      .limit(SEARCH_CAP);

    if (accion) query = query.eq("action", accion);

    const { data, error } = await query;
    fetchError = error;
    const all = data as AuditLogRow[] | null;
    rows = all?.filter(
      (r) =>
        normalizeSearch(r.action).includes(lq) ||
        normalizeSearch(r.target_table ?? "").includes(lq) ||
        normalizeSearch(r.target_id ?? "").includes(lq) ||
        normalizeSearch(r.actor?.full_name ?? "").includes(lq),
    ) ?? null;
    total = rows?.length ?? 0;
  } else {
    page = Math.max(1, parseInt(pageParam ?? "1", 10) || 1);
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let query = supabase
      .from("audit_logs")
      .select("*, actor:profiles!actor_id(full_name)", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (accion) query = query.eq("action", accion);

    const { data, count, error } = await query;
    fetchError = error;
    rows = data as AuditLogRow[] | null;
    total = count ?? 0;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Administración"
        title="Actividad"
        subtitle="Registro de auditoría del sistema."
      />

      <div className="flex flex-wrap gap-3">
        <div className="min-w-0 flex-1">
          <FilterBar placeholder="Buscar por actor, tabla o ID…" />
        </div>
        <AuditActionSelect />
      </div>

      {lq && total >= SEARCH_CAP && (
        <p className="text-xs text-(--color-ink-faint)">
          Mostrando hasta {SEARCH_CAP} resultados. Usa términos más específicos para acotar.
        </p>
      )}

      {fetchError ? (
        <EmptyState
          icon={<Activity size={32} />}
          title="Error al cargar"
          description={fetchError.message}
        />
      ) : !rows || rows.length === 0 ? (
        <EmptyState
          icon={<Activity size={32} />}
          title="Sin registros"
          description={
            lq || accion
              ? "No hay registros que coincidan."
              : "Aún no hay actividad registrada."
          }
        />
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-(--color-line) text-left text-xs text-(--color-ink-faint)">
                    <th className="px-4 py-3 font-medium">Fecha</th>
                    <th className="px-4 py-3 font-medium">Acción</th>
                    <th className="px-4 py-3 font-medium">Actor</th>
                    <th className="px-4 py-3 font-medium">Entidad</th>
                    <th className="px-4 py-3 font-medium">ID</th>
                    <th className="px-4 py-3 font-medium">Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-(--color-line)/60 hover:bg-(--color-surface-2)"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-(--color-ink-soft)">
                        {fmtDateTime(row.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="badge" style={actionStyle(row.action)}>
                          {ACTION_LABELS[row.action] ?? row.action}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {row.actor?.full_name ?? (
                          <span className="text-(--color-ink-faint)">Sistema</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-(--color-ink-soft)">
                        {TABLE_LABELS[row.target_table ?? ""] ?? row.target_table ?? "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-(--color-ink-faint)">
                        {row.target_id ? row.target_id.slice(0, 8) + "…" : "—"}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-(--color-ink-soft)">
                        {summarize(row)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {!lq && (
            <PaginationBar
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              searchParams={sp}
              basePath="/actividad"
            />
          )}
        </>
      )}
    </div>
  );
}
