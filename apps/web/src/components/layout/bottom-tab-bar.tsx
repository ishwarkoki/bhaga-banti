import { isAvailable } from '@bhaga/shared/features';
import { Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useT } from '@/i18n';
import { cn } from '@/lib/cn';
import { useAddExpense } from './add-expense-context';
import { NAV_ITEMS, type NavItem } from './nav';

function TabItem({ item }: { item: NavItem }) {
  const t = useT();
  const Icon = item.icon;
  const available = !item.feature || isAvailable(item.feature);
  const base =
    'relative flex min-h-tap min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 pt-1.5 pb-1 text-xs font-medium';

  if (!available) {
    // Planned feature: not a link. Tapping explains instead of going nowhere.
    return (
      <button
        type="button"
        aria-disabled="true"
        aria-label={`${t(item.label)}, ${t('comingSoon')}`}
        onClick={() => toast(t(item.label), { description: t('comingSoon') })}
        className={cn(base, 'text-kajal-muted/70')}
      >
        <span className="inline-flex h-7 w-12 items-center justify-center rounded-full border border-dashed border-line-strong">
          <Icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
        </span>
        <span className="max-w-full truncate">{t(item.label)}</span>
      </button>
    );
  }

  return (
    <Link
      to={item.to}
      className={cn(base, 'text-kajal-muted')}
      activeProps={{ className: 'text-kajal', 'aria-current': 'page' }}
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'inline-flex h-7 w-12 items-center justify-center rounded-full transition-colors',
              isActive && 'bg-haldi/30',
            )}
          >
            <Icon aria-hidden="true" className="size-6" strokeWidth={isActive ? 2.25 : 1.75} />
          </span>
          <span className={cn('max-w-full truncate', isActive && 'font-semibold')}>
            {t(item.label)}
          </span>
        </>
      )}
    </Link>
  );
}

/** Phone navigation: four destinations around a raised add button in thumb reach. */
export function BottomTabBar() {
  const t = useT();
  const { openAddExpense } = useAddExpense();
  const [first, second, third, fourth] = NAV_ITEMS;

  return (
    <nav
      aria-label={t('navMain')}
      data-testid="bottom-tab-bar"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-safe pl-safe pr-safe backdrop-blur supports-[backdrop-filter]:bg-surface/85"
    >
      <div className="mx-auto flex h-tabbar max-w-lg items-stretch">
        {first && <TabItem item={first} />}
        {second && <TabItem item={second} />}
        <div className="flex flex-1 items-start justify-center">
          <button
            type="button"
            onClick={() => openAddExpense()}
            aria-label={t('navAdd')}
            className="-mt-5 inline-flex size-15 items-center justify-center rounded-full bg-haldi text-on-haldi shadow-[0_6px_16px_rgb(194_54_31/0.35)] ring-4 ring-khadi transition-transform active:scale-95"
          >
            <Plus aria-hidden="true" className="size-7" strokeWidth={2.5} />
          </button>
        </div>
        {third && <TabItem item={third} />}
        {fourth && <TabItem item={fourth} />}
      </div>
    </nav>
  );
}
