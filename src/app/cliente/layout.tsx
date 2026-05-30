import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { Logo } from "@/components/logo";
import { ClienteNav } from "@/components/cliente-nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { getClientSession } from "@/lib/client-session";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function ClienteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getClientSession();
  if (!session) redirect("/auth/login?reason=expired");

  const supabase = createAdminClient();
  const { data: lead } = await supabase
    .from("leads")
    .select("full_name")
    .eq("id", session.lead_id)
    .maybeSingle<{ full_name: string }>();

  return (
    <div className="flex min-h-screen flex-col bg-(--color-surface-2)">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-(--color-line) bg-(--color-surface)/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3 sm:px-6">
          <Logo />
          <div className="flex items-center gap-3">
            {lead?.full_name && (
              <div className="hidden text-right sm:block">
                <p className="text-xs text-(--color-ink-faint)">Bienvenido</p>
                <p className="text-sm font-semibold text-(--color-ink)">
                  {lead.full_name}
                </p>
              </div>
            )}
            <ThemeToggle />
            <Link
              href="/cliente/logout"
              className="flex items-center gap-1.5 rounded-xl border border-(--color-line) bg-(--color-surface) px-3 py-2 text-xs font-medium text-(--color-ink-soft) transition hover:border-(--color-line-strong) hover:text-(--color-ink)"
            >
              <LogOut className="h-3.5 w-3.5" />
              Salir
            </Link>
          </div>
        </div>
      </header>

      {/* Tab navigation */}
      <ClienteNav />

      {/* Content */}
      <main className="flex-1 px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-4xl">{children}</div>
      </main>

      <footer className="border-t border-(--color-line) px-4 py-4 text-center text-xs text-(--color-ink-faint)">
        Portal del cliente · Importadora
      </footer>
    </div>
  );
}
