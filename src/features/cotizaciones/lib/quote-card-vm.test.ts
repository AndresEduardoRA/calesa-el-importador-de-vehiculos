import { describe, expect, it } from 'vitest'
import {
  quoteValidationLevel,
  toQuoteCardVM,
  type QuoteCardVmContext,
} from '@/features/cotizaciones/lib/quote-card-vm'
import type { QuoteDetail } from '@/features/cotizaciones/types'

function baseQuote(overrides: Partial<QuoteDetail> = {}): QuoteDetail {
  return {
    id: 'quote-1',
    created_at: '2026-08-20T12:00:00.000Z',
    created_by: 'advisor-1',
    auction: 4000,
    fob_or_msrp: 0,
    crane: 200,
    transport: 300,
    commission: 500,
    documentation: 700,
    discount_usd: null,
    hybrid_export_cost: 0,
    special_usa_account_enabled: null,
    special_usa_account: null,
    blue_dollar: 10,
    official_dollar: 6.97,
    fees_percent: 0,
    transfer_percent: 0,
    computed_fees: null,
    computed_transfer_usa: null,
    computed_cif: null,
    computed_tax_ga: null,
    computed_tax_iva: null,
    computed_tax_ice: null,
    computed_tax_total: null,
    computed_policy: null,
    computed_total_usd: 5000,
    computed_total_bob: 34790,
    computed_total_usd_blue: 3479,
    computed_total_unified: null,
    unified_dollar: 0,
    participation_guarantee: 0,
    show_participation_guarantee: false,
    favorites_count: 0,
    reports_count: 0,
    constants_snapshot: null,
    import_source: 'usa',
    china_snapshot: null,
    catalog_vehicle_id: null,
    office_vehicle_id: null,
    dealer_container: null,
    dealer_pair_id: null,
    dealer_destination: null,
    dealer_vehicle_id: null,
    card_template_version_id: null,
    status: 'active',
    kind: 'preliminary',
    reference_url: null,
    title: 'Toyota Corolla 2020',
    invoice_number: null,
    invoice_url: null,
    invoice_amount_usd: null,
    invoice_date: null,
    exchange_mode: null,
    show_bob: false,
    vehicle: {
      id: 'vehicle-1',
      name: 'Toyota Corolla 2020',
      lot: '12345',
      year: 2020,
      image_url: null,
      image_url_2: null,
      image_url_3: null,
      image_url_4: null,
      image_url_5: null,
      source_url: null,
      auction_date: null,
      auction_end_at: null,
      yard_time_zone: null,
      color: null,
      mileage: null,
      transmission: null,
      engine_type: null,
      cylinders: null,
      drivetrain: null,
      fuel_type: null,
      primary_damage: null,
      secondary_damage: null,
      has_key: null,
      run_and_drive: null,
      title_code: null,
      auction_note: null,
    },
    lead: { id: 'lead-1', full_name: 'Juana Pérez' },
    creator: { handle: 'asesor1', full_name: 'Marcos Rojas' },
    participation_guarantee_percent: 0,
    formula_version_id: null,
    reported_by: null,
    reported_at: null,
    report_reason: null,
    reporter: null,
    office: null,
    ...overrides,
  }
}

function baseCtx(
  overrides: Partial<QuoteCardVmContext> = {},
): QuoteCardVmContext {
  return {
    currentUserId: 'advisor-1',
    currentUserRole: 'advisor',
    status: 'active',
    live: false,
    resolvedExchangeMode: 'official',
    isFav: false,
    isLastVisited: false,
    ...overrides,
  }
}

describe('quoteValidationLevel', () => {
  it('es "valid" sin reportes y status activo', () => {
    expect(quoteValidationLevel('active', 0)).toBe('valid')
  })

  it('es "valid" con reportsCount null/undefined', () => {
    expect(quoteValidationLevel('active', null)).toBe('valid')
    expect(quoteValidationLevel('active', undefined)).toBe('valid')
  })

  it('es "reported" justo en el corte (1 reporte)', () => {
    expect(quoteValidationLevel('active', 1)).toBe('reported')
  })

  it('es "invalid" sin importar reportsCount', () => {
    expect(quoteValidationLevel('invalid', 0)).toBe('invalid')
    expect(quoteValidationLevel('invalid', 5)).toBe('invalid')
  })
})

