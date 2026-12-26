import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ChevronRight,
  HandCoins,
  History,
  ReceiptIndianRupee,
  type LucideIcon,
} from 'lucide-react';
import { Band, BandTitle, Page } from '@/components/band';
import { EmptyState } from '@/components/empty-state';
import { ErrorRow } from '@/components/error-row';
import { PendingNotice } from '@/components/pending-notice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RowsSkeleton } from '@/components/ui/skeleton';
import { useT } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate, formatINR } from '@/lib/format';
import { activityQuery, type Activity } from '@/lib/queries';
import { isPendingRoute } from '@/lib/query-client';
import { sessionQuery } from '@/lib/session';
import { SETTLE_METHOD_KEYS } from '@/lib/settle';

export const Route = createFileRoute('/_app/activity')({
  loader: ({ context }) => {
    void context.queryClient.prefetchInfiniteQuery(activityQuery);
  },
  component: Activity,
});

function dayKey(iso: string) {
  const date = new Date(iso);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function groupByDay(items: Activity[]) {
  const days: { key: string; label: string; dateTime: string; items: Activity[] }[] = [];
  for (const item of items) {
    const key = dayKey(item.occurredAt);
    const last = days.at(-1);
    if (last?.key === key) last.items.push(item);
    else
      days.push({
        key,
        label: formatDate(item.occurredAt),
        dateTime: item.occurredAt,
        items: [item],
      });
  }
  return days;
}

function Activity() {
  const t = useT();
  const activity = useInfiniteQuery(activityQuery);
  const session = useQuery(sessionQuery);
  const meId = session.data?.user.id;
  const items = activity.data?.pages.flatMap((page) => page.activities) ?? [];
  const days = groupByDay(items);
  const loadMore = () => void activity.fetchNextPage();
  const nextPageError = activity.error;

  return (
    <>
      <Band>
        <BandTitle>{t('activityTitle')}</BandTitle>
        <p className="mt-1 text-on-sindura-muted">{t('activityLead')}</p>
      </Band>
      <Page>
        {activity.isPending ? (
          <RowsSkeleton label={t('activityTitle')} />
        ) : activity.isError ? (
          isPendingRoute(activity.error) ? (
            <PendingNotice />
          ) : (
            <ErrorRow
              message={errorMessage(activity.error)}
              onRetry={() => void activity.refetch()}
            />
          )
        ) : items.length === 0 ? (
          <EmptyState
            icon={History}
            title={t('activityEmptyTitle')}
            body={t('activityEmptyBody')}
            action={
              <Button asChild>
                <Link to="/groups">{t('goToGroups')}</Link>
              </Button>
            }
          />
        ) : (
          <>
            <div className="flex flex-col gap-6">
              {days.map((day) => (
                <section key={day.key} aria-labelledby={`activity-day-${day.key}`}>
                  <h2
                    id={`activity-day-${day.key}`}
                    className="flex items-center gap-3 pb-1 text-sm font-semibold text-kajal-muted"
                  >
                    <time dateTime={day.dateTime}>{day.label}</time>
                    <span aria-hidden="true" className="h-px flex-1 bg-line" />
                  </h2>
                  <ul className="divide-y divide-line">
                    {day.items.map((item) => (
                      <ActivityRow key={`${item.type}-${item.id}`} activity={item} meId={meId} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            {activity.isFetchNextPageError ? (
              <ErrorRow message={errorMessage(nextPageError)} onRetry={loadMore} />
            ) : activity.hasNextPage ? (
              <div className="flex justify-center pt-6">
                <Button variant="outline" disabled={activity.isFetchingNextPage} onClick={loadMore}>
                  {activity.isFetchingNextPage ? t('loadingMore') : t('loadMore')}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </Page>
    </>
  );
}

function ActivityRow({ activity, meId }: { activity: Activity; meId?: string }) {
  const t = useT();

  if (activity.type === 'expense') {
    const actor = activity.actor.id === meId ? t('you') : activity.actor.name;
    return (
      <ActivityLink
        groupId={activity.group.id}
        icon={ReceiptIndianRupee}
        iconClass="bg-haldi/25 text-kajal"
        title={activity.description}
        meta={t('activityExpenseMeta', { name: actor, group: activity.group.name })}
        amount={activity.amount}
      />
    );
  }

  const fromMe = activity.actor.id === meId;
  const toMe = activity.toUser.id === meId;
  const title = fromMe
    ? t('youPaidName', { name: activity.toUser.name })
    : toMe
      ? t('namePaidYou', { name: activity.actor.name })
      : t('paidTo', { from: activity.actor.name, to: activity.toUser.name });

  return (
    <ActivityLink
      groupId={activity.group.id}
      search={{ tab: 'settle' }}
      icon={HandCoins}
      iconClass="bg-surface-sunk text-kajal-muted"
      title={title}
      meta={t('activitySettlementMeta', { group: activity.group.name })}
      badge={t(SETTLE_METHOD_KEYS[activity.method])}
      amount={activity.amount}
    />
  );
}

function ActivityLink({
  groupId,
  search,
  icon: Icon,
  iconClass,
  title,
  meta,
  badge,
  amount,
}: {
  groupId: string;
  search?: { tab: 'settle' };
  icon: LucideIcon;
  iconClass: string;
  title: string;
  meta: string;
  badge?: string;
  amount: number;
}) {
  return (
    <li>
      <Link
        to="/groups/$groupId"
        params={{ groupId }}
        search={search}
        className="-mx-2 flex min-h-16 w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 py-3 hover:bg-kajal/4"
      >
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex size-10 shrink-0 items-center justify-center rounded-full',
            iconClass,
          )}
        >
          <Icon className="size-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium">{title}</span>
          <span className="flex min-w-0 items-center gap-2 text-sm text-kajal-muted">
            <span className="truncate">{meta}</span>
            {badge ? <Badge className="shrink-0">{badge}</Badge> : null}
          </span>
        </span>
        <span className="shrink-0 text-right font-display text-lg font-bold tabular">
          {formatINR(amount)}
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-kajal-muted" />
      </Link>
    </li>
  );
}
