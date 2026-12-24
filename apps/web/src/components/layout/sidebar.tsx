import { isAvailable } from '@bhaga/shared/features';
import { Link } from '@tanstack/react-router';
import { Map as MapIcon, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react';
import { useT } from '@/i18n';
import { cn } from '@/lib/cn';
import { setPref, usePref } from '@/lib/prefs';
import { LogoMark } from '../logo';
import { useAddExpense } from './add-expense-context';
import { NAV_ITEMS } from './nav';

type SidebarState = 'auto' | 'expanded' | 'collapsed';

/**
 * Tablet/desktop navigation. "auto" = icon rail at md, full labels from lg; the toggle
 * pins it open or closed and is remembered.
 */
export function Sidebar() {
  const t = useT();
  const { openAddExpense } = useAddExpense();
  const state = usePref<SidebarState>('bb-sidebar', 'auto');

  const width =
    state === 'expanded' ? 'w-64' : state === 'collapsed' ? 'w-[4.75rem]' : 'w-[4.75rem] lg:w-64';
  const label =
    state === 'expanded' ? 'inline' : state === 'collapsed' ? 'sr-only' : 'sr-only lg:not-sr-only';
  const isOpenNow = state === 'expanded';

  const itemClass =
    'group flex min-h-tap items-center gap-3 rounded-control px-3 text-base font-medium text-kajal-muted hover:bg-kajal/6 hover:text-kajal';

  return (
    <aside
      data-testid="sidebar"
      data-state={state}
      className={cn(
        'sticky top-0 flex h-dvh shrink-0 flex-col border-r border-line bg-surface pl-safe transition-[width] duration-200',
        width,
      )}
    >
      <div className="flex h-16 items-center gap-2.5 px-4">
        <Link to="/groups" aria-label={t('appName')} className="inline-flex items-center gap-2.5">
          <LogoMark className="size-9" />
          <span className={cn('font-display text-xl font-extrabold tracking-tight', label)}>
            {t('appName')}
          </span>
        </Link>
      </div>

      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => openAddExpense()}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-control bg-haldi px-3 font-semibold text-on-haldi hover:brightness-105"
          aria-label={t('navAdd')}
        >
          <Plus aria-hidden="true" className="size-5 shrink-0" strokeWidth={2.5} />
          <span className={label}>{t('navAdd')}</span>
        </button>
      </div>

      <nav aria-label={t('navMain')} className="flex flex-1 flex-col gap-1 px-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          if (item.feature && !isAvailable(item.feature)) {
            return (
              <span
                key={item.id}
                role="link"
                aria-disabled="true"
                title={t('comingSoon')}
                className={cn(itemClass, 'cursor-not-allowed opacity-60 hover:bg-transparent')}
              >
                <Icon aria-hidden="true" className="size-5 shrink-0" />
                <span className={cn('flex-1', label)}>{t(item.label)}</span>
                <span
                  className={cn(
                    'rounded-full border border-dashed border-line-strong px-1.5 text-xs',
                    label,
                  )}
                >
                  {t('soon')}
                </span>
                <span className="sr-only">, {t('comingSoon')}</span>
              </span>
            );
          }
          return (
            <Link
              key={item.id}
              to={item.to}
              className={itemClass}
              activeProps={{
                className: 'bg-haldi/25 text-kajal font-semibold hover:bg-haldi/30',
                'aria-current': 'page',
              }}
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <span className={label}>{t(item.label)}</span>
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-col gap-1 border-t border-line px-3 py-3">
        <Link
          to="/roadmap"
          className={itemClass}
          activeProps={{ className: 'text-kajal font-semibold', 'aria-current': 'page' }}
        >
          <MapIcon aria-hidden="true" className="size-5 shrink-0" />
          <span className={label}>{t('navRoadmap')}</span>
        </Link>
        <button
          type="button"
          className={itemClass}
          aria-label={isOpenNow ? t('collapseSidebar') : t('expandSidebar')}
          aria-expanded={isOpenNow}
          onClick={() => setPref('bb-sidebar', isOpenNow ? 'collapsed' : 'expanded')}
        >
          {isOpenNow ? (
            <PanelLeftClose aria-hidden="true" className="size-5 shrink-0" />
          ) : (
            <PanelLeftOpen aria-hidden="true" className="size-5 shrink-0" />
          )}
          <span className={label}>{isOpenNow ? t('collapseSidebar') : t('expandSidebar')}</span>
        </button>
      </div>
    </aside>
  );
}
