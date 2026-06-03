import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Car,
  ChevronLeft,
  Globe,
  Search,
  User,
} from "lucide-react";
import {
  FaInstagram,
  FaFacebook,
  FaTiktok,
  FaXTwitter,
  FaWhatsapp,
  FaYoutube,
} from "react-icons/fa6";
import type { IconType } from "react-icons";
import { createClient } from "@/lib/supabase/server";
import { AnimateOnScroll } from "@/components/animate-on-scroll";
import { PaginationBar } from "@/components/pagination";
import { initials, fmtUsd } from "@/lib/utils";
import type { Profile, Vehicle, StateRow } from "@/types/database";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VEHICLE_PAGE_SIZE = 12;

type AdvisorProfile = Pick<
  Profile,
  | "id"
  | "full_name"
  | "avatar_url"
  | "handle"
  | "bio"
  | "social_fb"
  | "social_ig"
  | "social_tiktok"
  | "social_x"
  | "social_wa"
  | "social_yt"
  | "website"
  | "role"
  | "is_active"
  | "is_blocked"
>;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();
  const isUuid = UUID_RE.test(slug);
  const { data } = await supabase
    .from("profiles")
    .select("full_name")
    .eq(isUuid ? "id" : "handle", slug)
    .maybeSingle<Pick<Profile, "full_name">>();

  return {
    title: data?.full_name
      ? `${data.full_name} — Asesor · Importadora`
      : "Asesor · Importadora",
  };
}

