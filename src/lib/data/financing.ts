import 'server-only'

import { cache } from 'react'

import { AVAILABLE_STATUSES } from '@/lib/constants'
import { estimateMonthlyPayment, fixedDownPayment } from '@/lib/financing/calculator'
import { quotesFromSpecifications, type FinancingQuote } from '@/lib/financing/quotes'
import { resolvePricing } from '@/lib/pricing'
import { createPublicSupabaseClient } from '@/lib/supabase/server'
import type { FinancingProviderRow, VehicleRow, VehicleSpecificationRow } from '@/types/database'

import type { FinancingDefaults } from './vehicles'
import type { DealershipSettings } from './settings'

/**
 * Financing data for the public site: providers, per-vehicle rates and the
 * lenders' sheets.
 *
 * A "rate" is one row per provider and term. Rows with a vehicle_id override the
 * provider's general rate for that vehicle, which is how a manufacturer promo
 * ("0% for 24 months on the Seal 5") is expressed without a second table.
 */

export type FinancingTerm = {
  termMonths: number
  interestRate: number
  minimumDownPaymentPercent: number
  /** True when this rate was configured specifically for the vehicle. */
  isVehicleSpecific: boolean
}

export type FinancingOption = {
  provider: FinancingProviderRow
  terms: FinancingTerm[]
}

export const getFinancingProviders = cache(async (): Promise<FinancingProviderRow[]> => {
  const supabase = createPublicSupabaseClient()
  if (!supabase) return []

  const { data, error } = await supabase
    .from('financing_providers')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true })

  if (error) {
    console.error('[financing] providers failed:', error.message)
    return []
  }
  return data ?? []
})

/**
 * The starting values the calculator opens on.
 *
 * Precedence: the vehicle's own defaults, then the dealership defaults, and the
 * interest rate from whichever configured provider actually offers that term.
 */
export function resolveFinancingDefaults(
  settings: DealershipSettings,
  vehicle: { default_down_payment_percent: number | null; default_term_months: number | null } | null,
  options: FinancingOption[] = [],
): FinancingDefaults {
  const downPaymentPercent = Number(
    vehicle?.default_down_payment_percent ?? settings.default_down_payment_percent,
  )
  const termMonths = Number(vehicle?.default_term_months ?? settings.default_term_months)

  const matchingRates = options
    .flatMap((option) => option.terms)
    .filter((term) => term.termMonths === termMonths)

  // Lead with the most competitive configured rate; fall back to the dealership
  // default when nothing is configured for that term yet.
  const interestRate =
    matchingRates.length > 0
      ? Math.min(...matchingRates.map((term) => term.interestRate))
      : Number(settings.default_interest_rate)

  return { downPaymentPercent, termMonths, interestRate }
}

/**
 * Lightweight defaults for pages that only need an indicative monthly figure
 * (vehicle cards, homepage) and should not pay for the full rate query.
 */
export function defaultsFromSettings(settings: DealershipSettings): FinancingDefaults {
  return {
    downPaymentPercent: Number(settings.default_down_payment_percent),
    termMonths: Number(settings.default_term_months),
    interestRate: Number(settings.default_interest_rate),
  }
}

/* -------------------------------------------------------------------------- */
/* Per-vehicle rates for indicative monthly figures                            */
/* -------------------------------------------------------------------------- */

export type VehicleRate = {
  termMonths: number
  interestRate: number
  minimumDownPaymentPercent: number
}

/**
 * Active rates configured for specific vehicles, keyed by vehicle id.
 *
 * Vehicle cards and the assistant quote a "from ₱X/month" figure. Without this
 * they fall back to the dealership's generic default rate, which can differ
 * wildly from what a provider has actually quoted for that unit - and quoting a
 * customer a monthly payment lower than the real one is the worst direction to
 * be wrong in.
 */
export async function getVehicleRates(vehicleIds: string[]): Promise<Map<string, VehicleRate[]>> {
  const map = new Map<string, VehicleRate[]>()
  if (vehicleIds.length === 0) return map

  const supabase = createPublicSupabaseClient()
  if (!supabase) return map

  const { data, error } = await supabase
    .from('financing_rates')
    .select('vehicle_id, term_months, interest_rate, minimum_down_payment_percent')
    .in('vehicle_id', vehicleIds)
    .eq('is_active', true)

  if (error) {
    console.error('[financing] vehicle rates failed:', error.message)
    return map
  }

  for (const row of data ?? []) {
    if (!row.vehicle_id) continue
    const rates = map.get(row.vehicle_id) ?? []
    rates.push({
      termMonths: row.term_months,
      interestRate: Number(row.interest_rate),
      minimumDownPaymentPercent: Number(row.minimum_down_payment_percent),
    })
    map.set(row.vehicle_id, rates)
  }

  return map
}

/**
 * The lowest monthly on a unit's own financing sheets, with the fixed down
 * payment and term it belongs to - the "from ₱X/month" figure.
 *
 * Each rate row was derived from a lender's sheet together with that sheet's
 * own down payment, so this reproduces the sheet's figure. A unit without a
 * sheet gets null: a guess from the dealership's generic default rate quoted
 * customers payments the dealership could not actually offer.
 */
export function lowestSheetMonthly(
  price: number,
  rates: VehicleRate[] | undefined,
): { monthly: number; downPayment: number; termMonths: number } | null {
  let best: { monthly: number; downPayment: number; termMonths: number } | null = null
  for (const rate of rates ?? []) {
    const monthly = estimateMonthlyPayment({
      vehiclePrice: price,
      downPaymentPercent: rate.minimumDownPaymentPercent,
      termMonths: rate.termMonths,
      annualInterestRate: rate.interestRate,
    })
    if (monthly > 0 && (!best || monthly < best.monthly)) {
      best = {
        monthly,
        downPayment: fixedDownPayment(price, rate.minimumDownPaymentPercent),
        termMonths: rate.termMonths,
      }
    }
  }
  return best
}

export type UnitFinancingSheet = {
  slug: string
  title: string
  price: number
  quotes: FinancingQuote[]
}

/**
 * Every available unit's financing sheets, for the /financing page. Units
 * without a sheet are left out rather than given an estimate.
 */
export const getFinancingSheets = cache(async (): Promise<UnitFinancingSheet[]> => {
  const supabase = createPublicSupabaseClient()
  if (!supabase) return []

  const { data, error } = await supabase
    .from('vehicles')
    .select(
      'slug, brand, model, variant, year, srp, selling_price, promo_price, promo_label, promo_starts_at, promo_ends_at, specifications:vehicle_specifications(group_name, name, value, sort_order)',
    )
    .in('status', AVAILABLE_STATUSES)
    .order('selling_price', { ascending: true })

  if (error) {
    console.error('[financing] sheets failed:', error.message)
    return []
  }

  const rows = (data ?? []) as unknown as (VehicleRow & {
    specifications: VehicleSpecificationRow[] | null
  })[]

  return rows
    .map((row) => ({
      slug: row.slug,
      title: [row.year, row.brand, row.model, row.variant].filter(Boolean).join(' '),
      price: resolvePricing(row).price,
      quotes: quotesFromSpecifications(row.specifications ?? []),
    }))
    .filter((unit) => unit.quotes.length > 0)
})
