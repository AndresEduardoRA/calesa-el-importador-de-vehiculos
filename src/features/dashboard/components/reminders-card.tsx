import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { Card } from "@/components/ui/ui";
import { fmtDateTime, followUpTypeLabel } from "@/lib/utils";
import type { FollowUp } from "@/types/database";

/** Card "Mis recordatorios" — usada por las perspectivas advisor y admin. */
export function RemindersCard({ reminders }: { reminders: FollowUp[] }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 border-b border-(--color-line) px-5 py-3.5">
        <CalendarClock size={16} className="text-(--color-copper)" />
        <h2 className="font-semibold">Mis recordatorios</h2>
      </div>
      <RemindersBody reminders={reminders} />
    </Card>
  );
}

function RemindersBody({ reminders }: { reminders: FollowUp[] }) {
  if (reminders.length === 0) {
    return (
      <p className="px-5 py-8 text-center text-sm text-(--color-ink-faint)">
        Sin recordatorios pendientes
      </p>
    );
  }
  return (
    <ul className="divide-y divide-(--color-line)">
      {reminders.map((r) => (
        <li key={r.id} className="px-5 py-3">
          <Link href={`/leads/${r.lead_id}`} className="block hover:opacity-80">
            <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-(--color-copper)">
              {followUpTypeLabel[r.type]}
            </p>
            <p className="text-sm font-medium leading-snug">{r.summary}</p>
            <p className="mt-1 text-xs text-(--color-ink-faint)">
              {fmtDateTime(r.reminder_at)}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
