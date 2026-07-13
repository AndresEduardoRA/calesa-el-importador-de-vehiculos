"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Field } from "@/components/ui/ui";
import { LeadCombobox } from "@/features/cotizaciones/components/quote-wizard/LeadCombobox";
import { VehicleCombobox, type VehiclePick } from "@/features/vehiculos/components/subs/vehicle-combobox";
import { createSale } from "@/features/clientes/actions";
import { linkVehicleToLead } from "@/features/vehiculos/actions/actions";
import { shareLead } from "@/features/leads/actions";
import type { Profile } from "@/types/database";

export function RegisterSaleModal({
  open,
  onClose,
  /** Si viene de /leads/[id], el cliente ya está fijo. */
  lockedLead,
  advisors,
}: {
  open: boolean;
  onClose: () => void;
  lockedLead?: { id: string; name: string } | null;
  advisors: Pick<Profile, "id" | "full_name">[];
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [lead, setLead] = useState<{ id: string; name: string } | null>(lockedLead ?? null);
  const [vehicle, setVehicle] = useState<VehiclePick>(null);
  const [advisorId, setAdvisorId] = useState("");
  const [linkVehicle, setLinkVehicle] = useState(true);
  const [shareWithAdvisor, setShareWithAdvisor] = useState(true);

  async function submit(fd: FormData) {
    if (!lead) {
      toast.error("Selecciona un cliente.");
      return;
    }
    setSaving(true);
    fd.set("lead_id", lead.id);
    if (vehicle) fd.set("vehicle_id", vehicle.id);

    const res = await createSale(fd);
    if (res.error) {
      setSaving(false);
      toast.error(res.error);
      return;
    }

    if (vehicle && linkVehicle) {
      const r = await linkVehicleToLead(vehicle.id, lead.id, null);
      if (r.error) toast.error(`Venta registrada, pero no se pudo vincular el vehículo: ${r.error}`);
    }
    if (advisorId && shareWithAdvisor) {
      const r = await shareLead(lead.id, advisorId);
      if (r.error) toast.error(`Venta registrada, pero no se pudo compartir el lead: ${r.error}`);
    }

    setSaving(false);
    toast.success("Venta registrada");
    onClose();
    router.refresh();
  }

  return (
    <Modal open={open} onClose={onClose} title="Registrar venta" size="md">
      <form action={submit} className="space-y-4">
        {lockedLead ? (
          <Field label="Cliente">
            <input value={lockedLead.name} disabled className="input opacity-70" />
          </Field>
        ) : (
          <Field label="Cliente *">
            <LeadCombobox value={lead} onChange={setLead} />
          </Field>
        )}

        <Field label="Vehículo (opcional)">
          <VehicleCombobox value={vehicle} onChange={setVehicle} />
        </Field>

        <Field label="Asesor vendedor *">
          <select
            name="advisor_id"
            required
            value={advisorId}
            onChange={(e) => setAdvisorId(e.target.value)}
            className="select"
          >
            <option value="">Seleccionar asesor…</option>
            {advisors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Fecha">
            <input
              name="sale_date"
              type="date"
              defaultValue={new Date().toISOString().slice(0, 10)}
              className="input"
            />
          </Field>
          <Field label="Precio (USD)">
            <input name="sale_price_usd" type="number" step="0.01" className="input tabular" />
          </Field>
          <Field label="Precio (Bs)">
            <input name="sale_price_bob" type="number" step="0.01" className="input tabular" />
          </Field>
        </div>

        <Field label="Notas">
          <textarea name="notes" className="input min-h-20" />
        </Field>

        {vehicle && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={linkVehicle}
              onChange={(e) => setLinkVehicle(e.target.checked)}
            />
            Vincular este vehículo al cliente
          </label>
        )}
        {advisorId && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={shareWithAdvisor}
              onChange={(e) => setShareWithAdvisor(e.target.checked)}
            />
            Compartir este lead con el asesor
          </label>
        )}

        <div className="flex justify-end gap-2 border-t border-(--color-line) pt-3">
          <button type="button" onClick={onClose} className="btn btn-ghost btn-sm">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn btn-copper btn-sm">
            {saving && <Loader2 size={14} className="animate-spin" />} Registrar venta
          </button>
        </div>
      </form>
    </Modal>
  );
}
