import { isAvailable } from '@bhaga/shared/features';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, HandCoins, Smartphone } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Avatar } from '@/components/avatar';
import { EmptyState } from '@/components/empty-state';
import { ErrorRow } from '@/components/error-row';
import { PendingNotice } from '@/components/pending-notice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { RowsSkeleton } from '@/components/ui/skeleton';
import { useT, type MessageKey } from '@/i18n';
import { apiFetch, errorMessage } from '@/lib/api';
import type { SimplifiedDebts } from '@/lib/contracts';
import { cn } from '@/lib/cn';
import { formatDate, formatINR } from '@/lib/format';
import { groupSettlementsQuery, simplifiedDebtsQuery } from '@/lib/queries';
import { isPendingRoute } from '@/lib/query-client';
import { parseSettleAmount, SETTLE_METHODS, type SettleMethod } from '@/lib/settle';
import { buildUpiLink, isValidUpiId } from '@/lib/upi';

type Debt = SimplifiedDebts['simplifiedDebts'][number];

const METHOD_LABEL: Record<SettleMethod, MessageKey> = {
  cash: 'methodCash',
  upi: 'methodUpi',
  bank_transfer: 'methodBank',
  other: 'methodOther',
};

/**
 * Settle-up tab: the simplest set of payments for the group. The signed-in user can pay
 * the people they owe (UPI deep link) and record a payment; the API only lets the payer
 * record a settlement, so rows where someone owes you read "Waiting for ...".
 */
