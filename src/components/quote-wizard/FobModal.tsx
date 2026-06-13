"use client";

import { ExternalLink } from "lucide-react";
import { Modal } from "@/components/modal";

const FOB_LINKS: { label: string; href: string; description: string }[] = [
  {
    label: "Aduana",
    href: "https://appanf.aduana.gob.bo/bctp-externo/#/bctp-vehiculo",
    description: "Valor de mercado para autos de pasajeros",
  },
];

export function FobModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Valor Tabla (FOB / MSRP)" size="sm">
      <div className="space-y-4">
        <div className="space-y-1">
          <p className="text-sm text-(--color-ink)">
            El <strong>FOB</strong> (Free On Board) es el valor del vehículo en
            el puerto de origen, sin incluir flete ni seguro.
          </p>
          <p className="text-sm text-(--color-ink)">
            El <strong>MSRP</strong> (Manufacturer&apos;s Suggested Retail
            Price) es el precio de lista del fabricante, usado como referencia
            cuando no hay valor FOB disponible.
          </p>
          <p className="text-xs text-(--color-ink-soft) mt-2">
            Consulte las siguientes fuentes para obtener el valor del vehículo:
          </p>
        </div>

        <div className="space-y-2">
          {FOB_LINKS.map(({ label, href, description }) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-lg border border-(--color-line) px-4 py-3 transition-colors hover:border-(--color-copper) hover:bg-(--color-copper)/5"
            >
              <div>
                <p className="text-sm font-semibold">{label}</p>
                <p className="text-xs text-(--color-ink-soft)">{description}</p>
              </div>
              <ExternalLink size={14} className="shrink-0 text-(--color-ink-faint)" />
            </a>
          ))}
        </div>
      </div>
    </Modal>
  );
}
