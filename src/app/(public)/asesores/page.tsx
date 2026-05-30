import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { AnimateOnScroll } from "@/components/animate-on-scroll";
import { initials } from "@/lib/utils";
import { Users, ArrowRight } from "lucide-react";
import type { Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Asesores · Importadora",
  description:
    "Conoce a nuestro equipo de asesores especializados en importación de vehículos.",
};

export default async function AsesoresPublicoPage() {
  const supabase = await createClient();

  const { data: advisors } = await supabase
    .from("profiles")
    .select("id, full_name, avatar_url, handle, role")
    .eq("role", "advisor")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .order("full_name")
    .returns<
      Pick<Profile, "id" | "full_name" | "avatar_url" | "handle" | "role">[]
    >();

  return (
    <>
      {/* Hero header */}
      <section className="bg-(--color-surface) pt-28 pb-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div
            style={{ animation: "fade-up 0.5s cubic-bezier(0.16,1,0.3,1) both" }}
          >
            <p className="kicker">Equipo</p>
            <h1 className="mt-1 text-4xl font-bold">Nuestros asesores</h1>
            <p className="mt-3 max-w-xl text-lg text-(--color-ink-soft)">
              Expertos en importación que te acompañan en cada paso del proceso,
              desde la subasta hasta la entrega.
            </p>
          </div>
        </div>
      </section>

      {/* Grid */}
      <section className="bg-(--color-surface-2) py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {advisors && advisors.length > 0 ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {advisors.map((a, i) => (
                <AnimateOnScroll key={a.id} delay={i * 60}>
                  <Link
                    href={`/u/${a.handle ?? a.id}`}
                    className="group block overflow-hidden rounded-3xl border border-(--color-line) bg-(--color-surface) transition duration-500 hover:-translate-y-1 hover:shadow-2xl"
                  >
                    <div className="relative h-60 overflow-hidden">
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
                      <div className="absolute inset-0 flex items-end bg-linear-to-t from-black/60 via-transparent to-transparent p-5 opacity-0 transition duration-500 group-hover:opacity-100">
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
                      <p className="mt-2 flex items-center justify-center gap-1 text-sm text-(--color-ink-faint) transition-colors duration-200 group-hover:text-brand-500">
                        Ver perfil
                        <ArrowRight className="h-3.5 w-3.5" />
                      </p>
                    </div>
                  </Link>
                </AnimateOnScroll>
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-(--color-line) bg-(--color-surface) p-16 text-center">
              <Users size={32} className="mx-auto text-(--color-ink-faint)" />
              <p className="mt-3 font-semibold text-(--color-ink)">
                Sin asesores publicados
              </p>
              <p className="mt-1 text-sm text-(--color-ink-soft)">
                Vuelve pronto para conocer a nuestro equipo.
              </p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
