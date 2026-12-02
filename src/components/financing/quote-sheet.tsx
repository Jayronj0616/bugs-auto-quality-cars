'use client'

import * as React from 'react'
import { Info } from 'lucide-react'

import { Field, Select } from '@/components/ui/field'
import type { FinancingQuote } from '@/lib/financing/quotes'
import { formatPeso } from '@/lib/format'
import { cn } from '@/lib/utils'

export type QuoteChoice = {
  provider: string
  termMonths: number
  downPayment: number | null
  monthly: number
}

function yearsLabel(termMonths: number) {
  const years = termMonths / 12
  return Number.isInteger(years) ? `${years} year${years === 1 ? '' : 's'} (${termMonths} months)` : `${termMonths} months`
}

/**
 * A unit's financing sheet, shown as the lender quoted it.
 *
 * The down payment is fixed by the sheet - it is not negotiable - so there is
 * nothing to adjust: the customer picks the lender (when there is more than
 * one) and the term, and sees that term's quoted monthly payment.
 */
export function QuoteSheet({
  quotes,
  disclaimer,
  onChange,
  className,
}: {
  quotes: FinancingQuote[]
  disclaimer: string
  onChange?: (choice: QuoteChoice) => void
  className?: string
}) {
  const [providerIndex, setProviderIndex] = React.useState(0)
  const quote = quotes[providerIndex] ?? quotes[0]
  const longest = quote.monthly[quote.monthly.length - 1]?.termMonths ?? 0
  const [termMonths, setTermMonths] = React.useState(longest)

  // Switching lender keeps the term when that lender offers it, else its longest.
  const term =
    quote.monthly.find((m) => m.termMonths === termMonths) ?? quote.monthly[quote.monthly.length - 1]

  const onChangeRef = React.useRef(onChange)
  React.useEffect(() => {
    onChangeRef.current = onChange
  })
  React.useEffect(() => {
    if (!term) return
    onChangeRef.current?.({
      provider: quote.provider,
      termMonths: term.termMonths,
      downPayment: quote.downPayment,
      monthly: term.payment,
    })
  }, [quote, term])

  const rows = [
    quote.amountFinanced !== null ? { label: 'Amount financed', amount: quote.amountFinanced } : null,
    ...quote.fees,
  ].filter((row): row is { label: string; amount: number } => row !== null)

  return (
    <div className={cn('space-y-5', className)}>
      {quotes.length > 1 ? (
        <div role="group" aria-label="Lender" className="grid grid-cols-2 gap-1 rounded-md bg-ink-100 p-1">
          {quotes.map((option, index) => (
            <button
              key={option.provider}
              type="button"
              aria-pressed={index === providerIndex}
              onClick={() => setProviderIndex(index)}
              className={cn(
                'h-9 rounded-[0.3rem] text-sm font-semibold transition-all',
                index === providerIndex ? 'bg-white text-ink-900 shadow-xs' : 'text-ink-500 hover:text-ink-800',
              )}
            >
              {option.provider}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-ink-600">
          Financing through <span className="font-semibold text-ink-900">{quote.provider}</span>
        </p>
      )}

      {quote.downPayment !== null ? (
        <div className="flex items-baseline justify-between gap-4 border-b border-ink-200 pb-4">
          <span className="text-sm text-ink-600">Down payment</span>
          <span className="tabular text-lg font-semibold text-ink-900">{formatPeso(quote.downPayment)}</span>
        </div>
      ) : null}

      {rows.length > 0 ? (
        <dl className="space-y-2 border-b border-ink-200 pb-4 text-sm">
          {rows.map((row) => (
            <div key={row.label} className="flex justify-between gap-4">
              <dt className="text-ink-600">{row.label}</dt>
              <dd className="tabular font-medium text-ink-900">{formatPeso(row.amount)}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {quote.totalCashOut !== null ? (
        <div className="flex items-baseline justify-between gap-4 border-b border-ink-200 pb-4">
          <span className="text-sm font-medium text-ink-800">Total all-in cash out</span>
          <span className="tabular text-lg font-bold text-ink-900">{formatPeso(quote.totalCashOut)}</span>
        </div>
      ) : null}

      <Field label="Loan term">
        <Select value={term?.termMonths ?? ''} onChange={(event) => setTermMonths(Number(event.target.value))}>
          {quote.monthly.map((m) => (
            <option key={m.termMonths} value={m.termMonths}>
              {yearsLabel(m.termMonths)}
            </option>
          ))}
        </Select>
      </Field>

      {term ? (
        <div className="rounded-card border border-ink-200 bg-ink-50 p-5">
          <p className="text-xs font-medium tracking-wide text-ink-500 uppercase">Monthly payment</p>
          <p className="tabular mt-1 text-3xl font-bold text-ink-900 sm:text-4xl" aria-live="polite">
            {formatPeso(term.payment)}
            <span className="ml-1 text-base font-medium text-ink-500">/month</span>
          </p>
        </div>
      ) : null}

      <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-500">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        {disclaimer}
      </p>
    </div>
  )
}