describe('toQuoteCardVM — validation', () => {
  it('valid: label "Vigente" y reason null', () => {
    const vm = toQuoteCardVM(baseQuote(), baseCtx())
    expect(vm.validation).toEqual({
      level: 'valid',
      label: 'Vigente',
      reason: null,
    })
  })

  it('reported con motivo: label "Reportada" y reason presente', () => {
    const vm = toQuoteCardVM(
      baseQuote({ reports_count: 1, report_reason: 'Precio desactualizado' }),
      baseCtx({ status: 'active' }),
    )
    expect(vm.validation.level).toBe('reported')
    expect(vm.validation.label).toBe('Reportada')
    expect(vm.validation.reason).toBe('Precio desactualizado')
  })

  it('reported sin motivo: reason queda null, no se fabrica texto', () => {
    const vm = toQuoteCardVM(
      baseQuote({ reports_count: 1, report_reason: null }),
      baseCtx(),
    )
    expect(vm.validation.level).toBe('reported')
    expect(vm.validation.reason).toBeNull()
  })

  it('invalid sin motivo: label "Inválida" y reason null (invalidar no persiste motivo)', () => {
    const vm = toQuoteCardVM(
      baseQuote({ report_reason: null }),
      baseCtx({ status: 'invalid' }),
    )
    expect(vm.validation).toEqual({
      level: 'invalid',
      label: 'Inválida',
      reason: null,
    })
  })
})

describe('toQuoteCardVM — price.kind (heurística no_cost)', () => {
  it('no_cost cuando los 6 costos base están en 0', () => {
    const vm = toQuoteCardVM(
      baseQuote({
        auction: 0,
        fob_or_msrp: 0,
        crane: 0,
        transport: 0,
        commission: 0,
        documentation: 0,
      }),
      baseCtx(),
    )
    expect(vm.price.kind).toBe('no_cost')
  })

  it('priced cuando cualquiera de los 6 costos base tiene valor real', () => {
    const vm = toQuoteCardVM(
      baseQuote({
        auction: 0,
        fob_or_msrp: 0,
        crane: 0,
        transport: 0,
        commission: 0,
        documentation: 700,
      }),
      baseCtx(),
    )
    expect(vm.price.kind).toBe('priced')
  })
})

