"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, ChevronRight, Car, User2 } from "lucide-react";
import Link from "next/link";
import type { StateRow, StateTransition, Opportunity, OpportunityStatus } from "@/types/database";

type OppFull = Opportunity & {
  leadName: string;
  leadId: string;
  vehicleName: string | null;
  vehicleId: string | null;
  vehicleStateName: string | null;
  vehicleStateColor: string | null;
};

const STATUS_DOT: Record<OpportunityStatus, string> = {
  open: "bg-(--color-pine)",
  won: "bg-(--color-pine)",
  lost: "bg-(--color-rust)",
  cancelled: "bg-(--color-ink-faint)",
};

export function OpportunitiesBoard({
  opportunities,
  states,
  transitions,
  role,
  onChangeState,
}: {
  opportunities: OppFull[];
  states: StateRow[];
  transitions: StateTransition[];
  role: string;
  onChangeState: (
    oppId: string,
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>;
}) {
  const router = useRouter();
  const [dragging, setDragging] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function getTargets(opp: OppFull): StateRow[] {
    if (!opp.current_state_id) return states.filter((s) => s.is_initial);
    const allowed = transitions
      .filter((t) => t.from_state_id === opp.current_state_id)
      .map((t) => t.to_state_id);
    return states
      .filter((s) => allowed.includes(s.id))
      .filter((s) => s.allowed_roles.length === 0 || s.allowed_roles.includes(role as never));
  }

  async function moveTo(oppId: string, toStateId: string) {
    setBusy(oppId);
    setError(null);
    const res = await onChangeState(oppId, toStateId, null);
    setBusy(null);
    if (res.error) { setError(res.error); return; }
    router.refresh();
  }

  // Bucket by state; no-state goes to a synthetic "Sin etapa" column
  const NO_STATE = "__no_state__";
  const colIds = [NO_STATE, ...states.map((s) => s.id)];
  const byState = new Map<string, OppFull[]>(colIds.map((id) => [id, []]));
  for (const opp of opportunities) {
    const key = opp.current_state_id ?? NO_STATE;
    if (!byState.has(key)) byState.set(key, []);
    byState.get(key)!.push(opp);
  }

  const visibleCols = colIds.filter((id) => {
    if (id === NO_STATE) return (byState.get(NO_STATE)?.length ?? 0) > 0;
    return true;
  });

  return (
    <div className="space-y-3">
      {error && (
        <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
          {error}
        </p>
      )}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {visibleCols.map((colId) => {
          const st = colId === NO_STATE ? null : states.find((s) => s.id === colId);
          const cards = byState.get(colId) ?? [];
          return (
            <div
              key={colId}
              className="flex w-64 shrink-0 flex-col rounded-xl border border-(--color-line) bg-(--color-surface-2)"
              onDragOver={(e) => e.preventDefault()}
              onDrop={async (e) => {
                e.preventDefault();
                const oppId = e.dataTransfer.getData("oppId");
                if (!oppId || colId === NO_STATE) return;
                const opp = opportunities.find((o) => o.id === oppId);
                if (!opp) return;
                const targets = getTargets(opp);
                if (targets.some((t) => t.id === colId)) {
                  await moveTo(oppId, colId);
                }
                setDragging(null);
              }}
            >
              {/* Column header */}
              <div
                className="flex items-center gap-2 rounded-t-xl border-b border-(--color-line) px-3 py-2.5"
                style={st ? { borderTopColor: st.color ?? undefined, borderTopWidth: 3 } : {}}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: st?.color ?? "var(--color-ink-faint)" }}
                />
                <span className="flex-1 truncate text-sm font-semibold">
                  {st?.name ?? "Sin etapa"}
                </span>
                <span className="rounded-full bg-(--color-surface) px-1.5 py-0.5 text-[11px] font-medium text-(--color-ink-faint)">
                  {cards.length}
                </span>
              </div>

              {/* Cards */}
              <div className="flex flex-col gap-2 overflow-y-auto p-2" style={{ maxHeight: "70vh" }}>
                {cards.length === 0 ? (
                  <p className="py-4 text-center text-xs text-(--color-ink-faint)">Vacío</p>
                ) : (
                  cards.map((opp) => {
                    const targets = getTargets(opp);
                    const isBusy = busy === opp.id;
                    const isDragging = dragging === opp.id;
                    return (
                      <div
                        key={opp.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("oppId", opp.id);
                          setDragging(opp.id);
                        }}
                        onDragEnd={() => setDragging(null)}
                        className={`rounded-lg border border-(--color-line) bg-(--color-surface) p-2.5 transition-opacity ${isDragging ? "opacity-40" : ""}`}
                      >
                        {/* Lead */}
                        <Link
                          href={`/leads/${opp.leadId}`}
                          className="flex items-center gap-1 text-sm font-medium hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <User2 size={12} className="shrink-0 text-(--color-ink-faint)" />
                          <span className="truncate">{opp.leadName}</span>
                        </Link>

                        {/* Vehicle */}
                        {opp.vehicleId && (
                          <Link
                            href={`/vehiculos/${opp.vehicleId}`}
                            className="mt-1 flex items-center gap-1 text-xs text-(--color-ink-soft) hover:underline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Car size={11} className="shrink-0" />
                            <span className="truncate">{opp.vehicleName}</span>
                          </Link>
                        )}

                        {/* Vehicle state */}
                        {opp.vehicleStateName && (
                          <span
                            className="mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium text-white"
                            style={{ background: opp.vehicleStateColor ?? "var(--color-ink-faint)" }}
                          >
                            {opp.vehicleStateName}
                          </span>
                        )}

                        {/* Title */}
                        {opp.title && (
                          <p className="mt-1 text-xs text-(--color-ink-soft)">{opp.title}</p>
                        )}

                        {/* Quick move buttons */}
                        {targets.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {isBusy ? (
                              <Loader2 size={13} className="animate-spin text-(--color-copper)" />
                            ) : (
                              targets.map((tgt) => (
                                <button
                                  key={tgt.id}
                                  type="button"
                                  onClick={() => moveTo(opp.id, tgt.id)}
                                  className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-white transition-opacity hover:opacity-80"
                                  style={{ background: tgt.color ?? "var(--color-copper)" }}
                                  title={`Mover a: ${tgt.name}`}
                                >
                                  <ChevronRight size={10} />
                                  {tgt.name}
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
