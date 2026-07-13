import Image from "next/image";
import Link from "next/link";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export default function NotFound() {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 py-16">
      <div className="absolute right-4 top-4 z-20">
        <ThemeToggle />
      </div>

      <div className="pointer-events-none absolute -right-40 -top-40 h-125 w-125 rounded-full bg-brand-500/8 blur-3xl" />
      <div className="pointer-events-none absolute -left-32 bottom-0 h-87.5 w-87.5 rounded-full bg-brand-400/5 blur-3xl" />

      <div
        className="relative z-10 flex flex-col items-center text-center"
        style={{ animation: "fade-up 0.5s cubic-bezier(0.16,1,0.3,1) both" }}
      >
        <p className="kicker mb-6">Error 404</p>

        <Image
          src="/img/error/404.svg"
          alt="404"
          className="dark:hidden"
          width={472}
          height={152}
          priority
        />
        <Image
          src="/img/error/404-dark.svg"
          alt="404"
          className="hidden dark:block"
          width={472}
          height={152}
          priority
        />

        <h1 className="mt-8 text-2xl font-bold text-(--color-ink) sm:text-3xl">
          Página no encontrada
        </h1>
        <p className="mt-3 max-w-sm text-base text-(--color-ink-soft)">
          La página que buscas no existe o fue movida a otra dirección.
        </p>

        <Link href="/dashboard" className="btn btn-primary mt-8">
          Volver al inicio
        </Link>
      </div>

      <p className="absolute bottom-6 left-1/2 -translate-x-1/2 text-sm text-(--color-ink-faint)">
        &copy; {new Date().getFullYear()} — El Importador de Vehículos
      </p>
    </main>
  );
}
