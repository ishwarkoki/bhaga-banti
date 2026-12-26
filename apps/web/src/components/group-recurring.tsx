import { useQuery } from '@tanstack/react-query';
import { Pause, Play, Repeat, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useT, type MessageKey } from '@/i18n';
import { formatCalendarDate, formatINR } from '@/lib/format';
import { useDeleteRecurring, useSetRecurringPaused } from '@/lib/mutations';
import { groupQuery, groupRecurringQuery, type RecurringExpense } from '@/lib/queries';
import { Badge } from './ui/badge';
import { Button } from './ui/button';

const FREQUENCY: Record<RecurringExpense['frequency'], MessageKey> = {
  daily: 'freqDaily',
  weekly: 'freqWeekly',
  monthly: 'freqMonthly',
  yearly: 'freqYearly',
};

/**
 * Recurring templates of a group, above the expense list. Hidden while loading, on error and
 * when there are none, so a group that never repeats anything looks exactly as before. The
 * creator or a group admin can pause, resume or delete (the API enforces the same rule).
 */
export function RecurringSection({ groupId, meId }: { groupId: string; meId?: string }) {
  const t = useT();
  const recurring = useQuery(groupRecurringQuery(groupId));
  const group = useQuery(groupQuery(groupId));
  const setPaused = useSetRecurringPaused(groupId);
  const remove = useDeleteRecurring(groupId);
  const [confirmId, setConfirmId] = useState<string>();

  const items = recurring.data?.recurring ?? [];
  if (items.length === 0) return null;
  const isAdmin = group.data?.members.some((m) => m.userId === meId && m.role === 'admin') ?? false;

  return (
    <section aria-label={t('recurringTitle')} className="mb-4 border-b border-line pb-2">
      <h2 className="flex items-center gap-2 pt-1 pb-1 font-display text-lg font-bold">
        <Repeat aria-hidden="true" className="size-4 text-kajal-muted" />
        {t('recurringTitle')}
      </h2>
      <ul className="divide-y divide-line">
        {items.map((item) => {
          const canChange = item.createdBy === meId || isAdmin;
          const status = item.paused
            ? t('recurringPaused')
            : item.nextRunDate
              ? t('recurringNext', { date: formatCalendarDate(item.nextRunDate) })
              : t('recurringEnded');
          return (
            <li key={item.id} className="flex flex-col gap-2 py-3">
              <div className="flex items-center gap-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{item.description}</span>
                  <span className="truncate text-sm text-kajal-muted">
                    {t(FREQUENCY[item.frequency])} ·{' '}
                    {t('recurringPayer', {
                      name: item.paidBy === meId ? t('you') : item.payer.name,
                    })}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="font-display text-lg font-bold tabular">
                    {formatINR(item.amount)}
                  </span>
                  <Badge tone={item.paused || !item.nextRunDate ? 'planned' : 'neutral'}>
                    {status}
                  </Badge>
                </span>
              </div>
              {canChange ? (
                confirmId === item.id ? (
                  <div
                    role="alertdialog"
                    aria-label={t('recurringDelete')}
                    className="flex flex-col gap-2"
                  >
                    <p className="text-sm">{t('recurringDeleteAsk', { name: item.description })}</p>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-danger text-danger"
                        onClick={() => {
                          remove.mutate(item.id);
                          setConfirmId(undefined);
                        }}
                      >
                        {t('confirmDelete')}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setConfirmId(undefined)}>
                        {t('cancel')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    {item.paused || item.nextRunDate ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={setPaused.isPending}
                        onClick={() => setPaused.mutate({ id: item.id, paused: !item.paused })}
                      >
                        {item.paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                        {item.paused ? t('recurringResume') : t('recurringPause')}
                      </Button>
                    ) : null}
                    <Button variant="ghost" size="sm" onClick={() => setConfirmId(item.id)}>
                      <Trash2 aria-hidden="true" />
                      {t('recurringDelete')}
                    </Button>
                  </div>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
