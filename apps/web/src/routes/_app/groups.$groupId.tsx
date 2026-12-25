import { getFeature, isAvailable } from '@bhaga/shared/features';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  HandCoins,
  Plus,
} from 'lucide-react';
import { toast } from 'sonner';
import { ExpensesTab } from '@/components/group-expenses';
import { MembersTab } from '@/components/group-members';
import { Avatar } from '@/components/avatar';
import { Band, Page } from '@/components/band';
import { ComingSoonBadge } from '@/components/coming-soon';
import { EmptyState } from '@/components/empty-state';
import { ErrorRow } from '@/components/error-row';
import { useAddExpense } from '@/components/layout/add-expense-context';
import { DirectionChip } from '@/components/money';
import { PendingNotice } from '@/components/pending-notice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton, RowsSkeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useT } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { directionOf, formatINR, formatINRAbs } from '@/lib/format';
import { isPendingRoute } from '@/lib/query-client';
import {
  groupBalancesQuery,
  groupExpensesQuery,
  groupQuery,
  simplifiedDebtsQuery,
} from '@/lib/queries';
import { sessionQuery } from '@/lib/session';

const TABS = ['expenses', 'balances', 'settle', 'members'] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute('/_app/groups/$groupId')({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => ({
    tab: TABS.includes(search.tab as Tab) ? (search.tab as Tab) : undefined,
  }),
  loader: ({ context, params }) => {
    const { queryClient } = context;
    void queryClient.prefetchQuery(groupQuery(params.groupId));
    void queryClient.prefetchQuery(simplifiedDebtsQuery(params.groupId));
    void queryClient.prefetchQuery(groupExpensesQuery(params.groupId));
  },
  component: GroupPage,
});

function GroupPage() {
  const t = useT();
  const { groupId } = Route.useParams();
  const { tab = 'expenses' } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { openAddExpense } = useAddExpense();
  const group = useQuery(groupQuery(groupId));
  const debts = useQuery(simplifiedDebtsQuery(groupId));
  const session = useQuery(sessionQuery);
  const meId = session.data?.user.id;

  const myNet = debts.data?.balances.find((b) => b.userId === meId)?.net ?? 0;
  const myDebts = (debts.data?.simplifiedDebts ?? []).filter(
    (d) => d.from.userId === meId || d.to.userId === meId,
  );

  return (
    <>
      {/* Balance hero: the picture of this screen is who owes whom. */}
      <Band innerClassName="pb-7">
        <Link
          to="/groups"
          className="-ml-2 inline-flex min-h-tap items-center gap-1 rounded-control px-2 text-sm font-medium text-on-sindura-muted hover:text-on-sindura"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          {t('groupsTitle')}
        </Link>
        <div className="flex min-w-0 flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col gap-4">
            {group.isPending ? (
              <Skeleton className="h-9 w-48 bg-on-sindura/20" />
            ) : (
              <h1 className="min-w-0 font-display text-3xl font-extrabold tracking-tight break-words sm:text-4xl">
                {group.data?.name ?? t('group')}
              </h1>
            )}
            {debts.isPending ? (
              <Skeleton className="h-14 w-40 bg-on-sindura/20" />
            ) : debts.isError ? null : (
              <div className="animate-balance-in">
                <HeroNet net={myNet} />
              </div>
            )}
          </div>
          <Button
            variant="haldi"
            size="lg"
            className="w-full md:w-auto"
            onClick={() => openAddExpense(groupId)}
          >
            <Plus aria-hidden="true" />
            {t('addExpense')}
          </Button>
        </div>
        {myDebts.length > 0 ? (
          <ul className="mt-5 flex flex-col gap-1 border-t border-on-sindura/20 pt-4 sm:flex-row sm:flex-wrap sm:gap-x-8">
            {myDebts.map((d) => {
              const owesMe = d.to.userId === meId;
              const other = owesMe ? d.from : d.to;
              return (
                <li
                  key={`${d.from.userId}-${d.to.userId}`}
                  className="flex items-center gap-2 py-1"
                >
                  {owesMe ? (
                    <ArrowDownLeft aria-hidden="true" className="size-4 shrink-0" />
                  ) : (
                    <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
                  )}
                  <span className="min-w-0 truncate">
                    {owesMe
                      ? t('owesYou', { name: other.name })
                      : t('youOweName', { name: other.name })}
                  </span>
                  <span className="font-semibold tabular">{formatINR(d.amount)}</span>
                </li>
              );
            })}
          </ul>
        ) : null}
      </Band>

      <Page className="pt-2">
        <Tabs
          value={tab}
          onValueChange={(value) =>
            void navigate({
              search: { tab: value === 'expenses' ? undefined : (value as Tab) },
              replace: true,
            })
          }
        >
          <TabsList aria-label={group.data?.name}>
            <TabsTrigger value="expenses">{t('expenses')}</TabsTrigger>
            <TabsTrigger value="balances">{t('balances')}</TabsTrigger>
            <TabsTrigger value="settle">{t('settleUp')}</TabsTrigger>
            <TabsTrigger value="members">{t('members')}</TabsTrigger>
          </TabsList>
          <TabsContent value="expenses">
            <ExpensesTab groupId={groupId} meId={meId} />
          </TabsContent>
          <TabsContent value="balances">
            <BalancesTab groupId={groupId} meId={meId} />
          </TabsContent>
          <TabsContent value="settle">
            <SettleTab groupId={groupId} meId={meId} />
          </TabsContent>
          <TabsContent value="members">
            <MembersTab groupId={groupId} meId={meId} />
          </TabsContent>
        </Tabs>
      </Page>
    </>
  );
}

