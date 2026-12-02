/**
 * The dealership's financing sheets, read back from a vehicle's specifications.
 *
 * Each lender's sheet is stored verbatim as two specification groups:
 *
 *   "JACCS Financing"            Down payment / Amount financed / fees / Total all-in cash out
 *   "Monthly payment (JACCS)"    "5 years (60 months)" -> "₱32,853 / month"
 *
 * The down payment on a sheet is fixed - it is not something the customer
 * negotiates - so the site shows these figures as they are instead of
 * estimating a payment from a percentage and an interest rate.
 */

export type QuoteRow = { label: string; amount: number }

export type FinancingQuote = {
  provider: string
  downPayment: number | null
  amountFinanced: number | null
  /** Fees on the sheet, in the sheet's order (LTO, insurance, chattel...). */
  fees: QuoteRow[]
  totalCashOut: number | null
  /** Quoted monthly payment per term, shortest term first. */
  monthly: { termMonths: number; payment: number }[]
}

type SpecificationLike = { group_name: string; name: string; value: string; sort_order?: number }

const MONTHLY_GROUP = /^Monthly payment \((.+)\)$/
const TERM = /\((\d+) months?\)/

/** "₱1,100,000" or "₱32,853 / month" -> 1100000 / 32853; null when there is no figure. */
export function pesoAmount(value: string): number | null {
  const match = value.replace(/,/g, '').match(/\d+(?:\.\d+)?/)
  return match ? Number(match[0]) : null
}

export function quotesFromSpecifications(specifications: SpecificationLike[]): FinancingQuote[] {
  const sorted = [...specifications].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  const quotes: FinancingQuote[] = []

  for (const spec of sorted) {
    const provider = spec.group_name.match(MONTHLY_GROUP)?.[1]
    if (!provider) continue
    const termMonths = Number(spec.name.match(TERM)?.[1])
    const payment = pesoAmount(spec.value)
    if (!termMonths || !payment) continue

    let quote = quotes.find((q) => q.provider === provider)
    if (!quote) {
      quote = sheetFor(provider, sorted)
      quotes.push(quote)
    }
    quote.monthly.push({ termMonths, payment })
  }

  for (const quote of quotes) quote.monthly.sort((a, b) => a.termMonths - b.termMonths)
  return quotes
}

function sheetFor(provider: string, specifications: SpecificationLike[]): FinancingQuote {
  const quote: FinancingQuote = {
    provider,
    downPayment: null,
    amountFinanced: null,
    fees: [],
    totalCashOut: null,
    monthly: [],
  }

  for (const spec of specifications) {
    if (spec.group_name !== `${provider} Financing`) continue
    const amount = pesoAmount(spec.value)
    if (amount === null) continue
    const name = spec.name.toLowerCase()
    if (name === 'down payment') quote.downPayment = amount
    else if (name === 'amount financed') quote.amountFinanced = amount
    else if (name.startsWith('total')) quote.totalCashOut = amount
    else quote.fees.push({ label: spec.name, amount })
  }

  return quote
}

/** The lowest monthly on any sheet: the "from ₱X/mo" figure on a listing. */
export function lowestMonthly(quotes: FinancingQuote[]): number | null {
  const payments = quotes.flatMap((quote) => quote.monthly.map((m) => m.payment))
  return payments.length > 0 ? Math.min(...payments) : null
}

/** The sheet's figures for one provider and term, or null when the sheet has no such term. */
export function quoteFor(quotes: FinancingQuote[], provider: string | null, termMonths: number | null) {
  const quote = quotes.find((q) => q.provider === provider) ?? null
  const term = quote?.monthly.find((m) => m.termMonths === termMonths) ?? null
  return quote && term ? { quote, payment: term.payment } : null
}

/**
 * The financing figures stored with an inquiry: the sheet's fixed down payment
 * and quoted monthly for the chosen lender and term. With no lender chosen, the
 * first sheet that offers the term. Without a matching sheet only the term is
 * kept - no monthly figure the dealership did not quote.
 */
export function sheetSnapshot(
  quotes: FinancingQuote[],
  provider: string | null,
  termMonths: number | null,
  price: number | null,
) {
  const match =
    quoteFor(quotes, provider, termMonths) ??
    (provider ? null : quotes.map((q) => quoteFor(quotes, q.provider, termMonths)).find(Boolean) ?? null)

  const downPayment = match?.quote.downPayment ?? null
  return {
    downPaymentAmount: downPayment,
    downPaymentPercent:
      downPayment !== null && price ? Math.round((downPayment / price) * 10_000) / 100 : null,
    loanTermMonths: termMonths,
    interestRate: null,
    estimatedMonthlyPayment: match?.payment ?? null,
  }
}
