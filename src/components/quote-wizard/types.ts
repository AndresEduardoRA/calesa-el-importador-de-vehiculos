export type VehicleType = "moto" | "auto" | "usa_chile" | "hybrid";

export interface LinkedVehicle {
  id: string;
  lot: string;
  name: string;
  image_url: string | null;
}

export interface WizardState {
  lotOrUrl: string;
  linkedVehicle: LinkedVehicle | null;
  leadId: string;
  auction: number;
  fees_percent: number;
  transfer_percent: number;
  vehicleType: VehicleType | null;
  crane: number;
  transport: number;
  commission: number;
  documentation: number;
  hybrid_export_cost: number;
  fob_or_msrp: number;
  gasoline_dp_factor: number;
  ga_percent: number;
  iva_percent: number;
  ice_percent: number;
  flete: number;
  sure_percent: number;
  gto_pto: number;
  gto_garage: number;
  utility: number;
  policy_garage_invoice: number;
  policy_agencia: number;
  policy_gas_and_sao: number;
  policy_sales_invoice: number;
  policy_storage: number;
  official_dollar: number;
  blue_dollar: number;
}