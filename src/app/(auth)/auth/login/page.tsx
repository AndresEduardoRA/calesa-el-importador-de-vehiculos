import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/logo";
import { ClientLoginForm } from "./login-forms";
import { ThemeToggle } from "@/components/theme-toggle";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Acceso clientes — Importadora",
  description:
    "Ingresa al portal de clientes para ver el estado de tu importación en tiempo real.",
};

export default async function LoginPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/dashboard");

  const { data: registrationOpen, error } = await supabase.rpc(
    "get_registration_open",
  );

  if (error) {
    console.error(error);
  }

  const isRegistrationOpen = registrationOpen ?? true;
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 py-16">
      <div className="absolute right-4 top-4 z-20">
        <ThemeToggle />
      </div>
      <div className="pointer-events-none absolute -right-40 -top-40 h-125 w-125 rounded-full bg-brand-500/8 blur-3xl" />
      <div className="pointer-events-none absolute -left-32 bottom-0 h-87.5 w-87.5 rounded-full bg-brand-400/5 blur-3xl" />

      <div
        className="relative z-10 w-full max-w-md"
        style={{ animation: "fade-up 0.5s cubic-bezier(0.16,1,0.3,1) both" }}
      >
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>

        <div className="overflow-hidden rounded-3xl border border-(--color-line) bg-(--color-surface) shadow-2xl">
          <div className="border-b border-(--color-line) bg-(--color-surface-2) px-8 py-5">
            <p className="kicker">Portal del cliente</p>
            <h1 className="mt-1 text-xl font-bold">Acceso para clientes</h1>
          </div>
          <div className="px-8 py-7">
            <Suspense fallback={<div className="h-52" />}>
              <ClientLoginForm />
            </Suspense>
          </div>
        </div>

        {isRegistrationOpen && (
          <Link
            href="/auth/panel"
            className="text-brand-500 hover:text-brand-600 mt-4 inline-block text-center w-full"
          >
            Soy asesor →
          </Link>
        )}
      </div>
    </main>
  );
}
