import Link from "next/link";
import { Car, Users, Bell, Gavel } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/ui";

/** Los 4 contadores del tope del dashboard — iguales para todas las perspectivas. */
export async function DashboardStats({ profileId }: { profileId: string }) {
  const supabase = await createClient();

  const [vehiclesCount, leadsCount, auctionsCount, unreadCount] =
    await Promise.all([
      supabase
        .from("vehicles")
        .select("*", { count: "exact", head: true })
        .is("deleted_at", null),
      supabase.from("leads_safe").select("*", { count: "exact", head: true }),
      supabase
        .from("vehicles")
        .select("*", { count: "exact", head: true })
        .is("deleted_at", null)
        .not("auction_end_at", "is", null)
        .gt("auction_end_at", new Date().toISOString()),
      supabase
        .from("notifications")
        .select("*", { count: "exact", head: true })
        .eq("recipient_id", profileId)
        .eq("is_read", false),
    ]);

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatLink
        href="/vehiculos"
        icon={<Car size={16} />}
        label="Vehículos"
        value={vehiclesCount.count ?? 0}
      />
      <StatLink
        href="/leads"
        icon={<Users size={16} />}
        label="Leads accesibles"
        value={leadsCount.count ?? 0}
      />
      <StatLink
        href="/vehiculos?subasta=activa"
        icon={<Gavel size={16} />}
        label="Subastas activas"
        value={auctionsCount.count ?? 0}
        accent
      />
      <StatLink
        href="/notificaciones"
        icon={<Bell size={16} />}
        label="Sin leer"
        value={unreadCount.count ?? 0}
      />
    </div>
  );
}

function StatLink({
  href,
  icon,
  label,
  value,
  accent,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  value: number;
  accent?: boolean;
}) {
  return (
    <Link href={href} className="group">
      <Card className="p-4 transition-colors group-hover:border-(--color-line-strong)">
        <div className="flex items-center gap-2 text-(--color-ink-faint)">
          {icon}
          <span className="text-[0.68rem] font-bold uppercase tracking-widest">
            {label}
          </span>
        </div>
        <p
          className={`tabular mt-3 text-3xl font-semibold leading-none ${accent ? "text-(--color-copper)" : ""}`}
        >
          {value}
        </p>
      </Card>
    </Link>
  );
}
