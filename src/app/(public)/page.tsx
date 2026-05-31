import Image from "next/image";
import Link from "next/link";
import {
  Car,
  ArrowRight,
  Star,
  Clock,
  Users,
  ShieldCheck,
  MessageCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { FaqAccordion } from "@/components/faq-accordion";
import { AnimateOnScroll } from "@/components/animate-on-scroll";
import { fmtUsd, initials } from "@/lib/utils";
import type { Profile, Vehicle, StateRow } from "@/types/database";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Importadora — Importamos tu vehículo desde EE.UU.",
  description:
    "Importación de vehículos desde Estados Unidos a Bolivia. Inventario en subasta, cotizaciones y seguimiento en tiempo real.",
};

type OwnerRow = Pick<
  Profile,
  | "social_wa"
  | "social_fb"
  | "social_ig"
  | "social_tiktok"
  | "social_x"
  | "social_yt"
  | "website"
>;

export default async function HomePage() {
  const supabase = await createClient();
  const [{ data: auctionState }, { data: advisors }] =
    await Promise.all([
      supabase
        .from("vehicle_states")
        .select("id, name, color")
        .eq("name", "En subasta")
        .maybeSingle<StateRow>(),
      supabase
        .from("profiles")
        .select("id, full_name, avatar_url, handle, role")
        .eq("role", "advisor")
        .eq("is_active", true)
        .eq("is_blocked", false)
        .order("created_at")
        .limit(4)
        .returns<
          Pick<Profile, "id" | "full_name" | "avatar_url" | "handle" | "role">[]
        >(),
    ]);

  let featuredVehicles: Vehicle[] = [];
  if (auctionState) {
    const { data } = await supabase
      .from("vehicles")
      .select(
        "id, name, price, year, image_url, current_state_id, color, transmission, auction_end_at",
      )
      .is("deleted_at", null)
      .is("auction_processed_at", null)
      .not("auction_end_at", "is", null)
      .gt("auction_end_at", new Date().toISOString())
      .eq("current_state_id", auctionState.id)
      .order("auction_end_at", { ascending: true })
      .limit(6)
      .returns<Vehicle[]>();
    featuredVehicles = data ?? [];
  }

  const waNumber = ""; // OwnerRow.social_wa;

  return (
    <>
      {/* ── Hero ── */}
      <section className="relative overflow-hidden bg-(--color-surface) pt-24 pb-16 sm:pt-28 sm:pb-20 lg:pt-40 lg:pb-32">
        {/* Decorative blobs */}
        <div className="pointer-events-none absolute -right-40 -top-40 h-[560px] w-[560px] rounded-full bg-brand-500/8 blur-3xl" />
        <div className="pointer-events-none absolute -left-32 bottom-0 h-[400px] w-[400px] rounded-full bg-brand-400/5 blur-3xl" />

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-10 lg:gap-14 lg:grid-cols-2">
            {/* Left: content */}
            <div className="space-y-6 sm:space-y-8 text-center lg:text-left">
              <div
                className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-600 dark:border-brand-800 dark:bg-brand-900/30 dark:text-brand-400"
                style={{
                  animation: "fade-up 0.5s cubic-bezier(0.16,1,0.3,1) 0ms both",
                }}
              >
                <Star className="h-3.5 w-3.5 fill-current" />
                Líderes en Importación Automotriz
              </div>

              <h1
                className="text-4xl font-bold leading-tight tracking-tight text-(--color-ink) sm:text-5xl md:text-6xl lg:text-7xl"
                style={{
                  animation:
                    "fade-up 0.5s cubic-bezier(0.16,1,0.3,1) 80ms both",
                }}
              >
                Tu próximo{" "}
                <span className="relative text-brand-500">
                  vehículo
                  <span className="absolute -bottom-1 left-0 -z-10 h-3 w-full rounded-sm bg-brand-500/15" />
                </span>{" "}
                de alta gama está aquí
              </h1>

              <p
                className="mx-auto max-w-xl text-base sm:text-lg leading-relaxed text-(--color-ink-soft) lg:mx-0"
                style={{
                  animation:
                    "fade-up 0.5s cubic-bezier(0.16,1,0.3,1) 160ms both",
                }}
              >
                Accede a subastas exclusivas y encuentra autos de lujo con
                precios inmejorables. Gestión completa de importación con
                asesores expertos.
              </p>

              <div
                className="flex flex-col items-stretch justify-center gap-3 pt-2 sm:flex-row sm:items-center lg:justify-start"
                style={{
                  animation:
                    "fade-up 0.5s cubic-bezier(0.16,1,0.3,1) 240ms both",
                }}
              >
                <Link
                  href="/inventario"
                  className="group flex items-center justify-center gap-2 rounded-2xl bg-brand-500 px-7 py-3.5 text-base font-bold text-white shadow-lg shadow-brand-500/25 transition hover:bg-brand-600 sm:w-auto"
                >
                  Explorar Inventario
                  <ArrowRight className="h-5 w-5 transition group-hover:translate-x-1" />
                </Link>
                <Link
                  href="/asesores"
                  className="flex items-center justify-center gap-2 rounded-2xl border border-(--color-line) bg-(--color-surface) px-7 py-3.5 text-base font-bold text-(--color-ink) transition hover:bg-(--color-surface-2) sm:w-auto"
                >
                  Contactar Asesor
                </Link>
              </div>

              <div
                className="flex flex-row items-center justify-center gap-6 pt-2 lg:justify-start"
                style={{
                  animation:
                    "fade-up 0.5s cubic-bezier(0.16,1,0.3,1) 320ms both",
                }}
              >
                <div className="text-center lg:text-left">
                  <p className="text-2xl sm:text-3xl font-bold text-(--color-ink)">200+</p>
                  <p className="text-xs sm:text-sm text-(--color-ink-faint)">
                    Autos en Subasta
                  </p>
                </div>
                <div className="h-10 w-px bg-(--color-line)" />
                <div className="text-center lg:text-left">
                  <p className="text-2xl sm:text-3xl font-bold text-(--color-ink)">98%</p>
                  <p className="text-xs sm:text-sm text-(--color-ink-faint)">
                    Éxito Importación
                  </p>
                </div>
                <div className="h-10 w-px bg-(--color-line)" />
                <div className="text-center lg:text-left">
                  <p className="text-2xl sm:text-3xl font-bold text-(--color-ink)">60d</p>
                  <p className="text-xs sm:text-sm text-(--color-ink-faint)">
                    Entrega Promedio
                  </p>
                </div>
              </div>
            </div>

            {/* Right: image */}
            <div
              className="relative"
              style={{ animation: "fade-in 0.7s ease 200ms both" }}
            >
              <div className="absolute inset-0 rounded-[2rem] bg-brand-500/10 blur-2xl" />
              <div className="relative overflow-hidden rounded-[2rem] sm:rounded-[2.5rem] border-4 sm:border-8 border-(--color-surface) shadow-2xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/img/hero.jpg"
                  alt="Auto de lujo importado"
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section className="bg-(--color-surface-2) py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 md:grid-cols-3">
            {(
              [
                {
                  icon: ShieldCheck,
                  color: "brand" as const,
                  title: "Compra Segura",
                  desc: "Verificamos el historial completo de cada vehículo para tu tranquilidad.",
                },
                {
                  icon: Clock,
                  color: "green" as const,
                  title: "Proceso Rápido",
                  desc: "Gestión logística optimizada para que recibas tu auto en tiempo récord.",
                },
                {
                  icon: Users,
                  color: "blue" as const,
                  title: "Asesoría Experta",
                  desc: "Personal especializado que te acompaña en cada paso de la importación.",
                },
              ] as const
            ).map((f, i) => (
              <AnimateOnScroll key={f.title} delay={i * 100}>
                <div className="group space-y-4 rounded-3xl border border-(--color-line) bg-(--color-surface) p-8 transition duration-300 hover:-translate-y-1 hover:shadow-lg">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                      f.color === "brand"
                        ? "bg-brand-50 text-brand-500 dark:bg-brand-900/30 dark:text-brand-400"
                        : f.color === "green"
                          ? "bg-success-50 text-success-500"
                          : "bg-blue-50 text-blue-600"
                    }`}
                  >
                    <f.icon className="h-6 w-6" />
                  </div>
                  <h3 className="text-xl font-bold">{f.title}</h3>
                  <p className="leading-relaxed text-(--color-ink-soft)">
                    {f.desc}
                  </p>
                </div>
              </AnimateOnScroll>
            ))}
          </div>
        </div>
      </section>

      {/* ── Inventario destacado ── */}
      <section id="vehicles" className="bg-(--color-surface) py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <AnimateOnScroll>
            <div className="mb-10 flex items-end justify-between">
              <div>
                <p className="kicker">Disponible ahora</p>
                <h2 className="mt-1 text-3xl font-bold">
                  Inventario en subasta
                </h2>
              </div>
              <Link
                href="/inventario"
                className="btn btn-ghost btn-sm hidden sm:flex"
              >
                Ver todo →
              </Link>
            </div>
          </AnimateOnScroll>

          {featuredVehicles.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {featuredVehicles.map((v, i) => (
                <AnimateOnScroll key={v.id} delay={i * 60}>
                  <Link
                    href={`/inventario/${v.id}`}
                    className="group block overflow-hidden rounded-3xl border border-(--color-line) bg-(--color-surface) transition duration-300 hover:-translate-y-1 hover:shadow-xl"
                  >
                    <div className="relative aspect-[4/3] overflow-hidden bg-(--color-surface-2)">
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
                          className="absolute right-3 top-3 badge border-transparent text-xs"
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
                      <h3 className="font-semibold text-(--color-ink)">
                        {v.name}
                      </h3>
                      <p className="mt-1 text-sm text-(--color-ink-faint)">
                        {[v.year, v.color, v.transmission]
                          .filter(Boolean)
                          .join(" · ")}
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
          ) : (
            <div className="rounded-3xl border border-(--color-line) bg-(--color-surface-2) p-16 text-center">
              <Car size={32} className="mx-auto text-(--color-ink-faint)" />
              <p className="mt-3 text-(--color-ink-soft)">
                Pronto agregaremos nuevas unidades.
              </p>
            </div>
          )}

          <AnimateOnScroll className="mt-8 text-center">
            <Link href="/inventario" className="btn btn-primary">
              Ver todo el inventario
            </Link>
          </AnimateOnScroll>
        </div>
      </section>

      {/* ── Asesores ── */}
      {advisors && advisors.length > 0 && (
        <section id="advisors" className="bg-(--color-surface-2) py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <AnimateOnScroll>
              <div className="mb-10 flex items-end justify-between">
                <div>
                  <p className="kicker">Equipo</p>
                  <h2 className="mt-1 text-3xl font-bold">Nuestros asesores</h2>
                </div>
                <Link
                  href="/asesores"
                  className="btn btn-ghost btn-sm hidden sm:flex"
                >
                  Ver todos →
                </Link>
              </div>
            </AnimateOnScroll>

            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
              {advisors.map((a, i) => (
                <AnimateOnScroll key={a.id} delay={i * 80}>
                  <Link
                    href={`/u/${a.handle ?? a.id}`}
                    className="group block overflow-hidden rounded-3xl border border-(--color-line) bg-(--color-surface) transition duration-500 hover:-translate-y-1 hover:shadow-2xl"
                  >
                    <div className="relative h-64 overflow-hidden">
                      {a.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={a.avatar_url}
                          alt={a.full_name}
                          className="h-full w-full object-cover transition duration-700 group-hover:scale-110"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-brand-50 text-5xl font-bold text-brand-500 dark:bg-brand-900/30">
                          {initials(a.full_name)}
                        </div>
                      )}
                      <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/60 via-transparent to-transparent p-5 opacity-0 transition duration-500 group-hover:opacity-100">
                        <div className="w-full rounded-xl bg-white/90 py-2.5 text-center text-sm font-bold text-gray-900 backdrop-blur-sm">
                          Ver perfil completo
                        </div>
                      </div>
                    </div>
                    <div className="p-5 text-center">
                      <h3 className="text-lg font-bold text-(--color-ink)">
                        {a.full_name}
                      </h3>
                      {a.handle && (
                        <p className="mt-0.5 text-sm font-medium text-brand-500">
                          @{a.handle}
                        </p>
                      )}
                      <p className="mt-2 text-sm leading-relaxed text-(--color-ink-faint)">
                        Asesor de importación
                      </p>
                    </div>
                  </Link>
                </AnimateOnScroll>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── WhatsApp CTA ── */}
      {/* {waNumber && (
        <section className="relative overflow-hidden py-24">
          <div className="absolute inset-0 bg-gradient-to-br from-brand-500 via-brand-600 to-brand-700" />
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                "radial-gradient(circle at 20% 50%, rgba(255,255,255,0.15) 0%, transparent 50%), radial-gradient(circle at 80% 20%, rgba(255,255,255,0.1) 0%, transparent 40%)",
            }}
          />
          <div className="relative z-10 mx-auto max-w-3xl px-4 text-center sm:px-6">
            <AnimateOnScroll>
              <p className="text-sm font-semibold uppercase tracking-widest text-brand-200">
                ¿Tienes dudas?
              </p>
              <h2 className="mt-3 text-4xl font-bold text-white">
                Hablemos por WhatsApp
              </h2>
              <p className="mx-auto mt-4 max-w-lg text-lg text-brand-100">
                Nuestros asesores están listos para ayudarte a encontrar el
                vehículo perfecto y guiarte en todo el proceso de importación.
              </p>
              <a
                href={`https://wa.me/${waNumber}?text=Hola%2C%20me%20interesa%20importar%20un%20veh%C3%ADculo`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-8 inline-flex items-center gap-3 rounded-2xl bg-white px-8 py-4 text-base font-bold text-brand-600 shadow-xl transition hover:bg-brand-50 hover:scale-105"
              >
                <MessageCircle className="h-5 w-5" />
                Contactar ahora
              </a>
            </AnimateOnScroll>
          </div>
        </section>
      )} */}

      {/* ── FAQs ── */}
      <section className="bg-(--color-surface) py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <AnimateOnScroll>
            <div className="mb-10 text-center">
              <p className="kicker">Preguntas frecuentes</p>
              <h2 className="mt-1 text-3xl font-bold">
                Lo que más nos preguntan
              </h2>
            </div>
          </AnimateOnScroll>
          <FaqAccordion />
        </div>
      </section>
    </>
  );
}