export default async function AdvisorProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const page = Math.max(1, Number(sp.page ?? 1));

  const supabase = await createClient();

  const isUuid = UUID_RE.test(slug);
  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "id, full_name, avatar_url, handle, bio, social_fb, social_ig, social_tiktok, social_x, social_wa, social_yt, website, role, is_active, is_blocked",
    )
    .eq(isUuid ? "id" : "handle", slug)
    .maybeSingle<AdvisorProfile>();

  if (
    !profile ||
    profile.role !== "advisor" ||
    !profile.is_active ||
    profile.is_blocked
  ) {
    notFound();
  }

  const { data: auctionState } = await supabase
    .from("vehicle_states")
    .select("id, name, color")
    .eq("name", "En subasta")
    .maybeSingle<StateRow>();

  let vehicles: Vehicle[] = [];
  let vehicleTotal = 0;

  if (auctionState) {
    let query = supabase
      .from("vehicles")
      .select(
        "id, name, lot, price, year, image_url, current_state_id, color, transmission",
        { count: "exact" },
      )
      .eq("created_by", profile.id)
      .is("deleted_at", null)
      .is("auction_processed_at", null)
      .not("auction_end_at", "is", null)
      .gt("auction_end_at", new Date().toISOString())
      .eq("current_state_id", auctionState.id);

    if (q) query = query.ilike("name", `%${q}%`);

    const { data, count } = await query
      .order("created_at", { ascending: false })
      .range((page - 1) * VEHICLE_PAGE_SIZE, page * VEHICLE_PAGE_SIZE - 1)
      .returns<Vehicle[]>();

    vehicles = data ?? [];
    vehicleTotal = count ?? 0;
  }

  type SocialLink = { label: string; url: string; Icon?: IconType };
  const socialLinks: SocialLink[] = [];

  if (profile.social_ig)
    socialLinks.push({
      label: "Instagram",
      url: `https://instagram.com/${profile.social_ig}`,
      Icon: FaInstagram,
    });

  if (profile.social_fb)
    socialLinks.push({
      label: "Facebook",
      url: `https://facebook.com/${profile.social_fb}`,
      Icon: FaFacebook,
    });

  if (profile.social_tiktok)
    socialLinks.push({
      label: "TikTok",
      url: `https://tiktok.com/@${profile.social_tiktok.replace(/^@/, "")}`,
      Icon: FaTiktok,
    });

  if (profile.social_x)
    socialLinks.push({
      label: "X",
      url: `https://x.com/${profile.social_x}`,
      Icon: FaXTwitter,
    });

  if (profile.social_wa)
    socialLinks.push({
      label: "WhatsApp",
      url: `https://wa.me/${profile.social_wa.replace(/\D/g, "")}`,
      Icon: FaWhatsapp,
    });

  if (profile.social_yt)
    socialLinks.push({
      label: "YouTube",
      url: `https://youtube.com/@${profile.social_yt.replace(/^@/, "")}`,
      Icon: FaYoutube,
    });

  if (profile.website)
    socialLinks.push({
      label: "Web",
      url: /^https?:\/\//i.test(profile.website)
        ? profile.website
        : `https://${profile.website}`,
    });

  const profileSlug = profile.handle ?? profile.id;

  return (
    <div className="min-h-screen bg-(--color-surface)">
      {/* Hero */}
      <section className="relative overflow-hidden pt-28 pb-32">
        <div className="absolute -top-24 -right-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-black/10 blur-3xl" />

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Link
            href="/asesores"
            className="inline-flex items-center gap-2 text-sm font-semibold transition"
          >
            <ChevronLeft className="h-4 w-4" />
            Volver a asesores
          </Link>

          <div className="mt-6 max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold backdrop-blur">
              <User className="h-4 w-4" />
              Perfil de asesor
            </div>
            <h1 className="text-4xl font-bold leading-tight md:text-5xl">
              {profile.full_name}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed md:text-lg">
              {profile.bio ||
                "Asesor especializado en la búsqueda y adquisición de vehículos, brindando acompañamiento personalizado en todo el proceso."}
            </p>
          </div>
        </div>
      </section>

      {/* Content */}
      <main className="-mt-20 pb-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            {/* Sidebar */}
            <aside className="lg:col-span-1">
              <div className="sticky top-28 overflow-hidden rounded-3xl border border-(--color-line) bg-(--color-surface-2) shadow-xl">
                {/* Avatar */}
                <div className="relative h-72 bg-(--color-surface)">
                  {profile.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={profile.avatar_url}
                      alt={profile.full_name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-6xl font-bold text-brand-500">
                      {initials(profile.full_name)}
                    </div>
                  )}
                </div>

                <div className="space-y-5 p-7">
                  <div className="text-center">
                    <h2 className="text-xl font-bold text-(--color-ink)">
                      {profile.full_name}
                    </h2>
                    {profile.handle && (
                      <p className="mt-1 text-sm font-semibold uppercase tracking-wider text-brand-500">
                        @{profile.handle}
                      </p>
                    )}
                    <p className="mt-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-(--color-ink-faint)">
                      Asesor de importación
                    </p>
                  </div>

                  {socialLinks.length > 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {socialLinks.map((s) => (
                        <a
                          key={s.label}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={s.label}
                          className="inline-flex items-center gap-2 rounded-full border border-(--color-line) bg-(--color-surface) px-3 py-2 text-sm font-medium text-(--color-ink-soft) transition hover:-translate-y-0.5 hover:border-brand-300 hover:text-brand-600 hover:shadow-sm"
                        >
                          {s.Icon ? (
                            <s.Icon size={14} />
                          ) : (
                            <Globe className="h-3.5 w-3.5" />
                          )}
                          {s.label}
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-3 border-t border-(--color-line) pt-4 text-(--color-ink-soft)">
                    <Car className="h-4 w-4 text-brand-500" />
                    <span className="text-sm font-medium">
                      {vehicleTotal} vehículo{vehicleTotal !== 1 ? "s" : ""} en
                      subasta
                    </span>
                  </div>
                </div>
              </div>
            </aside>

            {/* Main */}
            <div className="space-y-8 lg:col-span-2">
              {/* About */}
              <section className="rounded-3xl border border-(--color-line) bg-(--color-surface) p-7 shadow-sm">
                <div className="flex items-center gap-3">
                  <User className="h-5 w-5 text-brand-500" />
                  <h2 className="text-xl font-bold text-(--color-ink)">
                    Sobre {profile.full_name}
                  </h2>
                </div>
                <p className="mt-4 text-base leading-relaxed text-(--color-ink-soft)">
                  {profile.bio ||
                    `Hola, soy ${profile.full_name}, tu asesor experto en la importación de vehículos de alta gama. Mi objetivo es brindarte una experiencia segura, transparente y eficiente para que puedas disfrutar del auto que siempre has querido.`}
                </p>
              </section>

              {/* Vehicles */}
              <section className="space-y-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Car className="h-5 w-5 text-brand-500" />
                    <h2 className="text-xl font-bold text-(--color-ink)">
                      Vehículos en subasta
                    </h2>
                  </div>
                  <span className="rounded-full border border-(--color-line) bg-(--color-surface) px-3 py-1 text-xs font-bold text-(--color-ink-faint)">
                    {vehicleTotal}
                  </span>
                </div>

                {/* Vehicle search */}
                <form method="GET" className="flex items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-(--color-ink-faint)" />
                    <input
                      name="q"
                      type="search"
                      defaultValue={q}
                      placeholder="Buscar vehículo…"
                      className="input w-full rounded-xl pl-10 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm rounded-xl"
                  >
                    Buscar
                  </button>
                  {q && (
                    <Link
                      href={`/u/${profileSlug}`}
                      className="btn btn-ghost btn-sm rounded-xl"
                    >
                      Limpiar
                    </Link>
                  )}
                </form>

                {vehicles.length > 0 ? (
                  <>
                    <div className="grid gap-5 md:grid-cols-2">
                      {vehicles.map((v, i) => (
                        <AnimateOnScroll key={v.id} delay={i < 6 ? i * 60 : 0}>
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
                                  className="object-cover transition duration-700 group-hover:scale-110"
                                  sizes="(max-width: 768px) 100vw, 50vw"
                                />
                              ) : (
                                <div className="flex h-full items-center justify-center text-(--color-ink-faint)">
                                  <Car size={36} />
                                </div>
                              )}

                              <div className="absolute right-3 top-3 rounded-full bg-brand-500 px-2.5 py-1 text-xs font-bold text-white shadow">
                                {v.year}
                              </div>

                              <div className="absolute inset-0 bg-linear-to-t from-black/50 via-transparent to-transparent opacity-0 transition duration-500 group-hover:opacity-100" />
                            </div>

                            <div className="space-y-2 p-5">
                              <div>
                                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-500">
                                  Lote {v.lot}
                                </p>
                                <h3 className="mt-0.5 font-bold text-(--color-ink)">
                                  {v.name}
                                </h3>
                              </div>
                              <p className="text-sm text-(--color-ink-faint)">
                                {[v.year, v.color, v.transmission]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                              {v.price != null && (
                                <p className="tabular text-xl font-bold text-brand-500">
                                  {fmtUsd(v.price)}
                                </p>
                              )}
                              <div className="flex items-center justify-end pt-1 text-sm font-semibold text-(--color-ink-faint)">
                                Ver más
                                <ArrowRight className="ml-1 h-4 w-4" />
                              </div>
                            </div>
                          </Link>
                        </AnimateOnScroll>
                      ))}
                    </div>

                    <PaginationBar
                      page={page}
                      pageSize={VEHICLE_PAGE_SIZE}
                      total={vehicleTotal}
                      searchParams={{ q: q || undefined }}
                      basePath={`/u/${profileSlug}`}
                    />
                  </>
                ) : (
                  <div className="rounded-3xl border border-dashed border-(--color-line) bg-(--color-surface-2) p-12 text-center">
                    <Car
                      size={32}
                      className="mx-auto text-(--color-ink-faint)"
                    />
                    <p className="mt-4 font-semibold text-(--color-ink)">
                      {q
                        ? "Sin resultados para esa búsqueda"
                        : "Sin vehículos en subasta"}
                    </p>
                    <p className="mt-1 text-sm text-(--color-ink-soft)">
                      {q
                        ? "Prueba con otro nombre."
                        : "Este asesor no tiene vehículos disponibles actualmente."}
                    </p>
                    {q && (
                      <Link
                        href={`/u/${profileSlug}`}
                        className="btn btn-ghost mt-4"
                      >
                        Ver todos
                      </Link>
                    )}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