describe('toQuoteCardVM — price (montos y spread)', () => {
  it('computed_total_usd null: official cae a 0 sin romper', () => {
    const vm = toQuoteCardVM(
      baseQuote({ computed_total_usd: null }),
      baseCtx({ resolvedExchangeMode: 'official' }),
    )
    expect(vm.price.official).toBe(0)
    expect(vm.price.primary).toEqual({
      amountUsd: 0,
      label: 'Oficial',
      amountBob: null,
    })
  })

  it('exchange_mode "official": primary es computed_total_usd con label "Oficial", sin Bs (show_bob false)', () => {
    const vm = toQuoteCardVM(
      baseQuote(),
      baseCtx({ resolvedExchangeMode: 'official' }),
    )
    expect(vm.price.primary).toEqual({
      amountUsd: 5000,
      label: 'Oficial',
      amountBob: null,
    })
    expect(vm.price.spreadPercent).toBeCloseTo(-30.42, 1)
  })

  it('exchange_mode "blue": primary es computed_total_usd_blue con label "Paralelo", sin Bs (show_bob false)', () => {
    const vm = toQuoteCardVM(
      baseQuote(),
      baseCtx({ resolvedExchangeMode: 'blue' }),
    )
    expect(vm.price.primary).toEqual({
      amountUsd: 3479,
      label: 'Paralelo',
      amountBob: null,
    })
    expect(vm.price.spreadPercent).toBeCloseTo(-30.42, 1)
  })

  it('exchange_mode "unified": primary es computed_total_usd_blue con label "Unificado", sin Bs (show_bob false)', () => {
    const vm = toQuoteCardVM(
      baseQuote(),
      baseCtx({ resolvedExchangeMode: 'unified' }),
    )
    expect(vm.price.primary).toEqual({
      amountUsd: 3479,
      label: 'Unificado',
      amountBob: null,
    })
  })

  it('exchange_mode "both": primary usa el total blue sin label, más el bob secundario cuando show_bob es true', () => {
    const vm = toQuoteCardVM(
      baseQuote({ show_bob: true }),
      baseCtx({ resolvedExchangeMode: 'both' }),
    )
    expect(vm.price.primary).toEqual({
      amountUsd: 3479,
      label: null,
      amountBob: 34790,
    })
  })

  it('exchange_mode "both" con show_bob false: sin el bob secundario (antes se mostraba igual, ignorando show_bob)', () => {
    const vm = toQuoteCardVM(
      baseQuote({ show_bob: false }),
      baseCtx({ resolvedExchangeMode: 'both' }),
    )
    expect(vm.price.primary.amountBob).toBeNull()
  })

  it('show_bob gobierna el Bs en TODOS los modos, no sólo "both" — mismo criterio que el drawer y el export (amountBob es siempre computed_total_bob, el mismo número en los cuatro modos)', () => {
    const quote = baseQuote({ show_bob: true, computed_total_bob: 34790 })
    for (const mode of ['official', 'blue', 'unified', 'both'] as const) {
      const vm = toQuoteCardVM(quote, baseCtx({ resolvedExchangeMode: mode }))
      expect(vm.price.primary.amountBob).toBe(34790)
    }
  })

  it('China con show_bob true en modo "blue" o "unified" (los únicos válidos ahí desde que el default es por origen): la tarjeta muestra Bs', () => {
    const chinaQuote = baseQuote({
      import_source: 'china',
      show_bob: true,
      computed_total_bob: 34790,
    })
    for (const mode of ['blue', 'unified'] as const) {
      const vm = toQuoteCardVM(
        chinaQuote,
        baseCtx({ resolvedExchangeMode: mode }),
      )
      expect(vm.price.primary.amountBob).toBe(34790)
    }
  })

  it('spreadPercent es null cuando blue_dollar es 0 (nunca se registró tasa paralela)', () => {
    const vm = toQuoteCardVM(
      baseQuote({ blue_dollar: 0, computed_total_usd_blue: 0 }),
      baseCtx(),
    )
    expect(vm.price.spreadPercent).toBeNull()
  })

  it('spreadPercent es null si el total oficial es 0 (evita dividir por cero)', () => {
    const vm = toQuoteCardVM(baseQuote({ computed_total_usd: 0 }), baseCtx())
    expect(vm.price.spreadPercent).toBeNull()
  })
})

