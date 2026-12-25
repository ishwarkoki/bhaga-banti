import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useT } from '@/i18n';
import { useMediaQuery } from '@/lib/media';
import { LogoMark } from '../logo';
import { AddExpenseContext } from './add-expense-context';
import { BottomTabBar } from './bottom-tab-bar';
import { Sidebar } from './sidebar';

// The sheet (form, split maths) loads on first open, keeping it out of the first route.
const AddExpenseSheet = lazy(() => import('../add-expense-sheet'));

export const DESKTOP_QUERY = '(min-width: 768px)';

/** Signed-in layout: sidebar from md, bottom tab bar below; one add-expense sheet. */
export function AppShell({ children }: { children: ReactNode }) {
  const t = useT();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [sheet, setSheet] = useState<{ open: boolean; groupId?: string; loaded: boolean }>({
    open: false,
    loaded: false,
  });
  const controls = useMemo(
    () => ({
      openAddExpense: (groupId?: string) => setSheet({ open: true, groupId, loaded: true }),
    }),
    [],
  );

  return (
    <AddExpenseContext.Provider value={controls}>
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-haldi px-4 py-3 font-semibold text-on-haldi focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t('skipToContent')}
      </a>
      <div className="flex min-h-dvh">
        {isDesktop ? <Sidebar /> : null}
        <div className="flex min-w-0 flex-1 flex-col">
          {isDesktop ? null : (
            <header className="bg-sindura pt-safe pl-safe pr-safe text-on-sindura">
              <div className="flex h-14 items-center px-4">
                <Link
                  to="/groups"
                  className="inline-flex items-center gap-2"
                  aria-label={t('appName')}
                >
                  <LogoMark className="size-7" />
                  <span className="font-display text-lg font-extrabold tracking-tight">
                    {t('appName')}
                  </span>
                </Link>
              </div>
            </header>
          )}
          <main
            id="main"
            tabIndex={-1}
            className="flex-1 pb-[calc(var(--spacing-tabbar)+env(safe-area-inset-bottom)+1rem)] outline-none md:pb-0"
          >
            {children}
          </main>
        </div>
        {isDesktop ? null : <BottomTabBar />}
      </div>
      {sheet.loaded ? (
        <Suspense fallback={null}>
          <AddExpenseSheet
            open={sheet.open}
            initialGroupId={sheet.groupId}
            onOpenChange={(open) => setSheet((prev) => ({ ...prev, open }))}
          />
        </Suspense>
      ) : null}
    </AddExpenseContext.Provider>
  );
}
