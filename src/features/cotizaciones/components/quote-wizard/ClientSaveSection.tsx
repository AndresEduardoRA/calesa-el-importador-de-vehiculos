import { Loader2, Save } from "lucide-react";


interface ClientSaveSectionProps {
  saving: boolean;
  saveError: string | null;
  onSave: () => void;
}

export function ClientSaveSection({
  saving,
  saveError,
  onSave,
}: ClientSaveSectionProps) {
  return (
    <>
      <button
        type="button"
        onClick={onSave}
        disabled={saving}
        className="btn btn-copper w-full gap-1.5 py-3"
      >
        {saving ? (
          <Loader2 size={15} className="animate-spin" />
        ) : (
          <Save size={15} />
        )}
        Guardar cotización
      </button>
      {saveError && <p className="text-sm text-(--color-rust)">{saveError}</p>}
    </>
  );
}
