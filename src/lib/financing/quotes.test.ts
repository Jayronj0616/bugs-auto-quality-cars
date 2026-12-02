import { describe, expect, it } from 'vitest'

import { lowestMonthly, pesoAmount, quoteFor, quotesFromSpecifications, sheetSnapshot } from './quotes'

// Synthetic sheets in the shape the import script writes.
const SPECS = [
  { group_name: 'Pricing', name: 'Selling price', value: '₱1,250,000', sort_order: 0 },
  { group_name: 'JACCS Financing', name: 'Down payment', value: '₱150,000', sort_order: 1 },
  { group_name: 'JACCS Financing', name: 'Amount financed', value: '₱1,100,000', sort_order: 2 },
  { group_name: 'JACCS Financing', name: 'LTO (dealer)', value: '₱10,000', sort_order: 3 },
  { group_name: 'JACCS Financing', name: 'Processing fee', value: '₱36,675', sort_order: 4 },
  { group_name: 'JACCS Financing', name: 'Total all-in cash out', value: '₱206,675', sort_order: 5 },
  { group_name: 'Monthly payment (JACCS)', name: '5 years (60 months)', value: '₱32,853 / month', sort_order: 7 },
  { group_name: 'Monthly payment (JACCS)', name: '1 year (12 months)', value: '₱106,526 / month', sort_order: 6 },
  { group_name: 'Global Financing', name: 'Down payment', value: '₱290,000', sort_order: 8 },
  { group_name: 'Global Financing', name: 'Total all-in cash out', value: '₱374,300', sort_order: 9 },
  { group_name: 'Monthly payment (Global)', name: '2 years (24 months)', value: '₱53,873 / month', sort_order: 10 },
  // A verbatim offer with no monthly table is not a sheet the panel can show.
  { group_name: 'Other Bank Financing', name: 'Down payment', value: '₱300,000', sort_order: 11 },
]

describe('quotesFromSpecifications', () => {
  it('reads each lender sheet with its fixed down payment and monthly per term', () => {
    const quotes = quotesFromSpecifications(SPECS)
    expect(quotes.map((q) => q.provider)).toEqual(['JACCS', 'Global'])

    const jaccs = quotes[0]
    expect(jaccs.downPayment).toBe(150_000)
    expect(jaccs.amountFinanced).toBe(1_100_000)
    expect(jaccs.totalCashOut).toBe(206_675)
    expect(jaccs.fees).toEqual([
      { label: 'LTO (dealer)', amount: 10_000 },
      { label: 'Processing fee', amount: 36_675 },
    ])
    expect(jaccs.monthly).toEqual([
      { termMonths: 12, payment: 106_526 },
      { termMonths: 60, payment: 32_853 },
    ])
  })

  it('returns nothing for a unit without a sheet', () => {
    expect(quotesFromSpecifications([SPECS[0]])).toEqual([])
    expect(quotesFromSpecifications([])).toEqual([])
  })
})

describe('helpers', () => {
  it('parses peso figures', () => {
    expect(pesoAmount('₱1,100,000')).toBe(1_100_000)
    expect(pesoAmount('₱32,853 / month')).toBe(32_853)
    expect(pesoAmount('Included')).toBeNull()
  })

  it('finds the lowest monthly and one provider-term figure', () => {
    const quotes = quotesFromSpecifications(SPECS)
    expect(lowestMonthly(quotes)).toBe(32_853)
    expect(lowestMonthly([])).toBeNull()
    expect(quoteFor(quotes, 'Global', 24)?.payment).toBe(53_873)
    expect(quoteFor(quotes, 'Global', 60)).toBeNull()
    expect(quoteFor(quotes, 'Nobody', 24)).toBeNull()
  })
})

describe('sheetSnapshot', () => {
  const quotes = quotesFromSpecifications(SPECS)

  it("stores the chosen lender's fixed down payment and quoted monthly", () => {
    expect(sheetSnapshot(quotes, 'JACCS', 60, 1_250_000)).toEqual({
      downPaymentAmount: 150_000,
      downPaymentPercent: 12,
      loanTermMonths: 60,
      interestRate: null,
      estimatedMonthlyPayment: 32_853,
    })
  })

  it('with no lender chosen, uses the first sheet that offers the term', () => {
    expect(sheetSnapshot(quotes, null, 24, 1_280_000).estimatedMonthlyPayment).toBe(53_873)
  })

  it('keeps only the term when no sheet quotes it', () => {
    const none = sheetSnapshot(quotes, 'JACCS', 72, 1_250_000)
    expect(none.estimatedMonthlyPayment).toBeNull()
    expect(none.downPaymentAmount).toBeNull()
    expect(none.loanTermMonths).toBe(72)
    expect(sheetSnapshot([], null, 60, 1_000_000).estimatedMonthlyPayment).toBeNull()
  })
})
