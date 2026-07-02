import { createClient } from "@/lib/supabase/server";

/** Barras "Inventario por estado" — usada por las perspectivas admin y owner. */
export async function StateDistribution({
  states,
}: {
  states: { id: string; name: string; color: string }[];
}) {
  const supabase = await createClient();
  const counts = await Promise.all(
    states.map(async (s) => {
      const { count } = await supabase
        .from("vehicles")
        .select("*", { count: "exact", head: true })
        .is("deleted_at", null)
        .eq("current_state_id", s.id);
      return { state: s, count: count ?? 0 };
    }),
  );
  const total = counts.reduce((a, b) => a + b.count, 0) || 1;
  const active = counts.filter((c) => c.count > 0);

  if (active.length === 0)
    return (
      <p className="text-sm text-(--color-ink-faint)">Sin datos todavía.</p>
    );

  return (
    <div className="space-y-2.5">
      {active.map(({ state, count }) => (
        <div key={state.id}>
          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: state.color }}
              />
              {state.name}
            </span>
            <span className="tabular text-(--color-ink-soft)">{count}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-(--color-surface-2)">
            <div
              className="h-full rounded-full"
              style={{
                width: `${(count / total) * 100}%`,
                background: state.color,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
