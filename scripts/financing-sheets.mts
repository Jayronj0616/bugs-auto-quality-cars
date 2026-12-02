/**
 * Publishes each available unit's financing sheets - the same figures the
 * leads app sends customers - without touching anything else on the listing.
 *
 *   npm run financing:sheets                          (every unit below)
 *   npm run financing:sheets -- --only slug-a,slug-b  (just those units)
 *
 * For each unit it replaces the lender specification groups ("JACCS Financing",
 * "Monthly payment (JACCS)", "Included") and the vehicle's derived
 * financing_rates. The vehicle page shows these sheets as they are: the down
 * payment is fixed by the lender and is not negotiable.
 *
 * Idempotent. Price, description, photos and status are left alone.
 */

import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

import { annualRateFor, peso } from './financing-math.mts'

const env: Record<string, string> = {}
for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) continue
  const i = trimmed.indexOf('=')
  if (i === -1) continue
  env[trimmed.slice(0, i).trim()] = trimmed.slice(i + 1).trim()
}

const url = env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.')
  process.exit(1)
}
const supabase = createClient(url, serviceKey, { auth: { persistSession: false } })

type Sheet = {
  provider: { name: string; slug: string }
  financeAmount: number
  downPayment: number
  /** In the sheet's order. */
  fees: [label: string, amount: number][]
  totalCashOut: number
  monthly: Record<number, number>
  inclusions?: string[]
}

const JACCS = { name: 'JACCS', slug: 'jaccs' }
const GLOBAL = { name: 'Global', slug: 'global' }

/** The sheets as they stand in the leads app's reply kits (2026-12-02). */
const SHEETS: Record<string, Sheet[]> = {
  'honda-civic-rs-turbo-2023': [
    {
      provider: JACCS,
      financeAmount: 1_100_000,
      downPayment: 150_000,
      fees: [['LTO (dealer)', 10_000], ['Insurance first payment', 10_000], ['Processing fee', 36_675]],
      totalCashOut: 206_675,
      monthly: { 12: 106_526, 24: 62_576, 36: 45_516, 48: 37_327, 60: 32_853 },
    },
  ],
  'mitsubishi-montero-sport-4x2-black-series-2022': [
    {
      provider: JACCS,
      financeAmount: 1_050_000,
      downPayment: 230_000,
      fees: [['LTO (dealer)', 10_000], ['Insurance first payment', 10_000], ['Processing fee', 34_167]],
      totalCashOut: 284_167,
      monthly: { 12: 101_684, 24: 59_732, 36: 43_447, 48: 35_630, 60: 31_360 },
    },
    {
      provider: GLOBAL,
      financeAmount: 990_000,
      downPayment: 290_000,
      fees: [['Chattel fee', 69_300], ['Transfer fee', 15_000]],
      totalCashOut: 374_300,
      monthly: { 24: 53_873, 36: 40_123, 48: 33_248, 60: 29_123 },
    },
  ],
  'chevrolet-camaro-rs-turbo-2020': [
    {
      provider: JACCS,
      financeAmount: 1_800_000,
      downPayment: 700_000,
      fees: [['LTO (dealer)', 10_000], ['Insurance first payment', 10_000], ['Processing fee', 44_617]],
      totalCashOut: 764_617,
      monthly: { 12: 172_380, 24: 100_463, 36: 72_465, 48: 58_984 },
      inclusions: [
        'Transfer of ownership',
        'Comprehensive insurance (1st payment)',
        'LTO clearance',
        'HPG clearance',
        'Detailing',
        'Full tank',
      ],
    },
  ],
  'chevrolet-trailblazer-lt-2016': [
    {
      provider: GLOBAL,
      financeAmount: 360_000,
      downPayment: 120_000,
      fees: [['Chattel fee', 25_200], ['Transfer fee', 15_000]],
      totalCashOut: 160_200,
      monthly: { 24: 19_410, 36: 14_410 },
    },
  ],
}

const isSheetGroup = (group: string) =>
  group.endsWith(' Financing') || group.startsWith('Monthly payment (') || group === 'Included'

