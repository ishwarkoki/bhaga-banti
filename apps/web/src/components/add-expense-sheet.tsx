import { useT } from '@/i18n';
import { ExpenseForm } from './expense-form';
import { Sheet } from './ui/sheet';

/** Add-expense sheet. Opened from the tab bar, sidebar or a group (default export: lazy). */
export default function AddExpenseSheet({
  open,
  onOpenChange,
  initialGroupId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialGroupId?: string;
}) {
  const t = useT();
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('addExpense')} closeLabel={t('close')}>
      {open ? (
        <ExpenseForm
          key={initialGroupId ?? 'any'}
          initialGroupId={initialGroupId}
          onDone={() => onOpenChange(false)}
        />
      ) : null}
    </Sheet>
  );
}