describe('toQuoteCardVM — primaryAction "valid" (convertir en venta)', () => {
  it('valid, autor, sin frenos: habilitada, sin motivo', () => {
    const vm = toQuoteCardVM(baseQuote(), baseCtx())
    expect(vm.primaryAction).toEqual({
      key: 'convert_to_sale',
      label: 'Convertir en venta',
      enabled: true,
      disabledReason: null,
    })
  })

  it('valid, admin/owner que no es el autor: también habilitada', () => {
    const vm = toQuoteCardVM(
      baseQuote({ created_by: 'advisor-2' }),
      baseCtx({ currentUserId: 'admin-1', currentUserRole: 'admin' }),
    )
    expect(vm.primaryAction.enabled).toBe(true)
    expect(vm.primaryAction.disabledReason).toBeNull()
  })

  it('Compra dealer USA: deshabilitada con el motivo de «sólo preventa», aunque mire su autor', () => {
    const vm = toQuoteCardVM(
      baseQuote({
        import_source: 'dealer',
        vehicle: null,
        dealer_container: 20,
        computed_total_usd_blue: 109600,
        computed_total_usd: 110460,
      }),
      baseCtx(),
    )
    expect(vm.primaryAction).toMatchObject({
      key: 'convert_to_sale',
      enabled: false,
      disabledReason:
        'Una compra dealer USA es sólo preventa: cuando se compre, se crea el vehículo USA y se cotiza la final ahí.',
    })
    expect(vm.identity.importSource.label).toBe('Compra dealer USA')
  })

  it('(5e) no es tu cotización ni admin/owner: deshabilitada con motivo de autoría', () => {
    const vm = toQuoteCardVM(
      baseQuote({ created_by: 'advisor-2' }),
      baseCtx({ currentUserId: 'advisor-1', currentUserRole: 'advisor' }),
    )
    expect(vm.primaryAction).toEqual({
      key: 'convert_to_sale',
      label: 'Convertir en venta',
      enabled: false,
      disabledReason: 'Solo el autor o un admin puede convertirla',
    })
  })

  it('(5a) ya es final: label "Venta", deshabilitada, motivo propio', () => {
    const vm = toQuoteCardVM(baseQuote({ kind: 'final' }), baseCtx())
    expect(vm.primaryAction).toEqual({
      key: 'convert_to_sale',
      label: 'Venta',
      enabled: false,
      disabledReason: 'Esta cotización ya es una venta',
    })
  })

  it('(5a) gana sobre (5e): quien no es el autor también ve "Venta", no el motivo de autoría', () => {
    const vm = toQuoteCardVM(
      baseQuote({ kind: 'final', created_by: 'advisor-2' }),
      baseCtx({ currentUserId: 'advisor-1', currentUserRole: 'advisor' }),
    )
    expect(vm.primaryAction.label).toBe('Venta')
    expect(vm.primaryAction.disabledReason).toBe(
      'Esta cotización ya es una venta',
    )
  })

  it('(5f) sin vínculo de vehículo: reusa assertFinalVehicleLink', () => {
    const vm = toQuoteCardVM(
      baseQuote({ import_source: 'usa', vehicle: null }),
      baseCtx(),
    )
    expect(vm.primaryAction.enabled).toBe(false)
    expect(vm.primaryAction.disabledReason).toBe(
      'Una cotización final USA necesita un vehículo del inventario. Vinculá o creá el vehículo antes de marcarla como final.',
    )
  })

  it('(5c) la unidad ya figura sold en el catálogo Oficina', () => {
    const vm = toQuoteCardVM(
      baseQuote({
        import_source: 'office',
        vehicle: null,
        office_vehicle_id: 'office-veh-1',
        office: {
          id: 'office-veh-1',
          title: 'Nissan X-Trail',
          brand: 'Nissan',
          model: 'X-Trail',
          year: 2019,
          price_usd: 12000,
          status: 'sold',
        },
      }),
      baseCtx(),
    )
    expect(vm.primaryAction).toEqual({
      key: 'convert_to_sale',
      label: 'Convertir en venta',
      enabled: false,
      disabledReason: 'Este vehículo ya figura vendido en el catálogo',
    })
  })

  it('(5b) ya se vendió en otra cotización (ctx.soldElsewhere)', () => {
    const vm = toQuoteCardVM(
      baseQuote(),
      baseCtx({
        soldElsewhere: {
          quoteId: 'quote-9',
          soldAt: '2026-08-01T00:00:00.000Z',
        },
      }),
    )
    expect(vm.primaryAction).toEqual({
      key: 'convert_to_sale',
      label: 'Convertir en venta',
      enabled: false,
      disabledReason: 'Este vehículo ya se vendió en otra cotización',
    })
  })

  it('ctx.live deshabilita, sin importar el resto de los datos', () => {
    const vm = toQuoteCardVM(baseQuote(), baseCtx({ live: true }))
    expect(vm.primaryAction).toEqual({
      key: 'convert_to_sale',
      label: 'Convertir en venta',
      enabled: false,
      disabledReason: 'No disponible en modo live',
    })
  })
})

