"use client";

import { useState } from "react";
import { Settings } from "lucide-react";
import { Modal } from "@/components/ui/modal";

export function ConfiguracionModal({ panel }: { panel: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-ghost btn-sm w-full justify-center gap-2"
      >
        <Settings size={14} />
        Ver configuración completa
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Configuración"
        size="full"
        noPadding={false}
      >
        {panel}
      </Modal>
    </>
  );
}
