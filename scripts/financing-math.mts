/**
 * Solves for the monthly interest rate that turns `principal` over `months`
 * into `payment`, by bisection. Returns the annual nominal rate as a
 * percentage, which is what `financing_rates.interest_rate` stores.
 *
 * The lenders quote fixed monthly figures, not rates; storing the rate that
 * reproduces each figure lets listing cards show the sheet's "from" monthly.
 */
export function annualRateFor(principal: number, months: number, payment: number): number {
  const factor = payment / principal

  // Nothing to solve: the payments barely cover the principal.
  if (factor <= 1 / months) return 0

  let low = 0
  let high = 1 // 100% per month is far beyond any real quote
  for (let i = 0; i < 200; i += 1) {
    const mid = (low + high) / 2
    const growth = (1 + mid) ** months
    const guess = (mid * growth) / (growth - 1)
    if (guess > factor) high = mid
    else low = mid
  }

  return Number((((low + high) / 2) * 12 * 100).toFixed(4))
}

export const peso = (value: number) =>
  `₱${value.toLocaleString('en-PH', { maximumFractionDigits: 0 })}`