export function SettleUp({ groupId, meId }: { groupId: string; meId?: string }) {
  const t = useT();
  const debts = useQuery(simplifiedDebtsQuery(groupId));
  const [recording, setRecording] = useState<Debt | null>(null);
  const canRecord = isAvailable('settlements');

  if (debts.isPending) return <RowsSkeleton label={t('settleUp')} rows={2} />;
  if (debts.isError) {
    return isPendingRoute(debts.error) ? (
      <PendingNotice />
    ) : (
      <ErrorRow message={errorMessage(debts.error)} onRetry={() => void debts.refetch()} />
    );
  }

  const name = (u: { userId: string; name: string }) => (u.userId === meId ? t('you') : u.name);
  const list = debts.data.simplifiedDebts;

  return (
    <div className="flex flex-col gap-8">
      {list.length === 0 ? (
        <EmptyState icon={HandCoins} title={t('settleEmptyTitle')} body={t('settleEmptyBody')} />
      ) : (
        <ul className="divide-y divide-line">
          {list.map((d) => {
            const mine = d.from.userId === meId;
            const theirs = d.to.userId === meId;
            const upiId = d.to.upiId;
            return (
              <li
                key={`${d.from.userId}-${d.to.userId}`}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={d.from.name} image={d.from.image} size="sm" />
                  <span className="min-w-0 truncate font-medium">{name(d.from)}</span>
                  <span className="inline-flex shrink-0 items-center text-kajal-muted">
                    <ArrowRight aria-hidden="true" className="size-4" />
                    <span className="sr-only">{t('pays')}</span>
                  </span>
                  <Avatar name={d.to.name} image={d.to.image} size="sm" />
                  <span className="min-w-0 truncate font-medium">{name(d.to)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <span className="mr-auto font-display text-xl font-bold tabular sm:mr-2">
                    {formatINR(d.amount)}
                  </span>
                  {mine ? (
                    <>
                      {isValidUpiId(upiId) ? (
                        <Button asChild variant="outline" size="sm">
                          <a
                            href={buildUpiLink({
                              upiId,
                              name: d.to.name,
                              amount: d.amount,
                            })}
                          >
                            <Smartphone aria-hidden="true" />
                            {t('payWithUpi')}
                          </a>
                        </Button>
                      ) : null}
                      {canRecord ? (
                        <Button size="sm" onClick={() => setRecording(d)}>
                          {t('recordPayment')}
                        </Button>
                      ) : null}
                    </>
                  ) : theirs ? (
                    <span className="text-sm text-kajal-muted">
                      {t('waitingFor', { name: d.from.name })}
                    </span>
                  ) : null}
                  {mine && !isValidUpiId(upiId) ? (
                    <p className="basis-full text-sm text-kajal-muted">
                      {t('noUpiId', { name: d.to.name })}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <RecentPayments groupId={groupId} meId={meId} />
      <RecordPaymentSheet groupId={groupId} debt={recording} onClose={() => setRecording(null)} />
    </div>
  );
}

function RecentPayments({ groupId, meId }: { groupId: string; meId?: string }) {
  const t = useT();
  const settlements = useQuery(groupSettlementsQuery(groupId));
  const rows = settlements.data?.settlements ?? [];
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="recent-payments">
      <h3 id="recent-payments" className="font-display text-lg font-bold">
        {t('recentPayments')}
      </h3>
      <ul className="mt-1 divide-y divide-line">
        {rows.map((s) => (
          <li key={s.id} className="flex min-h-14 items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1 truncate">
              {t('paidTo', {
                from: s.fromUserId === meId ? t('you') : s.fromUser.name,
                to: s.toUserId === meId ? t('you') : s.toUser.name,
              })}
            </span>
            <Badge>{t(METHOD_LABEL[s.method])}</Badge>
            <span className="shrink-0 text-sm text-kajal-muted">
              {formatDate(s.settledAt ?? s.createdAt)}
            </span>
            <span className="shrink-0 font-display font-bold tabular">{formatINR(s.amount)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Bottom sheet: amount (prefilled with what is owed), method chips, optional note. */
export function RecordPaymentSheet({
  groupId,
  debt,
  onClose,
}: {
  groupId: string;
  debt: Debt | null;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Sheet
      open={debt !== null}
      onOpenChange={(open) => !open && onClose()}
      title={t('recordPayment')}
      description={debt ? t('recordPaymentBody', { name: debt.to.name }) : undefined}
      closeLabel={t('close')}
    >
      {debt ? <RecordPaymentForm groupId={groupId} debt={debt} onDone={onClose} /> : null}
    </Sheet>
  );
}

export function RecordPaymentForm({
  groupId,
  debt,
  onDone,
}: {
  groupId: string;
  debt: Debt;
  onDone: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState(String(debt.amount));
  const [method, setMethod] = useState<SettleMethod>(isValidUpiId(debt.to.upiId) ? 'upi' : 'cash');
  const [notes, setNotes] = useState('');
  const [touched, setTouched] = useState(false);

  const parsed = parseSettleAmount(amount, debt.amount);
  const error = touched && !parsed.ok ? parsed.error : undefined;

  const record = useMutation({
    mutationFn: (value: number) =>
      apiFetch('/api/settlements', {
        method: 'POST',
        body: JSON.stringify({
          groupId,
          toUserId: debt.to.userId,
          amount: value,
          method,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        }),
      }),
    onSuccess: async () => {
      toast.success(t('paymentRecorded'));
      await queryClient.invalidateQueries({ queryKey: ['groups', groupId] });
      await queryClient.invalidateQueries({ queryKey: ['balances'] });
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (parsed.ok) record.mutate(parsed.amount);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field
        label={t('amountLabel')}
        htmlFor="settle-amount"
        error={error ? t(error, { max: formatINR(debt.amount) }) : undefined}
      >
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center font-display text-lg font-bold text-kajal-muted"
          >
            ₹
          </span>
          <Input
            id="settle-amount"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'settle-amount-error' : undefined}
            onChange={(e) => setAmount(e.target.value)}
            onBlur={() => setTouched(true)}
            className="pl-8 font-display text-2xl font-bold tabular"
          />
        </div>
      </Field>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium">{t('methodLabel')}</legend>
        <div className="flex flex-wrap gap-2">
          {SETTLE_METHODS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={method === m}
              onClick={() => setMethod(m)}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold',
                method === m
                  ? 'border-haldi bg-haldi text-on-haldi'
                  : 'border-line-strong bg-surface hover:bg-surface-sunk',
              )}
            >
              {method === m ? <Check aria-hidden="true" className="size-4" /> : null}
              {t(METHOD_LABEL[m])}
            </button>
          ))}
        </div>
      </fieldset>

      <Field label={t('notesLabel')} htmlFor="settle-notes">
        <Input
          id="settle-notes"
          maxLength={1000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>

      <Button type="submit" size="lg" disabled={record.isPending}>
        {record.isPending ? t('saving') : t('recordPayment')}
      </Button>
    </form>
  );
}