describe('toQuoteCardVM — primaryAction "reported"/"invalid" (disabledReason)', () => {
  it('reported: "Revisar y autorizar", habilitada solo para admin/owner', () => {
    const asAdvisor = toQuoteCardVM(
      baseQuote({ reports_count: 1 }),
      baseCtx({ currentUserRole: 'advisor' }),
    )
    expect(asAdvisor.primaryAction).toEqual({
      key: 'review_and_authorize',
      label: 'Revisar y autorizar',
      enabled: false,
      disabledReason: 'Solo un admin o el dueño puede hacer esto',
    })

    const asAdmin = toQuoteCardVM(
      baseQuote({ reports_count: 1 }),
      baseCtx({ currentUserRole: 'admin' }),
    )
    expect(asAdmin.primaryAction.enabled).toBe(true)
    expect(asAdmin.primaryAction.disabledReason).toBeNull()
  })

  it('invalid: "Reactivar para corregir", habilitada solo para admin/owner', () => {
    const vm = toQuoteCardVM(
      baseQuote(),
      baseCtx({ status: 'invalid', currentUserRole: 'owner' }),
    )
    expect(vm.primaryAction).toEqual({
      key: 'reactivate',
      label: 'Reactivar para corregir',
      enabled: true,
      disabledReason: null,
    })
  })

  it('invalid como asesor: deshabilitada con el mismo motivo de rol', () => {
    const vm = toQuoteCardVM(
      baseQuote(),
      baseCtx({ status: 'invalid', currentUserRole: 'advisor' }),
    )
    expect(vm.primaryAction.enabled).toBe(false)
    expect(vm.primaryAction.disabledReason).toBe(
      'Solo un admin o el dueño puede hacer esto',
    )
  })
})

describe('toQuoteCardVM — viewer', () => {
  it('canEdit/canDelete: creador de una preventa puede editar y eliminar', () => {
    const vm = toQuoteCardVM(
      baseQuote({ created_by: 'advisor-1', kind: 'preliminary' }),
      baseCtx({ currentUserId: 'advisor-1', currentUserRole: 'advisor' }),
    )
    expect(vm.viewer.canEdit).toBe(true)
    expect(vm.viewer.canDelete).toBe(true)
    expect(vm.viewer.isAdminOrOwner).toBe(false)
  })

  it('canEdit: en una cotización final, solo admin/owner puede editar aunque sea el creador', () => {
    const asCreator = toQuoteCardVM(
      baseQuote({ created_by: 'advisor-1', kind: 'final' }),
      baseCtx({ currentUserId: 'advisor-1', currentUserRole: 'advisor' }),
    )
    expect(asCreator.viewer.canEdit).toBe(false)

    const asAdmin = toQuoteCardVM(
      baseQuote({ created_by: 'advisor-1', kind: 'final' }),
      baseCtx({ currentUserId: 'advisor-2', currentUserRole: 'admin' }),
    )
    expect(asAdmin.viewer.canEdit).toBe(true)
  })

  it('canEdit: false para cualquiera cuando el status (optimista) es invalid', () => {
    const vm = toQuoteCardVM(
      baseQuote({ created_by: 'advisor-1', kind: 'preliminary' }),
      baseCtx({
        currentUserId: 'advisor-1',
        currentUserRole: 'owner',
        status: 'invalid',
      }),
    )
    expect(vm.viewer.canEdit).toBe(false)
  })

  it('canEdit: false en modo live aunque el resto habilitaría edición', () => {
    const vm = toQuoteCardVM(
      baseQuote({ created_by: 'advisor-1', kind: 'preliminary' }),
      baseCtx({
        currentUserId: 'advisor-1',
        currentUserRole: 'owner',
        live: true,
      }),
    )
    expect(vm.viewer.canEdit).toBe(false)
  })

  it('canDelete: false para un asesor que no es el creador ni admin/owner', () => {
    const vm = toQuoteCardVM(
      baseQuote({ created_by: 'advisor-2' }),
      baseCtx({ currentUserId: 'advisor-1', currentUserRole: 'advisor' }),
    )
    expect(vm.viewer.canDelete).toBe(false)
  })

  it('favCount viene del dato de BD, isFav/isLastVisited pasan tal cual del contexto', () => {
    const vm = toQuoteCardVM(
      baseQuote({ favorites_count: 3 }),
      baseCtx({ isFav: true, isLastVisited: true }),
    )
    expect(vm.viewer.favCount).toBe(3)
    expect(vm.viewer.isFav).toBe(true)
    expect(vm.viewer.isLastVisited).toBe(true)
  })
})

