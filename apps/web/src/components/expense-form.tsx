import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { firstIndexOnOrAfter, occurrenceDate, todayIn } from '@bhaga/shared/recurrence';
import { Check, UsersRound } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useT, type MessageKey } from '@/i18n';
import { cn } from '@/lib/cn';
import { formatCalendarDate, formatINR, formatINRAbs } from '@/lib/format';
import { useCreateExpense, useCreateRecurring, useUpdateExpense } from '@/lib/mutations';
import { groupsQuery, type Expense, type GroupListItem } from '@/lib/queries';
import { sessionQuery } from '@/lib/session';
import { computeSplits, parseDecimal, sanitizeDecimal, type SplitType } from '@/lib/splits';
import { Avatar } from './avatar';
import { EmptyState } from './empty-state';
import { Button } from './ui/button';
import { Input, Label } from './ui/input';
import { Skeleton } from './ui/skeleton';

const SPLIT_TYPES: { id: SplitType; label: MessageKey }[] = [
  { id: 'equal', label: 'splitEqual' },
  { id: 'exact', label: 'splitExact' },
  { id: 'percentage', label: 'splitPercentage' },
  { id: 'shares', label: 'splitShares' },
];

type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

const REPEATS: { id: Repeat; label: MessageKey }[] = [
  { id: 'none', label: 'repeatNone' },
  { id: 'daily', label: 'freqDaily' },
  { id: 'weekly', label: 'freqWeekly' },
  { id: 'monthly', label: 'freqMonthly' },
  { id: 'yearly', label: 'freqYearly' },
];

const today = () => new Date().toISOString().slice(0, 10);

/** The text each member's value input starts with when editing a saved expense. */
function initialValueTexts(expense: Expense | undefined): Record<string, string> {
  if (!expense) return {};
  const texts: Record<string, string> = {};
  for (const split of expense.splits) {
    const value =
      expense.splitType === 'exact'
        ? split.amount
        : expense.splitType === 'percentage'
          ? split.percentage
          : expense.splitType === 'shares'
            ? split.shares
            : null;
    if (value !== null) texts[split.userId] = String(value);
  }
  return texts;
}

/**
 * Amount first, then what for, group, split. With `expense` it edits that expense (the group
 * is fixed; split type and payer can change, and the splits are always re-sent). The sheet closes at once;
 * the list updates optimistically and rolls back with a toast if the server refuses.
 */
