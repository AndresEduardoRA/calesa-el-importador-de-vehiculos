"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useCallback } from "react";
import type { LogAction } from "@/types/database";

export const ACTION_LABELS: Record<LogAction, string> = {
  // Leads
  lead_created: "Lead creado",
  lead_updated: "Lead editado",
  lead_deleted: "Lead eliminado",
  lead_transferred: "Lead transferido",
  lead_shared: "Lead compartido",
  lead_unshared: "Acceso revocado",
  lead_state_changed: "Estado de lead cambiado",
  lead_password_changed: "Contraseña de portal",
  lead_viewed_profile: "Perfil de lead visto",
  // Seguimientos
  follow_up_created: "Seguimiento creado",
  follow_up_updated: "Seguimiento editado",
  follow_up_deleted: "Seguimiento eliminado",
  // Vehículos
  vehicle_created: "Vehículo creado",
  vehicle_updated: "Vehículo editado",
  vehicle_deleted: "Vehículo eliminado",
  vehicle_state_changed: "Estado de vehículo cambiado",
  vehicle_lead_linked: "Cliente vinculado",
  vehicle_lead_unlinked: "Cliente desvinculado",
  // Pagos
  vehicle_payment_created: "Pago registrado",
  vehicle_payment_updated: "Pago editado",
  vehicle_payment_deleted: "Pago eliminado",
  // Cotizaciones
  quote_created: "Cotización creada",
  quote_viewed: "Cotización vista",
  // Estados
  state_created: "Estado creado",
  state_updated: "Estado editado",
  state_deleted: "Estado eliminado",
  transition_created: "Transición creada",
  transition_deleted: "Transición eliminada",
  // Eventos
  event_created: "Evento creado",
  event_updated: "Evento editado",
  event_deleted: "Evento eliminado",
  // Usuarios
  user_blocked: "Usuario bloqueado",
  user_unblocked: "Usuario desbloqueado",
  user_role_changed: "Rol cambiado",
  profile_updated: "Perfil actualizado",
  // Etiquetas
  tag_created: "Etiqueta creada",
  tag_updated: "Etiqueta editada",
  tag_deleted: "Etiqueta eliminada",
  lead_tagged: "Etiqueta aplicada",
  lead_untagged: "Etiqueta removida",
  // Sistema
  login: "Inicio de sesión",
  logout: "Cierre de sesión",
  quote_constants_updated: "Constantes actualizadas",
};

const GROUPS: { label: string; actions: LogAction[] }[] = [
  {
    label: "Leads",
    actions: [
      "lead_created", "lead_updated", "lead_deleted",
      "lead_transferred", "lead_shared", "lead_unshared",
      "lead_state_changed", "lead_password_changed", "lead_viewed_profile",
    ],
  },
  {
    label: "Seguimientos",
    actions: ["follow_up_created", "follow_up_updated", "follow_up_deleted"],
  },
  {
    label: "Vehículos",
    actions: [
      "vehicle_created", "vehicle_updated", "vehicle_deleted",
      "vehicle_state_changed", "vehicle_lead_linked", "vehicle_lead_unlinked",
    ],
  },
  {
    label: "Pagos",
    actions: ["vehicle_payment_created", "vehicle_payment_updated", "vehicle_payment_deleted"],
  },
  {
    label: "Cotizaciones",
    actions: ["quote_created", "quote_viewed"],
  },
  {
    label: "Estados y transiciones",
    actions: [
      "state_created", "state_updated", "state_deleted",
      "transition_created", "transition_deleted",
    ],
  },
  {
    label: "Eventos",
    actions: ["event_created", "event_updated", "event_deleted"],
  },
  {
    label: "Usuarios",
    actions: ["user_blocked", "user_unblocked", "user_role_changed", "profile_updated"],
  },
  {
    label: "Etiquetas",
    actions: ["tag_created", "tag_updated", "tag_deleted", "lead_tagged", "lead_untagged"],
  },
  {
    label: "Sistema",
    actions: ["login", "logout", "quote_constants_updated"],
  },
];

export function AuditActionSelect() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const active = params.get("accion") ?? "";

  const onChange = useCallback(
    (value: string) => {
      const next = new URLSearchParams(params.toString());
      if (value) next.set("accion", value);
      else next.delete("accion");
      next.delete("page");
      router.push(`${pathname}?${next.toString()}`);
    },
    [params, pathname, router],
  );

  return (
    <select
      className="select"
      value={active}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Todas las acciones</option>
      {GROUPS.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.actions.map((a) => (
            <option key={a} value={a}>
              {ACTION_LABELS[a]}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
