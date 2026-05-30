import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Car, ChevronLeft, Info, MessageCircle, UserCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { fmtUsd, initials } from "@/lib/utils";
import { AuctionCountdown } from "./countdown";
import type { Vehicle, StateRow, Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("vehicles")
    .select("name, year, color")
    .eq("id", id)
    .maybeSingle<Pick<Vehicle, "name" | "year" | "color">>();

  return {
    title: data
      ? `${data.name} ${data.year ?? ""} · Importadora`
      : "Vehículo · Importadora",
    description: data
      ? `${data.name} ${[data.year, data.color].filter(Boolean).join(", ")} disponible en importación.`
      : undefined,
  };
}

export default async function VehicleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: vehicle } = await supabase
    .from("vehicles")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle<Vehicle>();

  if (!vehicle) notFound();

  const [{ data: stateRow }, { data: advisor }] = await Promise.all([
    vehicle.current_state_id
      ? supabase
          .from("vehicle_states")
          .select("id, name, color")
          .eq("id", vehicle.current_state_id)
          .maybeSingle<StateRow>()
      : Promise.resolve({ data: null }),
    supabase
      .from("profiles")
      .select("id, full_name, avatar_url, handle, social_wa, phone")
      .eq("id", vehicle.created_by)
      .maybeSingle<
        Pick<
          Profile,
          "id" | "full_name" | "avatar_url" | "handle" | "social_wa" | "phone"
        >
      >(),
  ]);

  const isFutureAuction =
    vehicle.auction_end_at && new Date(vehicle.auction_end_at) > new Date();

  const advisorSlug = advisor?.handle ?? advisor?.id;
  const advisorWa = advisor?.social_wa?.replace(/\D/g, "") ?? "";
  const waMessage = advisorWa
    ? encodeURIComponent(
        `Hola, me interesa el vehículo ${vehicle.name} lote ${vehicle.lot}. ¿Puedes darme más información?`,
      )
    : "";

  const vinMasked = vehicle.vin ? `****${vehicle.vin.slice(-4)}` : "—";

  const specs = [
    { label: "Año", value: vehicle.year ?? "—" },
    { label: "Color", value: vehicle.color ?? "—" },
    {
      label: "Transmisión",
      value:
        vehicle.transmission === "automatic"
          ? "Automática"
          : vehicle.transmission === "manual"
            ? "Manual"
            : vehicle.transmission === "cvt"
              ? "CVT"
              : (vehicle.transmission ?? "—"),
    },
    { label: "VIN", value: vinMasked },
    { label: "Ubicación", value: vehicle.location ?? "—" },
  ];

  return (
    <div className="min-h-screen bg-(--color-surface)">
      {/* Hero */}
      <section className="relative overflow-hidden bg-(--color-surface) pt-28 pb-32">
        <div className="absolute -top-24 -right-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-black/10 blur-3xl" />

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Link
            href="/inventario"
            className="inline-flex items-center gap-2 text-sm font-semibold transition"
          >
            <ChevronLeft className="h-4 w-4" />
            Volver al inventario
          </Link>

          <div className="mt-6 max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold backdrop-blur">
              <Car className="h-4 w-4" />
              Vehículo destacado
            </div>
            <h1 className="text-4xl font-bold leading-tight md:text-5xl">
              {vehicle.name}
            </h1>
            <p className="text-base leading-relaxed md:text-lg">
              Lote {vehicle.lot}
              {vehicle.year ? ` · ${vehicle.year}` : ""}
              {vehicle.color ? ` · ${vehicle.color}` : ""}
            </p>
          </div>
        </div>
      </section>

      {/* Content */}
      <main className="-mt-20 pb-20 relative z-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-5">
            {/* Image */}
            <div className="lg:col-span-3">
              <div className="group relative aspect-4/3 overflow-hidden rounded-3xl border border-(--color-line) bg-(--color-surface-2) shadow-2xl">
                {vehicle.image_url ? (
                  <Image
                    src={vehicle.image_url}
                    alt={vehicle.name}
                    fill
                    unoptimized
                    className="object-cover transition duration-700 group-hover:scale-105"
                    sizes="(max-width: 1024px) 100vw, 60vw"
                    priority
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-(--color-ink-faint)">
                    <Car size={48} />
                  </div>
                )}

                <div className="absolute inset-0 bg-linear-to-t from-black/40 via-transparent to-transparent opacity-0 transition duration-500 group-hover:opacity-100" />

                {stateRow && (
                  <span
                    className="absolute left-4 top-4 rounded-full px-3 py-1 text-sm font-semibold text-white shadow-lg"
                    style={{ background: stateRow.color }}
                  >
                    {stateRow.name}
                  </span>
                )}
              </div>
            </div>

            {/* Sidebar */}
            <div className="space-y-5 lg:col-span-2">
              {/* Title + price */}
              <div className="rounded-3xl border border-(--color-line) bg-(--color-surface-2) p-7 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-500">
                  Lote {vehicle.lot}
                </p>
                <h2 className="mt-1.5 text-2xl font-bold text-(--color-ink)">
                  {vehicle.name}
                </h2>
                {vehicle.price != null && (
                  <p className="tabular mt-3 text-4xl font-extrabold text-brand-500">
                    {fmtUsd(vehicle.price)}
                  </p>
                )}
              </div>

              {/* Countdown */}
              {isFutureAuction && vehicle.auction_end_at && (
                <AuctionCountdown endsAt={vehicle.auction_end_at} />
              )}

              {/* Specs */}
              <div className="rounded-3xl border border-(--color-line) bg-(--color-surface-2) p-6">
                <div className="mb-4 flex items-center gap-2">
                  <Info className="h-4 w-4 text-brand-500" />
                  <p className="text-xs font-bold uppercase tracking-widest text-(--color-ink-faint)">
                    Especificaciones
                  </p>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {specs.map((row) => (
                    <div
                      key={row.label}
                      className="rounded-2xl border border-(--color-line) bg-(--color-surface) p-3.5"
                    >
                      <p className="text-xs uppercase tracking-[0.12em] text-(--color-ink-faint)">
                        {row.label}
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-(--color-ink)">
                        {String(row.value)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Auction note */}
              {vehicle.auction_note && (
                <div className="rounded-3xl border border-(--color-line) bg-(--color-surface) p-6">
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-(--color-ink-faint)">
                    <Info className="h-4 w-4 text-brand-500" />
                    Detalles
                  </h3>
                  <p className="leading-relaxed text-(--color-ink-soft)">
                    {vehicle.auction_note}
                  </p>
                </div>
              )}

              {/* Advisor CTA */}
              {advisor && (
                <div className="rounded-3xl border border-(--color-line) bg-(--color-surface-2) p-6 space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full bg-(--color-surface)">
                      {advisor.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={advisor.avatar_url}
                          alt={advisor.full_name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center font-bold text-brand-500">
                          {initials(advisor.full_name)}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-widest text-(--color-ink-faint)">
                        Asesor responsable
                      </p>
                      <p className="truncate font-bold text-(--color-ink)">
                        {advisor.full_name}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-2">
                    {advisorWa && (
                      <a
                        href={`https://wa.me/${advisorWa}?text=${waMessage}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-4 py-3.5 text-sm font-bold text-white shadow-sm transition hover:opacity-90"
                      >
                        <MessageCircle className="h-4 w-4" />
                        Contactar ahora
                      </a>
                    )}
                    {advisorSlug && (
                      <Link
                        href={`/u/${advisorSlug}`}
                        className="flex items-center justify-center gap-2 rounded-2xl border border-(--color-line) bg-(--color-surface) px-4 py-3.5 text-sm font-bold text-(--color-ink-soft) transition hover:border-(--color-line-strong) hover:text-(--color-ink)"
                      >
                        <UserCircle className="h-4 w-4" />
                        Ver perfil completo del asesor
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