async function providerId(provider: { name: string; slug: string }): Promise<string> {
  const { data } = await supabase.from('financing_providers').select('id').eq('slug', provider.slug).maybeSingle()
  if (data) return data.id
  const { data: created, error } = await supabase
    .from('financing_providers')
    .insert({
      name: provider.name,
      slug: provider.slug,
      description: `Quoted monthly payments per unit. Final terms and approval depend on ${provider.name} and the applicant.`,
      is_active: true,
    })
    .select('id')
    .single()
  if (error) throw new Error(`could not create the ${provider.name} provider: ${error.message}`)
  return created.id
}

async function run() {
  const onlyIndex = process.argv.indexOf('--only')
  const only = onlyIndex === -1 ? null : (process.argv[onlyIndex + 1] ?? '').split(',').filter(Boolean)
  const slugs = only ?? Object.keys(SHEETS)
  const unknown = slugs.filter((slug) => !SHEETS[slug])
  if (unknown.length > 0) {
    console.error(`Unknown slug(s): ${unknown.join(', ')}`)
    process.exit(1)
  }

  for (const slug of slugs) {
    const sheets = SHEETS[slug]
    console.log(`  ${slug}`)

    const { data: vehicle } = await supabase
      .from('vehicles')
      .select('id, selling_price')
      .eq('slug', slug)
      .maybeSingle()
    if (!vehicle) {
      console.log('    ! not found, skipped')
      continue
    }
    const price = Number(vehicle.selling_price)

    /* Specifications: keep everything that is not a lender sheet. */
    const { data: existing } = await supabase
      .from('vehicle_specifications')
      .select('id, group_name, sort_order')
      .eq('vehicle_id', vehicle.id)
    const stale = (existing ?? []).filter((spec) => isSheetGroup(spec.group_name)).map((spec) => spec.id)
    if (stale.length > 0) await supabase.from('vehicle_specifications').delete().in('id', stale)

    let order =
      Math.max(-1, ...(existing ?? []).filter((spec) => !isSheetGroup(spec.group_name)).map((spec) => spec.sort_order)) + 1
    const specs: { vehicle_id: string; group_name: string; name: string; value: string; sort_order: number }[] = []
    const add = (group_name: string, name: string, value: string) =>
      specs.push({ vehicle_id: vehicle.id, group_name, name, value, sort_order: order++ })

    for (const sheet of sheets) {
      const group = `${sheet.provider.name} Financing`
      add(group, 'Down payment', peso(sheet.downPayment))
      add(group, 'Amount financed', peso(sheet.financeAmount))
      for (const [label, amount] of sheet.fees) add(group, label, peso(amount))
      add(group, 'Total all-in cash out', peso(sheet.totalCashOut))
      for (const [term, payment] of Object.entries(sheet.monthly)) {
        const years = Number(term) / 12
        add(`Monthly payment (${sheet.provider.name})`, `${years} year${years === 1 ? '' : 's'} (${term} months)`, `${peso(payment)} / month`)
      }
      for (const inclusion of sheet.inclusions ?? []) add('Included', inclusion, 'Included')
    }

    const { error: specError } = await supabase.from('vehicle_specifications').insert(specs)
    if (specError) {
      console.log(`    ! specifications: ${specError.message}`)
      continue
    }

    /* Rates derived from each sheet, with that sheet's own down payment. */
    const rates = []
    for (const sheet of sheets) {
      const id = await providerId(sheet.provider)
      const downPercent = Number(((1 - sheet.financeAmount / price) * 100).toFixed(2))
      for (const [term, payment] of Object.entries(sheet.monthly)) {
        rates.push({
          provider_id: id,
          vehicle_id: vehicle.id,
          term_months: Number(term),
          interest_rate: annualRateFor(sheet.financeAmount, Number(term), payment),
          minimum_down_payment_percent: downPercent,
          is_active: true,
        })
      }
    }
    await supabase.from('financing_rates').delete().eq('vehicle_id', vehicle.id)
    const { error: rateError } = await supabase.from('financing_rates').insert(rates)
    if (rateError) console.log(`    ! financing rates: ${rateError.message}`)

    const first = sheets[0]
    await supabase
      .from('vehicles')
      .update({
        default_down_payment_percent: Number(((1 - first.financeAmount / price) * 100).toFixed(2)),
        default_term_months: Math.max(...Object.keys(first.monthly).map(Number)),
      })
      .eq('id', vehicle.id)

    console.log(`    ${sheets.map((s) => s.provider.name).join(' + ')}: ${specs.length} sheet rows, ${rates.length} rates`)
  }
  console.log('\nDone.\n')
}

await run()
