import type { Metadata } from 'next'
import Link from 'next/link'
import { CircleHelp, Info } from 'lucide-react'

import { Reveal } from '@/components/ui/reveal'
import { ButtonLink, Card, CardBody, EmptyState, SectionHeading } from '@/components/ui/surfaces'
import { getFinancingSheets } from '@/lib/data/financing'
import { getDealershipSettings } from '@/lib/data/settings'
import type { FinancingQuote } from '@/lib/financing/quotes'
import { formatPeso } from '@/lib/format'

export const revalidate = 600

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getDealershipSettings()

  return {
    title: 'Financing',
    description: `Down payment, all-in cash out and monthly payments for every unit at ${settings.business_name}, straight from the lenders' sheets.`,
    alternates: { canonical: '/financing' },
  }
}

const FAQ = [
  {
    question: 'Where do these figures come from?',
    answer:
      "Each unit's financing sheet from the lender. The down payment, cash out and monthly payments are the sheet's own figures, not an estimate.",
  },
  {
    question: 'Can I change the down payment?',
    answer:
      "No. The down payment is fixed on each unit's sheet and is not negotiable. Choose the term that suits you, and that sets the monthly payment.",
  },
  {
    question: 'What do I need to apply?',
    answer:
      'Requirements vary by lender, but usually include a valid ID, proof of income and proof of billing. Send us an inquiry and we will tell you exactly what your lender asks for.',
  },
  {
    question: 'Is approval guaranteed?',
    answer:
      'Approval depends on the lender and your own qualifications. We will guide and support you for a fast approval.',
  },
]

function years(termMonths: number) {
  const value = termMonths / 12
  return Number.isInteger(value) ? `${value} year${value === 1 ? '' : 's'}` : `${termMonths} months`
}

function Sheet({ quote }: { quote: FinancingQuote }) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold text-ink-900">{quote.provider}</h3>
      <dl className="mt-2 space-y-1.5 text-sm">
        {quote.downPayment !== null ? (
          <div className="flex justify-between gap-4">
            <dt className="text-ink-600">Down payment</dt>
            <dd className="tabular font-semibold text-ink-900">{formatPeso(quote.downPayment)}</dd>
          </div>
        ) : null}
        {quote.totalCashOut !== null ? (
          <div className="flex justify-between gap-4">
            <dt className="text-ink-600">All-in cash out</dt>
            <dd className="tabular font-semibold text-ink-900">{formatPeso(quote.totalCashOut)}</dd>
          </div>
        ) : null}
        {quote.monthly.map((m) => (
          <div key={m.termMonths} className="flex justify-between gap-4">
            <dt className="text-ink-600">{years(m.termMonths)}</dt>
            <dd className="tabular text-ink-900">{formatPeso(m.payment)}/mo</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export default async function FinancingPage() {
  const [settings, units] = await Promise.all([getDealershipSettings(), getFinancingSheets()])

  return (
    <>
      <header className="bg-brand-900 text-white">
        <div className="container-page py-14 sm:py-20">
          <p className="eyebrow text-accent-300">Financing</p>
          <h1 className="mt-3 max-w-2xl text-3xl leading-tight font-bold sm:text-4xl lg:text-5xl">
            Know the down payment and monthly before you visit.
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-white/70 sm:text-base">
            Every unit has its own financing sheet from the lender. The down payment is fixed, and
            you choose the term.
          </p>
        </div>
      </header>

      <div className="container-page py-12 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-14">
          <div className="min-w-0">
            <SectionHeading eyebrow="Per unit" title="Financing sheets" />

            {units.length > 0 ? (
              <ul className="mt-6 space-y-4">
                {units.map((unit) => (
                  <li key={unit.slug}>
                    <Card>
                      <CardBody>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <Link
                            href={`/cars/${unit.slug}`}
                            className="text-base font-semibold text-ink-900 hover:underline"
                          >
                            {unit.title}
                          </Link>
                          <span className="tabular text-sm text-ink-600">
                            Cash price {formatPeso(unit.price)}
                          </span>
                        </div>
                        <div className="mt-4 grid gap-6 border-t border-ink-100 pt-4 sm:grid-cols-2">
                          {unit.quotes.map((quote) => (
                            <Sheet key={quote.provider} quote={quote} />
                          ))}
                        </div>
                      </CardBody>
                    </Card>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                className="mt-6"
                icon={<Info className="size-6" aria-hidden="true" />}
                title="No financing sheets published yet"
                description="Message or call us and we will send you the down payment and monthly payments for the unit you like."
                action={<ButtonLink href="/contact">Ask about financing</ButtonLink>}
              />
            )}

            <div className="mt-6 flex items-start gap-3 rounded-card border border-ink-200 bg-ink-100/60 p-5">
              <Info className="mt-0.5 size-5 shrink-0 text-ink-500" aria-hidden="true" />
              <p className="text-sm leading-relaxed text-ink-700">{settings.financing_disclaimer}</p>
            </div>
          </div>

          <div className="min-w-0">
            <Reveal>
              <SectionHeading eyebrow="Questions" title="How financing works" />
              <dl className="mt-6 divide-y divide-ink-200 border-y border-ink-200">
                {FAQ.map((entry) => (
                  <div key={entry.question} className="py-5">
                    <dt className="flex items-start gap-2.5 text-base font-semibold text-ink-900">
                      <CircleHelp
                        className="mt-0.5 size-4 shrink-0 text-accent-700"
                        aria-hidden="true"
                      />
                      {entry.question}
                    </dt>
                    <dd className="mt-2 pl-6.5 text-sm leading-relaxed text-ink-600">
                      {entry.answer}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="mt-6 flex flex-wrap gap-2">
                <ButtonLink href="/cars" variant="outline">
                  Browse vehicles
                </ButtonLink>
                <ButtonLink href="/contact">Ask about financing</ButtonLink>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    </>
  )
}
