"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, ChevronRight, Car, User2 } from "lucide-react";
import Link from "next/link";
import type { Opportunity, PipelineStage, PipelineTransition } from "@/types/database";

export type OppForBoard = Opportunity & {
  leadName: string;
  leadId: string;
  vehicleName: string | null;
  vehicleId: string | null;
};

export function OpportunitiesBoard({
  opportunities,
  stages,
  transitions,
  onChangeStage,
}: {
  opportunities: OppForBoard[];
  stages: PipelineStage[];
  transitions: PipelineTransition[];
  onChangeStage: (
    oppId: string,
    toStageId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>;
}) {
  const router = useRouter();
  const [dragging, setDragging] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const freeMovement = transitions.length === 0;

  function getTargets(opp: OppForBoard): PipelineStage[] {
    if (freeMovement) {
      return stages.filter((s) => s.id !== opp.stage_id);
    }
    const allowed = transitions
      .filter((t) => t.from_stage_id === opp.stage_id)
      .map((t) => t.to_stage_id);
    return stages.filter((s) => allowed.includes(s.id));
  }

  function isDropAllowed(opp: OppForBoard, toStageId: string): boolean {
    if (opp.stage_id === toStageId) return false;
    if (freeMovement) return true;
    return transitions.some(
      (t) => t.from_stage_id === opp.stage_id && t.to_stage_id === toStageId,
    );
  }

  async function moveTo(oppId: string, toStageId: string) {
    setBusy(oppId);
    setError(null);
    const res = await onChangeStage(oppId, toStageId, null);
    setBusy(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  const byStage = new Map<string, OppForBoard[]>(stages.map((s) => [s.id, []]));
  for (const opp of opportunities) {
    if (!byStage.has(opp.stage_id)) byStage.set(opp.stage_id, []);
    byStage.get(opp.stage_id)!.push(opp);
  }

  return (
    <div className="space-y-3">
      {error && (
        <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
          {error}
        </p>
      )}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {stages.map((stage) => {
          const cards = byStage.get(stage.id) ?? [];
          const isWon = stage.is_won;
          const isLost = stage.is_lost;
          const borderColor = isWon
            ? "#22c55e"
            : isLost
              ? "#ef4444"
              : (stage.color ?? "var(--color-line)");
          const dotColor = isWon
            ? "#22c55e"
            : isLost
              ? "#ef4444"
              : (stage.color ?? "var(--color-ink-faint)");

          return (
            <div
              key={stage.id}
              className="flex w-64 shrink-0 flex-col rounded-xl border border-(--color-line) bg-(--color-surface-2)"
              onDragOver={(e) => e.preventDefault()}
              onDrop={async (e) => {
                e.preventDefault();
                const oppId = e.dataTransfer.getData("oppId");
                if (!oppId) return;
                const opp = opportunities.find((o) => o.id === oppId);
                if (!opp) return;
                if (!isDropAllowed(opp, stage.id)) {
                  setError("Movimiento no permitido por las reglas de transición.");
                  setDragging(null);
                  return;
                }
                setDragging(null);
                await moveTo(oppId, stage.id);
              }}
            >
              {/* Column header */}
              <div
                className="flex items-center gap-2 rounded-t-xl border-b border-(--color-line) px-3 py-2.5"
                style={{ borderTopColor: borderColor, borderTopWidth: 3 }}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: dotColor }}
                />
                <span className="flex-1 truncate text-sm font-semibold">
                  {stage.name}
                </span>
                <span className="rounded-full bg-(--color-surface) px-1.5 py-0.5 text-[11px] font-medium text-(--color-ink-faint)">
                  {cards.length}
                </span>
                {isWon && (
                  <span className="rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-medium text-green-700">
                    Ganada
                  </span>
                )}
                {isLost && (
                  <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-700">
                    Perdida
                  </span>
                )}
              </div>

              {/* Cards */}
              <div
                className="flex flex-col gap-2 overflow-y-auto p-2"
                style={{ maxHeight: "70vh" }}
              >
                {cards.length === 0 ? (
                  <p className="py-4 text-center text-xs text-(--color-ink-faint)">
                    Vacío
                  </p>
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
                        <Link
                          href={`/leads/${opp.leadId}`}
                          className="flex items-center gap-1 text-sm font-medium hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <User2
                            size={12}
                            className="shrink-0 text-(--color-ink-faint)"
                          />
                          <span className="truncate">{opp.leadName}</span>
                        </Link>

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

                        {opp.title && (
                          <p className="mt-1 text-xs text-(--color-ink-soft)">
                            {opp.title}
                          </p>
                        )}

                        {targets.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {isBusy ? (
                              <Loader2
                                size={13}
                                className="animate-spin text-(--color-copper)"
                              />
                            ) : (
                              targets.map((tgt) => (
                                <button
                                  key={tgt.id}
                                  type="button"
                                  onClick={() => moveTo(opp.id, tgt.id)}
                                  className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-white transition-opacity hover:opacity-80"
                                  style={{
                                    background:
                                      tgt.is_won
                                        ? "#22c55e"
                                        : tgt.is_lost
                                          ? "#ef4444"
                                          : (tgt.color ?? "var(--color-copper)"),
                                  }}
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