describe('toQuoteCardVM — identity y siblings', () => {
  it('title cae al nombre del vehículo cuando la cotización no tiene título propio', () => {
    const vm = toQuoteCardVM(baseQuote({ title: null }), baseCtx())
    expect(vm.identity.title).toBe('Toyota Corolla 2020')
  })

  it('kind e importSource resuelven su label desde las constantes existentes', () => {
    const vm = toQuoteCardVM(
      baseQuote({ kind: 'final', import_source: 'china' }),
      baseCtx(),
    )
    expect(vm.identity.kind).toEqual({
      key: 'final',
      label: 'Final',
      isFinal: true,
    })
    expect(vm.identity.importSource).toEqual({ key: 'china', label: 'China' })
  })

  it('siblings: quoteCountForVehicle y soldElsewhere pasan tal cual del contexto', () => {
    const vm = toQuoteCardVM(
      baseQuote(),
      baseCtx({
        quoteCountForVehicle: 3,
        soldElsewhere: {
          quoteId: 'quote-9',
          soldAt: '2026-08-01T00:00:00.000Z',
        },
      }),
    )
    expect(vm.siblings).toEqual({
      quoteCountForVehicle: 3,
      soldElsewhere: { quoteId: 'quote-9', soldAt: '2026-08-01T00:00:00.000Z' },
      pair: null,
    })
  })

  it('siblings: sin datos del contexto quedan en null', () => {
    const vm = toQuoteCardVM(baseQuote(), baseCtx())
    expect(vm.siblings).toEqual({
      quoteCountForVehicle: null,
      soldElsewhere: null,
      pair: null,
    })
  })
})

describe('toQuoteCardVM · vehículo enlazado por origen', () => {
  const chinaCover = {
    description: 'BYD Song Plus',
    year: 2025,
    images: [{ url: 'https://img/song-cover.webp', sort_order: 0 }],
  }

  it('USA no cambia: nombre y foto salen de `vehicle`, sin línea de vehículo', () => {
    const vm = toQuoteCardVM(baseQuote(), baseCtx())
    expect(vm.identity.vehicleName).toBe('Toyota Corolla 2020')
    expect(vm.identity.vehicleImageUrl).toBe(
      baseQuote().vehicle?.image_url ?? null,
    )
    expect(vm.identity.vehicleLine).toBeNull()
  })

  it('China: la foto es la portada del catálogo y la línea dice «modelo (año)»', () => {
    const vm = toQuoteCardVM(
      baseQuote({
        import_source: 'china',
        title: 'Cotización para Juana',
        vehicle: null,
        catalog_vehicle_id: 'cat-1',
        catalogCover: chinaCover,
      }),
      baseCtx(),
    )
    expect(vm.identity.vehicleImageUrl).toBe('https://img/song-cover.webp')
    expect(vm.identity.vehicleName).toBe('BYD Song Plus')
    expect(vm.identity.vehicleLine).toBe('BYD Song Plus (2025)')
  })

  it('Oficina: la foto es la portada de la unidad y el nombre su título', () => {
    const vm = toQuoteCardVM(
      baseQuote({
        import_source: 'office',
        title: 'Venta plaza',
        vehicle: null,
        office_vehicle_id: 'off-1',
        office: {
          id: 'off-1',
          title: 'Hilux 2022 blanca',
          brand: 'Toyota',
          model: 'Hilux',
          year: 2022,
          price_usd: 30000,
          status: 'available',
          images: [{ url: 'https://img/hilux.webp', sort_order: 0 }],
        },
      }),
      baseCtx(),
    )
    expect(vm.identity.vehicleImageUrl).toBe('https://img/hilux.webp')
    expect(vm.identity.vehicleLine).toBe('Hilux 2022 blanca (2022)')
  })

  it('sin fotos: imagen null (la card pinta el placeholder, nunca un <img> roto)', () => {
    const vm = toQuoteCardVM(
      baseQuote({
        import_source: 'china',
        vehicle: null,
        catalog_vehicle_id: 'cat-1',
        catalogCover: { ...chinaCover, images: [] },
      }),
      baseCtx(),
    )
    expect(vm.identity.vehicleImageUrl).toBeNull()
    expect(vm.identity.vehicleName).toBe('BYD Song Plus')
  })

  it('vehículo en la papelera (vínculo puesto, embed null): rótulo según rol y sin foto', () => {
    const quote = baseQuote({
      import_source: 'china',
      vehicle: null,
      catalog_vehicle_id: 'cat-1',
      catalogCover: null,
    })
    const asAdvisor = toQuoteCardVM(quote, baseCtx())
    expect(asAdvisor.identity.vehicleName).toBe('Vehículo no disponible')
    expect(asAdvisor.identity.vehicleImageUrl).toBeNull()

    const asAdmin = toQuoteCardVM(quote, baseCtx({ currentUserRole: 'admin' }))
    expect(asAdmin.identity.vehicleName).toBe('Vehículo en la papelera')
    expect(asAdmin.identity.vehicleLine).toBe('Vehículo en la papelera')
  })

  it('China u Oficina sin vehículo: sin nombre, sin foto, sin línea', () => {
    for (const source of ['china', 'office'] as const) {
      const vm = toQuoteCardVM(
        baseQuote({
          import_source: source,
          vehicle: null,
          catalog_vehicle_id: null,
          office_vehicle_id: null,
        }),
        baseCtx(),
      )
      expect(vm.identity.vehicleName).toBeNull()
      expect(vm.identity.vehicleImageUrl).toBeNull()
      expect(vm.identity.vehicleLine).toBeNull()
    }
  })

  it('la línea no repite el título cuando el título ya es el modelo', () => {
    const vm = toQuoteCardVM(
      baseQuote({
        import_source: 'china',
        title: 'BYD Song Plus',
        vehicle: null,
        catalog_vehicle_id: 'cat-1',
        catalogCover: chinaCover,
      }),
      baseCtx(),
    )
    expect(vm.identity.vehicleLine).toBeNull()
  })
})

