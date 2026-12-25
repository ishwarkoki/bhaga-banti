import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Scale } from 'lucide-react';
import { Band, BandTitle, Page } from '@/components/band';
import { EmptyState } from '@/components/empty-state';
import { ErrorRow } from '@/components/error-row';
import { DirectionChip } from '@/components/money';
import { PendingNotice } from '@/components/pending-notice';
import { Skeleton, RowsSkeleton } from '@/components/ui/skeleton';
import { useT } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { formatINR, formatINRAbs, directionOf } from '@/lib/format';
import { isPendingRoute } from '@/lib/query-client';
import { userTotalsQuery } from '@/lib/queries';

export const Route = createFileRoute('/_app/balances')({
  loader: ({ context }) => void context.queryClient.prefetchQuery(userTotalsQuery),
  component: Balances,
});

function Balances() {
  const t = useT();
  const totals = useQuery(userTotalsQuery);
  const net = totals.data?.netBalance ?? 0;
  const direction = directionOf(net);

  return (
    <>
      <Band innerClassName="pb-7">
        <BandTitle>{t('balancesTitle')}</BandTitle>
        <p className="mt-1 text-on-sindura-muted">{t('acrossGroups')}</p>
        {totals.isPending ? (
          <Skeleton className="mt-5 h-20 w-56 bg-on-sindura/20" />
        ) : totals.data ? (
          <div className="animate-balance-in mt-5 flex flex-wrap items-end gap-x-10 gap-y-4">
            <div className="flex flex-col">
              <span className="text-sm font-semibold text-on-sindura-muted">
                {direction === 'owed'
                  ? t('youGetBack')
                  : direction === 'owe'
                    ? t('youOwe')
                    : t('settledUp')}
              </span>
              <span className="font-display text-5xl leading-none font-extrabold tracking-tight tabular">
                {direction === 'owed' ? '+' : direction === 'owe' ? '−' : ''}
                {formatINRAbs(net)}
              </span>
            </div>
            <dl className="flex gap-8">
              <div>
                <dt className="inline-flex items-center gap-1 text-sm text-on-sindura-muted">
                  <ArrowDownLeft aria-hidden="true" className="size-4" />
                  {t('totalOwed')}
                </dt>
                <dd className="font-display text-xl font-bold tabular">
                  {formatINR(totals.data.totalOwed)}
                </dd>
              </div>
              <div>
                <dt className="inline-flex items-center gap-1 text-sm text-on-sindura-muted">
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                  {t('totalOwes')}
                </dt>
                <dd className="font-display text-xl font-bold tabular">
                  {formatINR(totals.data.totalOwes)}
                </dd>
              </div>
            </dl>
          </div>
        ) : null}
      </Band>
      <Page>
        {totals.isPending ? (
          <RowsSkeleton label={t('balancesTitle')} />
        ) : totals.isError ? (
          isPendingRoute(totals.error) ? (
            <PendingNotice />
          ) : (
            <ErrorRow message={errorMessage(totals.error)} onRetry={() => void totals.refetch()} />
          )
        ) : totals.data.groupBalances.length === 0 ? (
          <EmptyState icon={Scale} title={t('settledUp')} body={t('balancesEmptyBody')} />
        ) : (
          <ul className="divide-y divide-line">
            {totals.data.groupBalances.map((g) => (
              <li key={g.groupId}>
                <Link
                  to="/groups/$groupId"
                  params={{ groupId: g.groupId }}
                  search={{ tab: 'settle' }}
                  className="-mx-2 flex min-h-16 items-center gap-3 rounded-control px-2 py-3 hover:bg-kajal/4"
                >
                  <span className="min-w-0 flex-1 truncate font-display text-lg font-bold">
                    {g.groupName}
                  </span>
                  <DirectionChip net={g.balance} />
                  <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-kajal-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Page>
    </>
  );
}
