// Formas de PRESENTACIÓN del peritaje (appraisal): las produce `cotizaciones`
// con sus builders (ver cotizaciones/lib/quote-appraisal.ts) y las renderiza
// `share` (components/appraisal-page/ + QuoteAppraisalButton). Sin
// dependencias de cotizaciones.

import type { AppraisalAmounts } from './quote-appraisal-amounts'
import type { ShareExchangeMode } from '@/features/share/types'

export type AppraisalLineItem = {
  label: string
  value: number
  hint?: string
}

export type AppraisalSection = {
  title: string
  items: AppraisalLineItem[]
}

export type QuoteAppraisalAttachment = {
  id: string
  filename: string
  kind: string
  sizeBytes: number | null
  createdAt: string
  signedUrl: string | null
  storagePath: string
}

export type QuoteAppraisalVehicle = {
  name: string
  year: number | null
  lot: string
  vin: string | null
  imageUrl: string | null
  color: string | null
  mileage: number | null
  transmission: string | null
  engineType: string | null
  cylinders: string | null
  drivetrain: string | null
  fuelType: string | null
  primaryDamage: string | null
  secondaryDamage: string | null
  hasKey: boolean | null
  runAndDrive: boolean | null
  titleCode: string | null
  auctionDate: string | null
  auctionEndAt: string | null
  yardTimeZone: string | null
  sourceUrl: string | null
}

export type QuoteAppraisalData = {
  quoteId: string
  title: string
  vehicleTypeLabel: string | null
  kindLabel: string
  statusLabel: string
  statusClass: string
  createdAtLabel: string
  generatedAtLabel: string
  asesor: string
  logoUrl?: string | null | undefined

  vehicle: QuoteAppraisalVehicle | null
  leadName: string | null

  officialDollar: number
  blueDollar: number
  customsDollar: number
  unifiedDollar: number | null
  exchangeMode: ShareExchangeMode

  sections: AppraisalSection[]

  /**
   * La tabla única de montos (ver `quote-appraisal-amounts.ts`): la barra
   * apilada, los porcentajes, los subtotales y los dos totales de la card
   * nueva salen todos de acá. `sections` queda para compatibilidad — el
   * render nuevo no la usa — candidato a limpieza futura (ver DECISIONES.md).
   */
  amounts: AppraisalAmounts

  totalUsdBlue: number
  /**
   * `null` cuando el origen NO tiene un total "oficial" separado (hoy, sólo
   * Oficina: precio cerrado, sin un USD oficial distinto del acordado). Es
   * además la única señal que la tarjeta necesita para decidir qué totales
   * pinta: antes había un `isChina: boolean` al lado que decía lo mismo con
   * nombre de país, y se borró al aparecer un tercer origen sin total
   * oficial.
   *
   * China SÍ lo tiene (derivado de `china_snapshot`, nunca `null` para una
   * cotización escrita por el motor — ver `chinaNominalTotalUsd`): antes no
   * había una lectura "oficial" distinta del paralelo que mostrar, ahora hay
   * un número real y `EXCHANGE_MODES_BY_SOURCE.china` ofrece `'official'`/
   * `'both'` para mostrarlo.
   */
  totalUsdOfficial: number | null
  /** Total en USD reexpresado al tipo de cambio aduanero. */
  totalUsdCustoms: number
  totalBob: number
  /**
   * Segundo boliviano, al TC oficial — solo Oficina lo produce (ver
   * `totalUsdOfficial`: ahí no hay un total oficial separado en USD, pero el
   * Bs sí varía según el TC elegido). `null` en USA/China.
   */
  totalBobOfficial: number | null
  showBob: boolean
  participationGuarantee: number
  showParticipationGuarantee: boolean

  attachments: QuoteAppraisalAttachment[]

  reportsCount: number
  reportReason: string | null
  reportedAtLabel: string | null
}

export const DISCLAIMER =
  'Nota: Esta es una cotización referencial. Los valores deben ajustarse según el resultado final de la subasta y el tipo de cambio del día que se realicen los pagos.'