describe('toQuoteCardVM — la pareja dealer 20/40', () => {
  const dealer = (overrides: Partial<QuoteDetail> = {}) =>
    baseQuote({
      import_source: 'dealer',
      vehicle: null,
      dealer_container: 20,
      dealer_pair_id: 'pair-1',
      computed_total_usd: 10000,
      computed_total_usd_blue: 10200,
      ...overrides,
    })

  it('el chip de contenedor sale en toda dealer (en pareja o suelta) y en ningún otro origen', () => {
    expect(toQuoteCardVM(dealer(), baseCtx()).identity.dealerContainer).toBe(
      '20 pies',
    )
    expect(
      toQuoteCardVM(
        dealer({ dealer_container: 40, dealer_pair_id: null }),
        baseCtx(),
      ).identity.dealerContainer,
    ).toBe('40 pies')
    expect(
      toQuoteCardVM(baseQuote(), baseCtx()).identity.dealerContainer,
    ).toBeNull()
  })

  it('la línea hacia la hermana lleva su id, su contenedor y su monto en el mismo modo de cambio que la card', () => {
    const sibling = dealer({
      id: 'quote-40',
      dealer_container: 40,
      computed_total_usd: 18000,
      computed_total_usd_blue: 18360,
    })
    const official = toQuoteCardVM(
      dealer(),
      baseCtx({ resolvedExchangeMode: 'official', pairSibling: sibling }),
    )
    expect(official.siblings.pair).toEqual({
      id: 'quote-40',
      containerLabel: '40 pies',
      amountUsd: 18000,
    })
    const blue = toQuoteCardVM(
      dealer(),
      baseCtx({ resolvedExchangeMode: 'blue', pairSibling: sibling }),
    )
    expect(blue.siblings.pair?.amountUsd).toBe(18360)
  })

  it('sin hermana (suelta o fuera de la página) no hay línea', () => {
    expect(toQuoteCardVM(dealer(), baseCtx()).siblings.pair).toBeNull()
    expect(
      toQuoteCardVM(dealer(), baseCtx({ pairSibling: null })).siblings.pair,
    ).toBeNull()
  })
})
