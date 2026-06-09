import { notFound } from "next/navigation";
import Link from "next/link";
import { Pencil, Wallet, History, MessageSquare } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { Card, PageHeader, BackLink, EmptyState } from "@/components/ui";
import { StateChanger } from "@/components/state-changer";
import {
  AddVehicleFollowUp,
  AddPayment,
  LeadLinker,
  DeleteVehicleButton,
} from "@/components/vehicle-detail-parts";
import {
  changeVehicleState,
  linkVehicleToLead,
  unlinkVehicleFromLead,
  addVehiclePayment,
  addVehicleFollowUp,
  deleteVehicle,
} from "../actions";
import {
  fmtUsd,
  fmtBob,
  fmtDate,
  fmtDateTime,
  followUpTypeLabel,
  paymentMethodLabel,
} from "@/lib/utils";
import { VehicleImageGallery } from "@/components/vehicle-image-gallery";
import type {
  Vehicle,
  StateRow,
  StateTransition,
  LeadSafe,
  VehiclePayment,
  VehicleFollowUp,
  StateHistory,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function VehicleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await requireProfile();
  const supabase = await createClient();
  const isOwner = profile.role === "owner";

  const { data: vehicle } = await supabase
    .from("vehicles")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle<Vehicle>();

  if (!vehicle) notFound();

  // Load all states + transitions for the vehicle workflow.
  const [{ data: states }, { data: transitions }] = await Promise.all([
    supabase
      .from("vehicle_states")
      .select("*")
      .order("sort_order")
      .returns<StateRow[]>(),
    supabase.from("vehicle_state_transitions").select("*").returns<StateTransition[]>(),
  ]);

  const allStates = states ?? [];
  const currentState =
    allStates.find((st) => st.id === vehicle.current_state_id) ?? null;

  // Allowed targets: configured transitions from current state, otherwise the
  // initial states (matching the RPC's behaviour when no state is set).
  let targets: StateRow[] = [];
  if (currentState) {
    const allowed = (transitions ?? [])
      .filter((t) => t.from_state_id === currentState.id)
      .map((t) => t.to_state_id);
    targets = allStates.filter((st) => allowed.includes(st.id));
  } else {
    targets = allStates.filter((st) => st.is_initial);
  }
  // Only show states this role may move to.
  targets = targets.filter(
    (st) => st.allowed_roles.length === 0 || st.allowed_roles.includes(profile.role),
  );

  // Accessible leads (for linking).
  const { data: leads } = await supabase
    .from("leads_safe")
    .select("id, full_name, type")
    .order("full_name")
    .returns<LeadSafe[]>();

  // Payments (owner only per RLS).
  let payments: VehiclePayment[] = [];
  if (isOwner) {
    const { data } = await supabase
      .from("vehicle_payments")
      .select("*")
      .eq("vehicle_id", id)
      .is("deleted_at", null)
      .order("payment_date", { ascending: false })
      .returns<VehiclePayment[]>();
    payments = data ?? [];
  }

  // Follow-ups + history.
  const [{ data: followUps }, { data: history }] = await Promise.all([
    supabase
      .from("vehicle_follow_ups")
      .select("*")
      .eq("vehicle_id", id)
      .is("deleted_at", null)
      .order("happened_at", { ascending: false })
      .returns<VehicleFollowUp[]>(),
    supabase
      .from("vehicle_state_history")
      .select("*")
      .eq("vehicle_id", id)
      .order("changed_at", { ascending: false })
      .returns<StateHistory[]>(),
  ]);

  const stateName = (sid: string | null) =>
    allStates.find((st) => st.id === sid)?.name ?? "—";

  const paidUsd = payments
    .filter((p) => p.is_confirmed)
    .reduce((a, p) => a + (p.amount_usd ?? 0), 0);

  const vehicleImages = [
    vehicle.image_url,
    vehicle.image_url_2,
    vehicle.image_url_3,
    vehicle.image_url_4,
    vehicle.image_url_5,
  ].filter((u): u is string => !!u);

  return (
    <div className="space-y-6">
      <BackLink href="/vehiculos" label="Inventario" />
      <PageHeader
        kicker={`Lote ${vehicle.lot}`}
        title={vehicle.name}
        subtitle={[
          vehicle.year,
          vehicle.color,
          vehicle.transmission,
          vehicle.location,
        ]
          .filter(Boolean)
          .join(" · ")}
        action={
          <div className="flex items-center gap-2">
            <Link href={`/vehiculos/${id}/editar`} className="btn btn-ghost btn-sm">
              <Pencil size={14} /> Editar
            </Link>
            {(isOwner || profile.role === "admin" || profile.id === vehicle.created_by) && (
              <DeleteVehicleButton onDelete={deleteVehicle.bind(null, id)} />
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left column */}
        <div className="space-y-6 lg:col-span-2">
          <Card className="overflow-hidden">
            <VehicleImageGallery
              images={vehicleImages}
              alt={vehicle.name}
              containerClassName="aspect-[16/9] w-full"
            />
            <div className="grid grid-cols-2 gap-px bg-[var(--color-line)] sm:grid-cols-3">
              <Spec label="Precio" value={fmtUsd(vehicle.price)} />
              <Spec label="Año" value={vehicle.year ?? "—"} />
              <Spec
                label="Fin subasta"
                value={vehicle.auction_end_at ? fmtDateTime(vehicle.auction_end_at) : "—"}
              />
            </div>
          </Card>

          {vehicle.auction_note && (
            <Card className="p-5">
              <p className="kicker mb-2">Nota de subasta</p>
              <p className="text-sm text-[var(--color-ink-soft)]">{vehicle.auction_note}</p>
            </Card>
          )}

          {vehicle.source_url && (
            <Card className="p-5">
              <p className="kicker mb-1">Origen</p>
              <a
                href={vehicle.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-sm text-(--color-copper) hover:underline"
              >
                {vehicle.source_url}
              </a>
            </Card>
          )}

          {/* Follow-ups */}
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold">
                <MessageSquare size={16} className="text-[var(--color-copper)]" /> Seguimiento
              </h2>
              <AddVehicleFollowUp action={addVehicleFollowUp.bind(null, id)} />
            </div>
            {followUps && followUps.length > 0 ? (
              <ul className="space-y-3">
                {followUps.map((f) => (
                  <li
                    key={f.id}
                    className="rounded border border-[var(--color-line)] bg-[var(--color-surface-2)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="badge">{followUpTypeLabel[f.type]}</span>
                      <span className="text-xs text-[var(--color-ink-faint)]">
                        {fmtDateTime(f.happened_at)}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-medium">{f.summary}</p>
                    {f.detail && (
                      <p className="mt-1 text-sm text-[var(--color-ink-soft)]">{f.detail}</p>
                    )}
                    {f.is_reminder && f.reminder_at && (
                      <p className="mt-2 text-xs text-[var(--color-copper)]">
                        ⏰ Recordatorio: {fmtDateTime(f.reminder_at)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--color-ink-faint)]">Sin notas todavía.</p>
            )}
          </Card>

          {/* Payments (owner only) */}
          {isOwner && (
            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-semibold">
                  <Wallet size={16} className="text-[var(--color-copper)]" /> Pagos
                </h2>
                {vehicle.current_lead_id && (
                  <AddPayment
                    action={addVehiclePayment.bind(null, id)}
                    leadId={vehicle.current_lead_id}
                  />
                )}
              </div>
              {!vehicle.current_lead_id ? (
                <p className="text-sm text-[var(--color-ink-faint)]">
                  Vincula un cliente para registrar pagos.
                </p>
              ) : payments.length > 0 ? (
                <>
                  <div className="mb-3 flex items-baseline gap-2">
                    <span className="kicker">Pagado (confirmado)</span>
                    <span className="tabular text-lg font-semibold text-[var(--color-pine)]">
                      {fmtUsd(paidUsd)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[var(--color-line)] text-left text-xs text-[var(--color-ink-faint)]">
                          <th className="py-2 pr-3 font-medium">Concepto</th>
                          <th className="py-2 pr-3 font-medium">Fecha</th>
                          <th className="py-2 pr-3 font-medium">Método</th>
                          <th className="py-2 pr-3 text-right font-medium">USD</th>
                          <th className="py-2 text-right font-medium">BOB</th>
                        </tr>
                      </thead>
                      <tbody>
                        {payments.map((p) => (
                          <tr key={p.id} className="border-b border-[var(--color-line)]/60">
                            <td className="py-2 pr-3">
                              {p.concept}
                              {!p.is_confirmed && (
                                <span className="ml-2 text-xs text-[var(--color-rust)]">
                                  pendiente
                                </span>
                              )}
                            </td>
                            <td className="py-2 pr-3 text-[var(--color-ink-soft)]">
                              {fmtDate(p.payment_date)}
                            </td>
                            <td className="py-2 pr-3 text-[var(--color-ink-soft)]">
                              {paymentMethodLabel[p.payment_method]}
                            </td>
                            <td className="tabular py-2 pr-3 text-right">
                              {p.amount_usd ? fmtUsd(p.amount_usd) : "—"}
                            </td>
                            <td className="tabular py-2 text-right">
                              {p.amount_bob ? fmtBob(p.amount_bob) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <p className="text-sm text-[var(--color-ink-faint)]">Sin pagos registrados.</p>
              )}
            </Card>
          )}
        </div>

        {/* Right column */}
        <div className="space-y-6">
          <Card className="p-5">
            <p className="kicker mb-3">Estado</p>
            <StateChanger
              current={currentState}
              targets={targets}
              onChange={changeVehicleState.bind(null, id)}
            />
          </Card>

          <Card className="p-5">
            <p className="kicker mb-3">Cliente</p>
            <LeadLinker
              leads={leads ?? []}
              currentLeadId={vehicle.current_lead_id}
              onLink={linkVehicleToLead.bind(null, id)}
              onUnlink={unlinkVehicleFromLead.bind(null, id)}
              canUnlink={
                profile.role === "owner" || profile.role === "admin" || true
              }
            />
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <History size={16} className="text-[var(--color-copper)]" /> Historial de estados
            </h2>
            {history && history.length > 0 ? (
              <ol className="space-y-3">
                {history.map((h) => (
                  <li key={h.id} className="flex gap-3 text-sm">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-copper)]" />
                    <div>
                      <p>
                        <span className="text-[var(--color-ink-faint)]">
                          {stateName(h.from_state_id)}
                        </span>{" "}
                        → <span className="font-medium">{stateName(h.to_state_id)}</span>
                      </p>
                      <p className="text-xs text-[var(--color-ink-faint)]">
                        {fmtDateTime(h.changed_at)}
                      </p>
                      {h.note && (
                        <p className="mt-0.5 text-xs text-[var(--color-ink-soft)]">{h.note}</p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-[var(--color-ink-faint)]">Sin cambios de estado.</p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-[var(--color-surface)] px-4 py-3">
      <p className="text-xs text-[var(--color-ink-faint)]">{label}</p>
      <p className="tabular mt-0.5 text-sm font-medium">{value}</p>
    </div>
  );
}