export function ExpenseForm({
  initialGroupId,
  expense,
  onDone,
}: {
  initialGroupId?: string;
  expense?: Expense;
  onDone: () => void;
}) {
  const t = useT();
  const ids = useId();
  const groups = useQuery(groupsQuery);
  const session = useQuery(sessionQuery);
  const me = session.data?.user;
  const create = useCreateExpense();
  const update = useUpdateExpense();
  const createRecurring = useCreateRecurring();
  const editing = Boolean(expense);

  const [amountText, setAmountText] = useState(expense ? String(expense.amount) : '');
  const [description, setDescription] = useState(expense?.description ?? '');
  const [dateText, setDateText] = useState(expense ? expense.expenseDate.slice(0, 10) : today());
  const [groupId, setGroupId] = useState<string | undefined>(expense?.groupId ?? initialGroupId);
  const [splitType, setSplitType] = useState<SplitType>(expense?.splitType ?? 'equal');
  const [paidBy, setPaidBy] = useState<string | undefined>(expense?.paidBy);
  const [repeat, setRepeat] = useState<Repeat>('none');
  const [endDate, setEndDate] = useState('');
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [excludedReady, setExcludedReady] = useState(!expense);
  const [valueTexts, setValueTexts] = useState<Record<string, string>>(() =>
    initialValueTexts(expense),
  );

  const groupList = groups.data?.groups ?? [];
  const group: GroupListItem | undefined =
    groupList.find((g) => g.id === groupId) ?? (groupList.length === 1 ? groupList[0] : undefined);
  const members = group?.members ?? [];

  // When editing, members who are not in the saved splits start unticked (once).
  if (expense && group && !excludedReady) {
    const inSplit = new Set(expense.splits.map((s) => s.userId));
    setExcluded(new Set(members.map((m) => m.userId).filter((id) => !inSplit.has(id))));
    setExcludedReady(true);
  }

  const included = members.map((m) => m.userId).filter((id) => !excluded.has(id));
  const values: Record<string, number | undefined> = {};
  for (const id of included) values[id] = parseDecimal(valueTexts[id]);

  const amount = parseDecimal(amountText) ?? 0;
  const validAmount = amount > 0;
  const split = computeSplits(validAmount ? amount : 0, splitType, included, values);
  const canSubmit = Boolean(
    group &&
    me &&
    validAmount &&
    description.trim() &&
    dateText &&
    split.valid &&
    !(repeat !== 'none' && endDate && endDate < dateText),
  );
  // The expense on `dateText` is recorded now, so the next one is occurrence 1 or later.
  const nextRepeat =
    repeat !== 'none' && dateText
      ? (() => {
          const index = firstIndexOnOrAfter(dateText, repeat, todayIn(), 1);
          const date = occurrenceDate(dateText, repeat, index);
          return endDate && date > endDate ? null : date;
        })()
      : null;
  const pending = create.isPending || update.isPending;

  if (groups.isPending) {
    return (
      <div className="flex flex-col gap-4" role="status" aria-label={t('addExpense')}>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (groupList.length === 0) {
    return (
      <EmptyState
        icon={UsersRound}
        title={t('groupsEmptyTitle')}
        body={t('groupsEmptyBody')}
        action={
          <Button asChild>
            <Link to="/groups" search={{ new: true }} onClick={onDone}>
              {t('newGroup')}
            </Link>
          </Button>
        }
      />
    );
  }

  const nameOf = (userId: string) =>
    userId === me?.id ? t('you') : (members.find((m) => m.userId === userId)?.user.name ?? '');
  const unitLabel = t(SPLIT_TYPES.find((s) => s.id === splitType)!.label);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || pending || !group || !me) return;
    const draft = {
      groupId: group.id,
      amount,
      description: description.trim(),
      expenseDate: new Date(`${dateText}T12:00:00`).toISOString(),
      splitType,
      splits: split.lines,
      ...(expense && { paidBy: paidBy ?? expense.paidBy }),
    };
    // Toasts and rollback live in the mutation hooks: this form unmounts straight away.
    if (expense) update.mutate({ expense, draft, members });
    else if (repeat !== 'none') {
      // The sheet closes at once; the template follows once the first expense is saved. If it
      // fails the expense stays and the hook's toast says the repeat was not set up.
      const recurrence = {
        groupId: draft.groupId,
        amount: draft.amount,
        description: draft.description,
        splitType: draft.splitType,
        splits: draft.splits,
        frequency: repeat,
        startDate: dateText,
        ...(endDate && { endDate }),
      };
      create
        .mutateAsync({ draft, payer: me, members })
        .then(() => createRecurring.mutateAsync(recurrence))
        .catch(() => undefined); // both mutations already toast their own error
    } else create.mutate({ draft, payer: me, members });
    onDone();
  }

  const statusText =
    splitType === 'exact' && validAmount
      ? split.remaining === 0
        ? t('splitBalanced')
        : split.remaining > 0
          ? t('remaining', { amount: formatINRAbs(split.remaining) })
          : t('over', { amount: formatINRAbs(split.remaining) })
      : splitType === 'percentage'
        ? split.remaining === 0
          ? t('splitBalanced')
          : t('percentRemaining', { value: split.remaining })
        : null;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      {/* Amount first: big, numeric keypad on phones. */}
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${ids}-amount`} className="text-kajal-muted">
          {t('amount')}
        </Label>
        <div className="flex items-baseline gap-1 border-b-2 border-kajal/15 pb-1 focus-within:border-haldi">
          <span className="font-display text-3xl font-bold text-kajal-muted" aria-hidden="true">
            ₹
          </span>
          <input
            id={`${ids}-amount`}
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            placeholder="0"
            value={amountText}
            onChange={(e) => setAmountText(sanitizeDecimal(e.target.value))}
            className="w-full min-w-0 bg-transparent font-display text-[2.5rem] leading-tight font-bold tabular outline-none placeholder:text-kajal/25"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_9.5rem]">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${ids}-desc`}>{t('whatFor')}</Label>
          <Input
            id={`${ids}-desc`}
            value={description}
            maxLength={500}
            placeholder={t('whatForPlaceholder')}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${ids}-date`}>{t('expenseDate')}</Label>
          <Input
            id={`${ids}-date`}
            type="date"
            value={dateText}
            max={today()}
            onChange={(e) => setDateText(e.target.value)}
          />
        </div>
      </div>

      {groupList.length > 1 && !editing ? (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{t('group')}</legend>
          <div className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5">
            {groupList.map((g) => (
              <Chip
                key={g.id}
                selected={g.id === group?.id}
                onClick={() => {
                  setGroupId(g.id);
                  setExcluded(new Set());
                  setValueTexts({});
                }}
              >
                {g.name}
              </Chip>
            ))}
          </div>
        </fieldset>
      ) : null}

      {group ? (
        <>
          {expense ? (
            <fieldset className="flex min-w-0 flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">{t('paidBy')}</legend>
              <div className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5">
                {members.map((m) => (
                  <Chip
                    key={m.userId}
                    selected={m.userId === (paidBy ?? expense.paidBy)}
                    onClick={() => setPaidBy(m.userId)}
                  >
                    {nameOf(m.userId)}
                  </Chip>
                ))}
              </div>
            </fieldset>
          ) : (
            <p className="text-sm text-kajal-muted">
              {t('paidBy')} <strong className="font-semibold text-kajal">{t('you')}</strong>
            </p>
          )}

          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="mb-2 text-sm font-medium">{t('splitHow')}</legend>
            <div
              role="radiogroup"
              aria-label={t('splitHow')}
              className="grid grid-cols-4 gap-1 rounded-control bg-surface-sunk p-1"
            >
              {SPLIT_TYPES.map((type) => (
                <button
                  key={type.id}
                  type="button"
                  role="radio"
                  aria-checked={splitType === type.id}
                  onClick={() => {
                    setSplitType(type.id);
                    setValueTexts({});
                  }}
                  className={cn(
                    'min-h-tap min-w-0 truncate rounded-[0.5rem] px-1 text-sm font-medium text-kajal-muted',
                    splitType === type.id && 'bg-surface font-semibold text-kajal shadow-sm',
                  )}
                >
                  {t(type.label)}
                </button>
              ))}
            </div>

            <ul className="divide-y divide-line" aria-live="polite">
              {members.map((m) => {
                const isIn = !excluded.has(m.userId);
                const line = split.lines.find((l) => l.userId === m.userId);
                return (
                  <li key={m.userId} className="flex min-h-14 items-center gap-3 py-1.5">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isIn}
                      aria-label={nameOf(m.userId)}
                      onClick={() =>
                        setExcluded((prev) => {
                          const next = new Set(prev);
                          if (next.has(m.userId)) next.delete(m.userId);
                          else next.add(m.userId);
                          return next;
                        })
                      }
                      className="inline-flex size-11 shrink-0 items-center justify-center rounded-full"
                    >
                      <span
                        className={cn(
                          'inline-flex size-6 items-center justify-center rounded-md border-2',
                          isIn ? 'border-kajal bg-kajal text-khadi' : 'border-line-strong',
                        )}
                      >
                        {isIn ? (
                          <Check aria-hidden="true" className="size-4" strokeWidth={3} />
                        ) : null}
                      </span>
                    </button>
                    <Avatar name={m.user.name} image={m.user.image} size="sm" />
                    <span className={cn('min-w-0 flex-1 truncate', !isIn && 'text-kajal-muted')}>
                      {nameOf(m.userId)}
                    </span>
                    {isIn && splitType !== 'equal' ? (
                      <input
                        inputMode="decimal"
                        aria-label={`${nameOf(m.userId)} ${unitLabel}`}
                        placeholder={splitType === 'shares' ? '1' : '0'}
                        value={valueTexts[m.userId] ?? ''}
                        onChange={(e) =>
                          setValueTexts((prev) => ({
                            ...prev,
                            [m.userId]: sanitizeDecimal(e.target.value),
                          }))
                        }
                        className="h-11 w-20 rounded-control border border-line-strong bg-surface px-2 text-right tabular"
                      />
                    ) : null}
                    <span
                      className="w-24 shrink-0 text-right font-semibold tabular"
                      data-testid={`preview-${m.userId}`}
                    >
                      {isIn && line ? formatINR(line.amount) : isIn ? '—' : t('notInvolved')}
                    </span>
                  </li>
                );
              })}
            </ul>
            {statusText ? (
              <p
                role="status"
                className={cn('text-sm font-medium', split.valid ? 'text-owed' : 'text-owe')}
              >
                {statusText}
              </p>
            ) : null}
          </fieldset>
        </>
      ) : null}

      {!editing ? (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{t('repeat')}</legend>
          <div className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5">
            {REPEATS.map((r) => (
              <Chip key={r.id} selected={repeat === r.id} onClick={() => setRepeat(r.id)}>
                {t(r.label)}
              </Chip>
            ))}
          </div>
          {repeat !== 'none' ? (
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${ids}-end`}>{t('repeatEnds')}</Label>
                <Input
                  id={`${ids}-end`}
                  type="date"
                  value={endDate}
                  min={dateText}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
              {nextRepeat ? (
                <p className="text-sm font-medium text-kajal-muted">
                  {t('repeatNext', { date: formatCalendarDate(nextRepeat) })}
                </p>
              ) : null}
            </div>
          ) : null}
        </fieldset>
      ) : null}

      <Button type="submit" variant="primary" size="lg" disabled={!canSubmit || pending}>
        {editing ? t('saveChanges') : t('addExpense')}
        {validAmount ? <span className="tabular">{formatINR(amount)}</span> : null}
      </Button>
    </form>
  );
}

function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-tap shrink-0 items-center rounded-full border px-4 text-sm font-medium',
        selected
          ? 'border-haldi bg-haldi text-on-haldi'
          : 'border-line-strong bg-surface text-kajal hover:bg-surface-sunk',
      )}
    >
      {children}
    </button>
  );
}
