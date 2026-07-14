import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/features/auth/lib/auth";
import { PageHeader } from "@/components/ui/ui";
import { PaginationBar } from "@/components/ui/pagination";
import { NotificationList } from "@/features/notificaciones/components/notification-list";
import { markRead, markAllRead } from "../../../features/notificaciones/actions";
import type { NotificationRow } from "@/types/database";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export default async function NotificacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  await requireProfile();
  const supabase = await createClient();

  const { data: notifications, count } = await supabase
    .from("notifications")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to)
    .returns<NotificationRow[]>();

  const total = count ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Bandeja"
        title="Notificaciones"
        subtitle="Subastas, cambios de estado, pagos y recordatorios."
      />
      <NotificationList
        notifications={notifications ?? []}
        onRead={markRead}
        onReadAll={markAllRead}
      />
      <PaginationBar
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
        searchParams={sp}
        basePath="/notificaciones"
      />
    </div>
  );
}
