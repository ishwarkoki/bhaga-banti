import { useQuery } from '@tanstack/react-query';
import { Download, Plus, ReceiptIndianRupee, Repeat } from 'lucide-react';
import { useState } from 'react';
import { useT } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { formatDate, formatINR } from '@/lib/format';
import { useDeleteExpense } from '@/lib/mutations';
import { groupExpensesQuery, groupQuery, type Expense } from '@/lib/queries';
import { isPendingRoute } from '@/lib/query-client';
import { useAddExpense } from './layout/add-expense-context';
import { Avatar } from './avatar';
import { EmptyState } from './empty-state';
import { ErrorRow } from './error-row';
import { ExpenseForm } from './expense-form';
import { RecurringSection } from './group-recurring';
import { PendingNotice } from './pending-notice';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Sheet } from './ui/sheet';
import { RowsSkeleton } from './ui/skeleton';

/** The expense list: newest first; a row opens its detail (edit/delete for payer or admin). */
function ExpensesList({ groupId, meId }: { groupId: string; meId?: string }) {
  const t = useT();
  const { openAddExpense } = useAddExpense();
  const expenses = useQuery(groupExpensesQuery(groupId));
  const group = useQuery(groupQuery(groupId));
  const [openId, setOpenId] = useState<string>();

  if (expenses.isPending) return <RowsSkeleton label={t('expenses')} />;
  if (expenses.isError) {
    return isPendingRoute(expenses.error) ? (
      <PendingNotice />
    ) : (
      <ErrorRow message={errorMessage(expenses.error)} onRetry={() => void expenses.refetch()} />
    );
  }
  if (expenses.data.expenses.length === 0) {
    return (
      <EmptyState
        icon={ReceiptIndianRupee}
        title={t('expensesEmptyTitle')}
        body={t('expensesEmptyBody')}
        action={
          <Button onClick={() => openAddExpense(groupId)}>
            <Plus aria-hidden="true" />
            {t('addExpense')}
          </Button>
        }
      />
    );
  }

  const isAdmin = group.data?.members.some((m) => m.userId === meId && m.role === 'admin') ?? false;
  const open = expenses.data.expenses.find((e) => e.id === openId);

  return (
    <>
      <div className="flex items-center justify-end pb-2">
        <Button asChild variant="outline" size="sm">
          <a href={`/api/groups/${groupId}/export`} download>
            <Download aria-hidden="true" />
            {t('exportCsv')}
          </a>
        </Button>
      </div>
      <ul className="divide-y divide-line">
        {expenses.data.expenses.map((expense) => {
          const myShare = expense.splits.find((s) => s.userId === meId)?.amount;
          const paidByMe = expense.paidBy === meId;
          const pendingSave = expense.id.startsWith('tmp-');
          const [day, month] = formatDate(expense.expenseDate).split(' ');
          return (
            <li key={expense.id}>
              <button
                type="button"
                disabled={pendingSave}
                onClick={() => setOpenId(expense.id)}
                aria-label={`${expense.description}, ${formatINR(expense.amount)}`}
                className="-mx-2 flex min-h-16 w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 py-3 text-left hover:bg-kajal/4 disabled:opacity-60"
              >
                <span className="flex w-11 shrink-0 flex-col items-center text-kajal-muted">
                  <span className="text-xs">{month}</span>
                  <span className="font-display text-xl leading-none font-bold text-kajal tabular">
                    {day}
                  </span>
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium">{expense.description}</span>
                    {expense.recurringExpenseId ? (
                      <Badge className="shrink-0">
                        <Repeat aria-hidden="true" className="size-3" />
                        {t('repeatsMarker')}
                      </Badge>
                    ) : null}
                  </span>
                  <span className="truncate text-sm text-kajal-muted">
                    {t('paidFor', { name: paidByMe ? t('you') : expense.payer.name })}
                    {myShare !== undefined && !paidByMe
                      ? `, ${t('yourShare', { amount: formatINR(myShare) })}`
                      : ''}
                  </span>
                </span>
                <span className="shrink-0 text-right font-display text-lg font-bold tabular">
                  {formatINR(expense.amount)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <ExpenseDetailSheet
        expense={open}
        canModify={Boolean(open && (open.paidBy === meId || isAdmin))}
        meId={meId}
        onClose={() => setOpenId(undefined)}
      />
    </>
  );
}

function ExpenseDetailSheet({
  expense,
  canModify,
  meId,
  onClose,
}: {
  expense?: Expense;
  canModify: boolean;
  meId?: string;
  onClose: () => void;
}) {
  const t = useT();
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const remove = useDeleteExpense();

  // Keep the last expense mounted while the sheet animates shut.
  const close = () => {
    setMode('view');
    onClose();
  };

  return (
    <Sheet
      open={Boolean(expense)}
      onOpenChange={(open) => !open && close()}
      title={mode === 'edit' ? t('editExpense') : (expense?.description ?? '')}
      closeLabel={t('close')}
    >
      {expense && mode === 'edit' ? (
        <ExpenseForm expense={expense} onDone={close} />
      ) : expense ? (
        <div className="flex flex-col gap-5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-display text-4xl font-extrabold tabular">
              {formatINR(expense.amount)}
            </span>
            <span className="text-sm text-kajal-muted">
              {formatDate(expense.expenseDate)} ·{' '}
              {t('paidFor', { name: expense.paidBy === meId ? t('you') : expense.payer.name })}
            </span>
          </div>
          <section aria-label={t('expenseSplitBetween')}>
            <h3 className="mb-1 text-sm font-medium text-kajal-muted">
              {t('expenseSplitBetween')}
            </h3>
            <ul className="divide-y divide-line">
              {expense.splits.map((split) => (
                <li key={split.userId} className="flex min-h-12 items-center gap-3 py-1.5">
                  <Avatar name={split.user.name} image={split.user.image} size="sm" />
                  <span className="min-w-0 flex-1 truncate">
                    {split.userId === meId ? t('you') : split.user.name}
                  </span>
                  <span className="text-sm text-kajal-muted tabular">
                    {expense.splitType === 'percentage' && split.percentage !== null
                      ? t('percentUnit', { value: split.percentage })
                      : expense.splitType === 'shares' && split.shares !== null
                        ? t('sharesUnit', { value: split.shares })
                        : null}
                  </span>
                  <span className="w-24 shrink-0 text-right font-semibold tabular">
                    {formatINR(split.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          {canModify ? (
            mode === 'delete' ? (
              <div
                role="alertdialog"
                aria-label={t('deleteExpense')}
                className="flex flex-col gap-3"
              >
                <p className="text-sm">{t('deleteExpenseAsk')}</p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="border-danger text-danger"
                    onClick={() => {
                      remove.mutate(expense);
                      close();
                    }}
                  >
                    {t('confirmDelete')}
                  </Button>
                  <Button variant="outline" onClick={() => setMode('view')}>
                    {t('cancel')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button onClick={() => setMode('edit')}>{t('edit')}</Button>
                <Button variant="outline" onClick={() => setMode('delete')}>
                  {t('deleteExpense')}
                </Button>
              </div>
            )
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}

/** The Expenses tab: recurring templates (when any) above the list. */
export function ExpensesTab({ groupId, meId }: { groupId: string; meId?: string }) {
  return (
    <>
      <RecurringSection groupId={groupId} meId={meId} />
      <ExpensesList groupId={groupId} meId={meId} />
    </>
  );
}
