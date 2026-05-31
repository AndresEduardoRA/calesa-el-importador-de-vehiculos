import Image from "next/image";
import Link from "next/link";
import { Car, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { AnimateOnScroll } from "@/components/animate-on-scroll";
import { PaginationBar } from "@/components/pagination";
import { fmtUsd } from "@/lib/utils";
import type { Vehicle, StateRow } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Inventario en subasta · Importadora",
  description:
    "Vehículos disponibles actualmente en subasta desde EE.UU.",
};

const PAGE_SIZE = 24;

export default async function InventarioPublicoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const page = Math.max(1, Number(sp.page ?? 1));

  const supabase = await createClient();

  const { data: auctionState } = await supabase
    .from("vehicle_states")
    .select("id, name, color")
    .eq("name", "En subasta")
    .maybeSingle<StateRow>();

  let vehicles: Vehicle[] = [];
  let total = 0;
  console.log("Auction state:", auctionState);
  if (auctionState) {
    let query = supabase
      .from("vehicles")
      .select(
        "id, name, lot, price, year, image_url, current_state_id, transmission, color",
        { count: "exact" },
      )
      .is("deleted_at", null)
      .is("auction_processed_at", null)
      .not("auction_end_at", "is", null)
      .gt("auction_end_at", new Date().toISOString())
      .eq("current_state_id", auctionState.id);

    if (q) query = query.ilike("name", `%${q}%`);

    const { data, count } = await query
      .order("auction_end_at", { ascending: true })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
      .returns<Vehicle[]>();

    vehicles = data ?? [];
    total = count ?? 0;
  }

  const hasQuery = Boolean(q);

  return (
    <>
      {/* Hero header */}
      <section className="bg-(--color-surface) pt-28 pb-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div
            style={{ animation: "fade-up 0.5s cubic-bezier(0.16,1,0.3,1) both" }}
          >
            <p className="kicker">Catálogo</p>
            <h1 className="mt-1 text-4xl font-bold">Inventario en subasta</h1>
            <p className="mt-3 text-lg text-(--color-ink-soft)">
              {total > 0
                ? `${total} vehículo${total !== 1 ? "s" : ""} disponible${total !== 1 ? "s" : ""} desde EE.UU.`
                : "Vehículos disponibles desde EE.UU."}
            </p>
          </div>
        </div>
      </section>

      {/* Search + grid */}
      <section className="bg-(--color-surface-2) py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Search bar */}
          <form method="GET" className="mb-8 flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-(--color-ink-faint)" />
              <input
                name="q"
                type="search"
                defaultValue={q}
                placeholder="Buscar por nombre o modelo…"
                className="input w-full rounded-xl pl-10 py-3 text-sm"
              />
            </div>
            <button type="submit" className="btn btn-primary rounded-xl">
              Buscar
            </button>
            {hasQuery && (
              <Link
                href="/inventario"
                className="btn btn-ghost btn-sm rounded-xl"
              >
                Limpiar
              </Link>
            )}
          </form>

          {vehicles.length > 0 ? (
            <>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {vehicles.map((v, i) => (
                  <AnimateOnScroll key={v.id} delay={i < 9 ? i * 40 : 0}>
                    <Link
                      href={`/inventario/${v.id}`}
                      className="group block overflow-hidden rounded-3xl border border-(--color-line) bg-(--color-surface) transition duration-300 hover:-translate-y-1 hover:shadow-xl"
                    >
                      <div className="relative aspect-4/3 overflow-hidden bg-(--color-surface-2)">
                        {v.image_url ? (
                          <Image
                            src={v.image_url}
                            alt={v.name}
                            fill
                            unoptimized
                            className="object-cover transition duration-500 group-hover:scale-105"
                            sizes="(max-width: 768px) 100vw, 33vw"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-(--color-ink-faint)">
                            <Car size={36} />
                          </div>
                        )}
                        {auctionState && (
                          <span
                            className="badge absolute right-3 top-3 border-transparent text-xs"
                            style={{
                              background: auctionState.color,
                              color: "#fff",
                            }}
                          >
                            {auctionState.name}
                          </span>
                        )}
                      </div>
                      <div className="p-5">
                        <p className="text-xs text-(--color-ink-faint)">
                          Lote {v.lot}
                        </p>
                        <h3 className="mt-1 font-semibold text-(--color-ink)">
                          {v.name}
                        </h3>
                        <p className="text-sm text-(--color-ink-faint)">
                          {[v.year, v.color].filter(Boolean).join(" · ")}
                        </p>
                        {v.price != null && (
                          <p className="tabular mt-3 text-xl font-bold text-brand-500">
                            {fmtUsd(v.price)}
                          </p>
                        )}
                      </div>
                    </Link>
                  </AnimateOnScroll>
                ))}
              </div>

              <div className="mt-10">
                <PaginationBar
                  page={page}
                  pageSize={PAGE_SIZE}
                  total={total}
                  searchParams={{ q: q || undefined }}
                  basePath="/inventario"
                />
              </div>
            </>
          ) : (
            <div className="rounded-3xl border border-(--color-line) bg-(--color-surface) p-16 text-center">
              <Car
                size={32}
                className="mx-auto text-(--color-ink-faint)"
              />
              <p className="mt-3 font-semibold text-(--color-ink)">
                {hasQuery
                  ? "Sin resultados para esa búsqueda"
                  : "Sin vehículos disponibles"}
              </p>
              <p className="mt-1 text-sm text-(--color-ink-soft)">
                {hasQuery
                  ? "Prueba con otro nombre o modelo."
                  : "Pronto agregaremos nuevas unidades."}
              </p>
              {hasQuery && (
                <Link href="/inventario" className="btn btn-ghost mt-5">
                  Ver todos
                </Link>
              )}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