/** Net on the sindura band: the figure is white; meaning is carried by pill, sign and words. */
function HeroNet({ net }: { net: number }) {
  const t = useT();
  const direction = directionOf(net);
  const Icon = direction === 'owe' ? ArrowUpRight : ArrowDownLeft;
  return (
    <div className="flex flex-col items-start gap-2">
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold',
          direction === 'owed' && 'bg-owed-soft text-owed dark:bg-[#0f2f2b]',
          direction === 'owe' && 'bg-owe-soft text-owe dark:bg-[#3a2414]',
          direction === 'settled' && 'bg-on-sindura/15 text-on-sindura',
        )}
      >
        {direction === 'settled' ? null : (
          <Icon aria-hidden="true" className="size-4" strokeWidth={2.5} />
        )}
        {direction === 'owed'
          ? t('youGetBack')
          : direction === 'owe'
            ? t('youOwe')
            : t('settledUp')}
      </span>
      <span className="font-display text-5xl leading-none font-extrabold tracking-tight tabular sm:text-6xl">
        {direction === 'owed' ? '+' : direction === 'owe' ? '−' : ''}
        {formatINRAbs(net)}
      </span>
    </div>
  );
}

function BalancesTab({ groupId, meId }: { groupId: string; meId?: string }) {
  const t = useT();
  const balances = useQuery(groupBalancesQuery(groupId));

  if (balances.isPending) return <RowsSkeleton label={t('balances')} />;
  if (balances.isError) {
    return isPendingRoute(balances.error) ? (
      <PendingNotice />
    ) : (
      <ErrorRow message={errorMessage(balances.error)} onRetry={() => void balances.refetch()} />
    );
  }
  if (balances.data.balances.every((b) => directionOf(b.net) === 'settled')) {
    return <EmptyState icon={HandCoins} title={t('settledUp')} body={t('balancesEmptyBody')} />;
  }
  return (
    <ul className="divide-y divide-line">
      {balances.data.balances.map((b) => (
        <li key={b.userId} className="flex min-h-16 items-center gap-3 py-3">
          <Avatar name={b.name} image={b.image} />
          <span className="min-w-0 flex-1 truncate font-medium">
            {b.userId === meId ? t('you') : b.name}
          </span>
          <DirectionChip net={b.net} />
        </li>
      ))}
    </ul>
  );
}

function SettleTab({ groupId, meId }: { groupId: string; meId?: string }) {
  const t = useT();
  const debts = useQuery(simplifiedDebtsQuery(groupId));
  const settlements = getFeature('settlements');
  const upiReady = isAvailable('upi-settle-up');

  if (debts.isPending) return <RowsSkeleton label={t('settleUp')} rows={2} />;
  if (debts.isError) {
    return isPendingRoute(debts.error) ? (
      <PendingNotice />
    ) : (
      <ErrorRow message={errorMessage(debts.error)} onRetry={() => void debts.refetch()} />
    );
  }
  if (debts.data.simplifiedDebts.length === 0) {
    return (
      <EmptyState icon={HandCoins} title={t('settleEmptyTitle')} body={t('settleEmptyBody')} />
    );
  }

  const name = (u: { userId: string; name: string }) => (u.userId === meId ? t('you') : u.name);

  return (
    <ul className="divide-y divide-line">
      {debts.data.simplifiedDebts.map((d) => {
        const mine = d.from.userId === meId;
        return (
          <li
            key={`${d.from.userId}-${d.to.userId}`}
            className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar name={d.from.name} image={d.from.image} size="sm" />
              <span className="min-w-0 truncate font-medium">{name(d.from)}</span>
              <span className="inline-flex shrink-0 items-center gap-1 text-sm text-kajal-muted">
                <ArrowRight aria-hidden="true" className="size-4" />
                <span className="sr-only">{t('pays')}</span>
              </span>
              <Avatar name={d.to.name} image={d.to.image} size="sm" />
              <span className="min-w-0 truncate font-medium">{name(d.to)}</span>
            </div>
            <div className="flex items-center gap-2 sm:justify-end">
              <span className="mr-auto font-display text-xl font-bold tabular sm:mr-2">
                {formatINR(d.amount)}
              </span>
              {mine ? (
                <Button variant="outline" size="sm" disabled={!upiReady} title={t('comingSoon')}>
                  {t('payWithUpi')}
                  {upiReady ? null : <ComingSoonBadge compact />}
                </Button>
              ) : null}
              {settlements.status !== 'planned' ? (
                <Button
                  size="sm"
                  onClick={() => toast(t('recordPayment'), { description: t('apiPending') })}
                >
                  {t('recordPayment')}
                  {settlements.status === 'beta' ? <Badge tone="beta">{t('beta')}</Badge> : null}
                </Button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
