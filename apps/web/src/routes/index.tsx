import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { Avatar } from '@/components/avatar';
import { NetAmount } from '@/components/money';
import { PublicHeader } from '@/components/public-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n';
import { formatINR } from '@/lib/format';
import { sessionQuery } from '@/lib/session';

export const Route = createFileRoute('/')({
  beforeLoad: async ({ context }) => {
    let signedIn = false;
    try {
      signedIn = Boolean(await context.queryClient.ensureQueryData(sessionQuery));
    } catch {
      // API unreachable: still show the landing page.
    }
    if (signedIn) throw redirect({ to: '/groups' });
  },
  component: Landing,
});

function Landing() {
  const t = useT();
  return (
    <div className="min-h-dvh">
      {/* The one bold field: sindura from edge to edge, finished with the border motif. */}
      <section className="bg-sindura text-on-sindura">
        <PublicHeader />
        <div className="mx-auto grid w-full max-w-content gap-10 px-4 pt-8 pb-12 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:items-center md:gap-12 md:pt-14 md:pb-20 lg:px-8">
          <div className="flex min-w-0 flex-col items-start gap-6">
            <h1 className="max-w-[14ch] font-display text-4xl leading-[1.02] font-extrabold tracking-tight sm:text-5xl lg:text-[4.25rem]">
              {t('landingTitle')}
            </h1>
            <p className="max-w-[46ch] text-lg text-on-sindura-muted">{t('landingLead')}</p>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Button asChild variant="haldi" size="lg">
                <Link to="/sign-up">{t('landingCta')}</Link>
              </Button>
              <Button asChild variant="band" size="lg">
                <Link to="/sign-in">{t('signIn')}</Link>
              </Button>
            </div>
          </div>
          <ProductMock />
        </div>
        <div className="patta-border" aria-hidden="true" />
      </section>

      <section className="mx-auto grid w-full max-w-content gap-10 px-4 py-14 sm:px-6 md:grid-cols-2 md:items-center md:py-20 lg:px-8">
        <div className="flex min-w-0 flex-col gap-4">
          <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {t('simplifyTitle')}
          </h2>
          <p className="max-w-[48ch] text-lg text-kajal-muted">{t('simplifyLead')}</p>
        </div>
        <SimplifyDiagram />
      </section>

      <section className="border-t border-line">
        <div className="mx-auto w-full max-w-content px-4 py-14 sm:px-6 md:py-20 lg:px-8">
          <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {t('howTitle')}
          </h2>
          {/* A real sequence, so it is numbered. */}
          <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10">
            {(
              [
                ['howAdd', 'howAddBody'],
                ['howSplit', 'howSplitBody'],
                ['howSettle', 'howSettleBody'],
              ] as const
            ).map(([title, body], index) => (
              <li key={title} className="flex min-w-0 gap-4">
                <span className="font-display text-4xl leading-none font-extrabold text-sindura tabular">
                  {index + 1}
                </span>
                <div className="flex min-w-0 flex-col gap-1.5 pt-1">
                  <h3 className="text-xl font-bold">{t(title)}</h3>
                  <p className="text-kajal-muted">{t(body)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <footer className="bg-surface-sunk">
        <div className="mx-auto flex w-full max-w-content flex-col gap-3 px-4 py-8 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p className="text-sm text-kajal-muted">{t('madeInOdisha')}</p>
          <div className="flex flex-col gap-2 sm:items-end">
            <Button asChild variant="link" size="inline" className="self-start sm:self-auto">
              <Link to="/roadmap">{t('footerRoadmap')}</Link>
            </Button>
            <nav
              aria-label={t('legalPrivacy')}
              className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-kajal-muted"
            >
              <a
                href="/privacy.html"
                className="underline decoration-haldi decoration-2 underline-offset-4"
              >
                {t('legalPrivacy')}
              </a>
              <a
                href="/terms.html"
                className="underline decoration-haldi decoration-2 underline-offset-4"
              >
                {t('legalTerms')}
              </a>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}

const SAMPLE = {
  net: 2340,
  lines: [
    { name: 'Asha', amount: 1200 },
    { name: 'Biswajit', amount: 1600 },
    { name: 'Ravi', amount: -460 },
  ],
  expenses: [
    { title: 'Dinner at Dalma', payer: 'Asha', amount: 3480 },
    { title: 'Hotel, two nights', payer: 'You', amount: 9600 },
  ],
};

/** A real-looking slice of the group screen, clearly marked as sample data. */
function ProductMock() {
  const t = useT();
  return (
    <figure
      aria-label={`${t('sampleData')}: Puri trip`}
      className="relative min-w-0 overflow-hidden rounded-sheet bg-surface text-kajal shadow-[0_24px_60px_-20px_rgb(60_10_0/0.55)]"
    >
      <div className="flex items-center justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <p className="truncate font-display text-xl font-bold">Puri trip</p>
          <p className="text-sm text-kajal-muted">{t('membersCount', { count: 4 })}</p>
        </div>
        <Badge tone="beta">{t('sampleData')}</Badge>
      </div>
      <div className="px-5 pt-4">
        <NetAmount net={SAMPLE.net} size="lg" />
      </div>
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {SAMPLE.lines.map((line) => (
          <li key={line.name} className="flex items-center gap-3 px-5 py-3">
            <Avatar name={line.name} size="sm" />
            <span className="min-w-0 flex-1 truncate">
              {line.amount > 0
                ? t('owesYou', { name: line.name })
                : t('youOweName', { name: line.name })}
            </span>
            <span
              className={`inline-flex items-center gap-1 font-semibold tabular ${line.amount > 0 ? 'text-owed' : 'text-owe'}`}
            >
              {line.amount > 0 ? (
                <ArrowDownLeft aria-hidden="true" className="size-4" />
              ) : (
                <ArrowUpRight aria-hidden="true" className="size-4" />
              )}
              {formatINR(Math.abs(line.amount))}
            </span>
          </li>
        ))}
      </ul>
      <div className="bg-surface-sunk px-5 py-3">
        <p className="text-sm font-semibold">{t('expenses')}</p>
        <ul className="mt-1">
          {SAMPLE.expenses.map((expense) => (
            <li key={expense.title} className="flex items-baseline justify-between gap-3 py-1.5">
              <span className="min-w-0">
                <span className="block truncate">{expense.title}</span>
                <span className="text-sm text-kajal-muted">
                  {t('paidFor', { name: expense.payer === 'You' ? t('you') : expense.payer })}
                </span>
              </span>
              <span className="font-semibold tabular">{formatINR(expense.amount)}</span>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

// Four friends on a square; before = every pair owes, after = two payments.
const NODES = [
  { id: 'A', name: 'Asha', x: 40, y: 40 },
  { id: 'R', name: 'Ravi', x: 200, y: 40 },
  { id: 'B', name: 'Biswa', x: 200, y: 170 },
  { id: 'Y', name: 'You', x: 40, y: 170 },
];
const BEFORE: [string, string][] = [
  ['A', 'R'],
  ['R', 'B'],
  ['B', 'Y'],
  ['Y', 'A'],
  ['A', 'B'],
  ['R', 'Y'],
];
const AFTER: [string, string][] = [
  ['A', 'Y'],
  ['R', 'B'],
];

function Graph({ edges, label }: { edges: [string, string][]; label: string }) {
  const at = (id: string) => NODES.find((n) => n.id === id)!;
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <figcaption className="text-sm font-semibold text-kajal-muted">{label}</figcaption>
      <svg
        viewBox="0 0 240 210"
        className="w-full"
        role="img"
        aria-label={`${label}: ${edges.length}`}
      >
        <defs>
          <marker
            id={`head-${edges.length}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M0 0 10 5 0 10z" fill="var(--c-kajal)" />
          </marker>
        </defs>
        {edges.map(([from, to]) => {
          const a = at(from);
          const b = at(to);
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy);
          const pad = 24;
          return (
            <line
              key={`${from}${to}`}
              x1={a.x + (dx / len) * pad}
              y1={a.y + (dy / len) * pad}
              x2={b.x - (dx / len) * pad}
              y2={b.y - (dy / len) * pad}
              stroke="var(--c-kajal)"
              strokeWidth="2"
              markerEnd={`url(#head-${edges.length})`}
            />
          );
        })}
        {NODES.map((node) => (
          <g key={node.id}>
            <circle cx={node.x} cy={node.y} r="19" fill="var(--c-haldi)" />
            <text
              x={node.x}
              y={node.y + 5}
              textAnchor="middle"
              className="fill-[#1d1712] text-[13px] font-semibold"
            >
              {node.name.slice(0, 1)}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

function SimplifyDiagram() {
  const t = useT();
  return (
    <div className="grid grid-cols-2 gap-4 rounded-panel bg-surface p-4 sm:gap-8 sm:p-6">
      <Graph edges={BEFORE} label={t('before')} />
      <Graph edges={AFTER} label={t('after')} />
    </div>
  );
}
