"use client";

import { useMemo, useState } from "react";
import {
  Loader2,
  Calculator,
  Save,
  Check,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from "lucide-react";
import { Field } from "@/components/ui";
import { computeQuote, defaultInputs, type QuoteInputs } from "@/lib/quote";
import { fmtUsd, fmtBob } from "@/lib/utils";
import type { AppSettings, LeadSafe, Vehicle } from "@/types/database";
import { saveQuote } from "@/app/(app)/cotizaciones/nuevo/actions";

type SaveResult = { ok?: boolean; error?: string; id?: string };

export function QuoteCalculator({
  settings,
  vehicles,
  leads,
  overrides,
  initialVehicleId = "",
  initialLeadId = "",
}: {
  settings: AppSettings;
  vehicles: Pick<Vehicle, "id" | "name" | "lot">[];
  leads: Pick<LeadSafe, "id" | "full_name">[];
  overrides?: Partial<QuoteInputs>;
  initialVehicleId?: string;
  initialLeadId?: string;
}) {
  const defaults = useMemo(
    () => ({ ...defaultInputs(settings), ...overrides }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings],
  );
  const [inputs, setInputs] = useState<QuoteInputs>(defaults);
  const [vehicleId, setVehicleId] = useState<string>(initialVehicleId);
  const [leadId, setLeadId] = useState<string>(initialLeadId);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<SaveResult | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const computed = useMemo(() => computeQuote(inputs), [inputs]);

  function set<K extends keyof QuoteInputs>(key: K, value: string) {
    const num = Number(value);
    setInputs((p) => ({ ...p, [key]: Number.isFinite(num) ? num : 0 }));
  }

  function resetAdvanced() {
    setInputs((p) => ({
      ...p,
      commission: defaults.commission,
      documentation: defaults.documentation,
      blue_dollar: defaults.blue_dollar,
      official_dollar: defaults.official_dollar,
      fees_percent: defaults.fees_percent,
      transfer_percent: defaults.transfer_percent,
      gasoline_dp_factor: defaults.gasoline_dp_factor,
      sure_percent: defaults.sure_percent,
      flete: defaults.flete,
      gto_pto: defaults.gto_pto,
      gto_garage: defaults.gto_garage,
      utility: defaults.utility,
      ga_percent: defaults.ga_percent,
      iva_percent: defaults.iva_percent,
      ice_percent: defaults.ice_percent,
      policy_garage_invoice: defaults.policy_garage_invoice,
      policy_agencia: defaults.policy_agencia,
      policy_gas_and_sao: defaults.policy_gas_and_sao,
      policy_sales_invoice: defaults.policy_sales_invoice,
      policy_storage: defaults.policy_storage,
    }));
  }

  const advancedModified =
    inputs.commission !== defaults.commission ||
    inputs.documentation !== defaults.documentation ||
    inputs.blue_dollar !== defaults.blue_dollar ||
    inputs.official_dollar !== defaults.official_dollar ||
    inputs.fees_percent !== defaults.fees_percent ||
    inputs.transfer_percent !== defaults.transfer_percent ||
    inputs.gasoline_dp_factor !== defaults.gasoline_dp_factor ||
    inputs.sure_percent !== defaults.sure_percent ||
    inputs.flete !== defaults.flete ||
    inputs.gto_pto !== defaults.gto_pto ||
    inputs.gto_garage !== defaults.gto_garage ||
    inputs.utility !== defaults.utility ||
    inputs.ga_percent !== defaults.ga_percent ||
    inputs.iva_percent !== defaults.iva_percent ||
    inputs.ice_percent !== defaults.ice_percent ||
    inputs.policy_garage_invoice !== defaults.policy_garage_invoice ||
    inputs.policy_agencia !== defaults.policy_agencia ||
    inputs.policy_gas_and_sao !== defaults.policy_gas_and_sao ||
    inputs.policy_sales_invoice !== defaults.policy_sales_invoice ||
    inputs.policy_storage !== defaults.policy_storage;

  async function onSave() {
    setSaving(true);
    setResult(null);
    const res = await saveQuote(inputs, {
      vehicle_id: vehicleId || null,
      lead_id: leadId || null,
    });
    setSaving(false);
    setResult(res);
  }

  const rows: {
    label: string;
    value: string;
    muted?: boolean;
    dim?: boolean;
    color?: "yellow" | "green";
  }[] = [
    { label: "Subasta", value: fmtUsd(inputs.auction), color: "yellow" },
    {
      label: `Fees (${(inputs.fees_percent * 100).toFixed(1)}%)`,
      value: fmtUsd(computed.computed_fees),
      color: "yellow",
    },
    {
      label: `Transferencia (${(inputs.transfer_percent * 100).toFixed(1)}%)`,
      value: fmtUsd(computed.computed_transfer_usa),
      color: "yellow",
    },
    { label: "Grúa", value: fmtUsd(inputs.crane), color: "green" },
    {
      label: "Transporte USA",
      value: fmtUsd(inputs.transport),
      color: "green",
    },
    { label: "Comisión", value: fmtUsd(inputs.commission), color: "green" },
    {
      label: "Documentación",
      value: fmtUsd(inputs.documentation),
      color: "green",
    },
    ...(inputs.hybrid_export_cost > 0
      ? [
          {
            label: "Costo exportación híbrido",
            value: fmtUsd(inputs.hybrid_export_cost),
          },
        ]
      : []),
    // CIF components — used as tax base, not added directly to total
    {
      label: "FOB dep. (×factor)",
      value: fmtUsd(computed.breakdown.fob_base),
      dim: true,
      color: "yellow",
    },
    {
      label: "Flete marítimo",
      value: fmtUsd(computed.breakdown.freight),
      dim: true,
    },
    { label: "Seguro", value: fmtUsd(computed.breakdown.insurance), dim: true },
    {
      label: "Gastos fijos (gto + garaje + utilidad)",
      value: fmtUsd(computed.breakdown.fixed_costs),
      dim: true,
    },
    {
      label: "CIF (base imponible)",
      value: fmtUsd(computed.computed_cif),
      muted: true,
    },
    // Taxes calculated from CIF
    {
      label: "GA (Gravamen Arancelario)",
      value: fmtUsd(computed.computed_tax_ga),
    },
    { label: "ICE", value: fmtUsd(computed.computed_tax_ice) },
    {
      label: "IVA importación",
      value: fmtUsd(computed.computed_tax_iva),
    },
    {
      label: "Impuestos (total)",
      value: fmtUsd(computed.computed_tax_total),
      muted: true,
    },
    {
      label: "Despacho / póliza",
      value: fmtUsd(computed.computed_policy),
      color: "green",
    },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Inputs */}
      <div className="space-y-5">
        {/* ── Main: per-vehicle inputs ── */}
        <div className="card p-5">
          <h2 className="mb-4 flex items-center gap-2 font-semibold">
            <Calculator size={16} className="text-(--color-copper)" /> Datos de
            la cotización
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Precio subasta (USD)"
              info="Precio estimado para ganar la subasta, basado en históricos y un margen de seguridad."
            >
              <input
                type="number"
                className="input tabular input-yellow"
                value={inputs.auction || ""}
                onChange={(e) => set("auction", e.target.value)}
              />
            </Field>
            <Field
              label="FOB / MSRP (USD)"
              info="Precio FOB (Free On Board) o MSRP (precio sugerido de fábrica). Se usa como base para calcular el valor CIF declarado ante la aduana boliviana."
            >
              <input
                type="number"
                className="input tabular input-yellow"
                value={inputs.fob_or_msrp || ""}
                onChange={(e) => set("fob_or_msrp", e.target.value)}
              />
            </Field>
            <Field
              label="Grúa (USD)"
              info="Costo del servicio de grúa para trasladar el vehículo desde la subasta hasta el puerto o depósito de exportación en EE.UU."
            >
              <input
                type="number"
                className="input tabular input-green"
                value={inputs.crane || ""}
                onChange={(e) => set("crane", e.target.value)}
              />
            </Field>
            <Field
              label="Transporte USA (USD)"
              info="Costo del transporte terrestre dentro de EE.UU., desde el depósito de la subasta hasta el puerto de embarque."
            >
              <input
                type="number"
                className="input tabular input-green"
                value={inputs.transport || ""}
                onChange={(e) => set("transport", e.target.value)}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field
                label="Costo exportación híbrido (USD)"
                hint="Recargo para híbridos al tipo de cambio paralelo."
                info="Recargo adicional aplicable a vehículos híbridos para cubrir costos especiales de exportación (permisos, gestiones adicionales)."
              >
                <input
                  type="number"
                  className="input tabular input-green"
                  value={inputs.hybrid_export_cost || ""}
                  onChange={(e) => set("hybrid_export_cost", e.target.value)}
                />
              </Field>
            </div>

            {/* TIPOS DE CAMBIO */}
            <div className="sm:col-span-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Dólar oficial (BOB/USD)"
                  info="Tipo de cambio oficial del Banco Central de Bolivia (Bs por USD). Se usa para expresar el costo total en bolivianos al tipo oficial."
                >
                  <input
                    type="number"
                    step="0.01"
                    className="input tabular input-yellow"
                    value={inputs.official_dollar}
                    onChange={(e) => set("official_dollar", e.target.value)}
                  />
                </Field>
                <Field
                  label="Dólar paralelo (BOB/USD)"
                  info="Tipo de cambio del mercado paralelo (Bs por USD). Se usa para mostrar el precio total en dólares paralelos."
                >
                  <input
                    type="number"
                    step="0.01"
                    className="input tabular input-yellow"
                    value={inputs.blue_dollar}
                    onChange={(e) => set("blue_dollar", e.target.value)}
                  />
                </Field>
              </div>
            </div>
          </div>
        </div>

        {/* ── Advanced: settings-derived constants, collapsible ── */}
        <div className="card overflow-hidden">
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            className="flex w-full items-center justify-between p-5 text-left"
          >
            <span className="flex items-center gap-2 font-semibold">
              Configuración avanzada
              {advancedModified && (
                <span className="badge badge-copper text-xs">modificada</span>
              )}
            </span>
            {advancedOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {advancedOpen && (
            <div className="border-t border-(--color-line) p-5 space-y-6">
              <p className="text-xs text-(--color-ink-faint)">
                Valores por defecto de Configuración. Modifícalos solo para esta
                cotización.
              </p>

              {/* USA-side */}
              <div>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Costos USA
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Comisión (USD)"
                    info="Comisión cobrada por gestionar la compra del vehículo en la subasta y coordinar la exportación."
                  >
                    <input
                      type="number"
                      className="input tabular input-green"
                      value={inputs.commission}
                      onChange={(e) => set("commission", e.target.value)}
                    />
                  </Field>
                  <Field
                    label="Documentación (USD)"
                    info="Gastos de documentación y trámites en EE.UU."
                  >
                    <input
                      type="number"
                      className="input tabular input-green"
                      value={inputs.documentation}
                      onChange={(e) => set("documentation", e.target.value)}
                    />
                  </Field>
                  <Field
                    label="% Fees subasta"
                    info="Porcentaje aplicado sobre el precio de subasta para calcular las tarifas del portal (Copart, IAAI). Varía según el precio final del vehículo."
                  >
                    <input
                      type="number"
                      step="0.001"
                      className="input tabular input-yellow"
                      value={inputs.fees_percent}
                      onChange={(e) => set("fees_percent", e.target.value)}
                    />
                  </Field>
                  <Field
                    label="% Transferencia"
                    info="Porcentaje sobre el precio de subasta para calcular los costos de transferencia y registro del vehículo en EE.UU."
                  >
                    <input
                      type="number"
                      step="0.001"
                      className="input tabular input-yellow"
                      value={inputs.transfer_percent}
                      onChange={(e) => set("transfer_percent", e.target.value)}
                    />
                  </Field>
                </div>
              </div>

              {/* CIF */}
              <div>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Base imponible CIF
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Factor DP gasolina"
                    hint="Se multiplica al FOB/MSRP."
                  >
                    <input
                      type="number"
                      step="0.001"
                      className="input tabular"
                      value={inputs.gasoline_dp_factor}
                      onChange={(e) =>
                        set("gasoline_dp_factor", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="% Seguro">
                    <input
                      type="number"
                      step="0.001"
                      className="input tabular"
                      value={inputs.sure_percent}
                      onChange={(e) => set("sure_percent", e.target.value)}
                    />
                  </Field>
                  <Field label="Flete marítimo (USD)">
                    <input
                      type="number"
                      className="input tabular"
                      value={inputs.flete}
                      onChange={(e) => set("flete", e.target.value)}
                    />
                  </Field>
                  <Field label="Gastos PTO (USD)">
                    <input
                      type="number"
                      className="input tabular"
                      value={inputs.gto_pto}
                      onChange={(e) => set("gto_pto", e.target.value)}
                    />
                  </Field>
                  <Field label="Gastos garaje (USD)">
                    <input
                      type="number"
                      className="input tabular"
                      value={inputs.gto_garage}
                      onChange={(e) => set("gto_garage", e.target.value)}
                    />
                  </Field>
                  <Field label="Utilidad (USD)">
                    <input
                      type="number"
                      className="input tabular"
                      value={inputs.utility}
                      onChange={(e) => set("utility", e.target.value)}
                    />
                  </Field>
                </div>
              </div>

              {/* Taxes */}
              <div>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Impuestos bolivianos
                </h3>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="% GA">
                    <input
                      type="number"
                      step="0.001"
                      className="input tabular"
                      value={inputs.ga_percent}
                      onChange={(e) => set("ga_percent", e.target.value)}
                    />
                  </Field>
                  <Field label="% ICE">
                    <input
                      type="number"
                      step="0.001"
                      className="input tabular"
                      value={inputs.ice_percent}
                      onChange={(e) => set("ice_percent", e.target.value)}
                    />
                  </Field>
                  <Field label="% IVA">
                    <input
                      type="number"
                      step="0.001"
                      className="input tabular"
                      value={inputs.iva_percent}
                      onChange={(e) => set("iva_percent", e.target.value)}
                    />
                  </Field>
                </div>
              </div>

              {/* Policy */}
              <div>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Despacho / póliza (USD)
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Factura garaje">
                    <input
                      type="number"
                      className="input tabular"
                      value={inputs.policy_garage_invoice}
                      onChange={(e) =>
                        set("policy_garage_invoice", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="Agencia">
                    <input
                      type="number"
                      className="input tabular"
                      value={inputs.policy_agencia}
                      onChange={(e) => set("policy_agencia", e.target.value)}
                    />
                  </Field>
                  <Field label="Gas y SAO">
                    <input
                      type="number"
                      className="input tabular"
                      value={inputs.policy_gas_and_sao}
                      onChange={(e) =>
                        set("policy_gas_and_sao", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="Factura ventas">
                    <input
                      type="number"
                      className="input tabular"
                      value={inputs.policy_sales_invoice}
                      onChange={(e) =>
                        set("policy_sales_invoice", e.target.value)
                      }
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label="Almacenaje">
                      <input
                        type="number"
                        className="input tabular"
                        value={inputs.policy_storage}
                        onChange={(e) => set("policy_storage", e.target.value)}
                      />
                    </Field>
                  </div>
                </div>
              </div>

              {advancedModified && (
                <button
                  type="button"
                  onClick={resetAdvanced}
                  className="btn btn-ghost btn-sm gap-1.5"
                >
                  <RotateCcw size={13} />
                  Restablecer valores de Configuración
                </button>
              )}
            </div>
          )}
        </div>

        {/* ── Link to vehicle / lead ── */}
        <div className="card p-5">
          <h2 className="mb-4 font-semibold">Vincular (opcional)</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Vehículo">
              <select
                className="select"
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
              >
                <option value="">— Ninguno —</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.lot} · {v.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Cliente / lead">
              <select
                className="select"
                value={leadId}
                onChange={(e) => setLeadId(e.target.value)}
              >
                <option value="">— Ninguno —</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.full_name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </div>

      {/* Result */}
      <div className="space-y-5">
        <div className="card p-5">
          <h2 className="mb-4 font-semibold">Desglose</h2>
          <dl className="space-y-1.5">
            {rows.map((r, i) => (
              <div
                key={i}
                className={`flex items-baseline justify-between gap-4 rounded px-1.5 py-1 text-sm ${
                  r.muted
                    ? "border-t border-(--color-line) pt-2 font-medium"
                    : ""
                } ${r.dim ? "opacity-50" : ""} ${
                  r.color === "yellow"
                    ? "bg-amber-50 dark:bg-amber-900/25"
                    : r.color === "green"
                      ? "bg-emerald-50 dark:bg-emerald-900/25"
                      : ""
                }`}
              >
                <dt className="text-(--color-ink-soft)">{r.label}</dt>
                <dd className="tabular">{r.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="card overflow-hidden">
          <div className="bg-(--color-ink) p-5 text-(--color-paper)">
            <p className="text-xs uppercase tracking-wide opacity-70">
              Costo total estimado
            </p>
            <p className="tabular mt-1 text-4xl font-bold">
              {fmtUsd(computed.computed_total_usd)}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="opacity-70">En Bs (oficial)</p>
                <p className="tabular font-semibold">
                  {fmtBob(computed.computed_total_bob)}
                </p>
              </div>
              <div>
                <p className="opacity-70">USD (paralelo)</p>
                <p className="tabular font-semibold">
                  {fmtUsd(computed.computed_total_usd_blue)}
                </p>
              </div>
            </div>
          </div>
          <div className="p-5">
            <button
              onClick={onSave}
              disabled={saving}
              className="btn btn-copper w-full"
            >
              {saving ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Save size={15} />
              )}
              Guardar cotización
            </button>
            {result?.error && (
              <p className="mt-2 text-sm text-(--color-rust)">{result.error}</p>
            )}
            {result?.ok && (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-pine">
                <Check size={15} /> Cotización guardada.
              </p>
            )}
          </div>
        </div>

        <p className="text-xs text-(--color-ink-faint)">
          Los valores en Configuración avanzada se cargan desde Configuración
          del sistema y pueden ajustarse por cotización sin afectar los valores
          globales.
        </p>
      </div>
    </div>
  );
}
