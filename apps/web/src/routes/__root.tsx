import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, Link, Outlet } from '@tanstack/react-router';
import { Compass } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { Toaster } from 'sonner';
import { Page } from '@/components/band';
import { EmptyState } from '@/components/empty-state';
import { RouteError } from '@/components/route-error';
import { Button } from '@/components/ui/button';
import { useI18n, useT } from '@/i18n';
import { useTheme } from '@/lib/theme';

export type RouterContext = { queryClient: QueryClient };

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Root,
  errorComponent: RouteError,
  notFoundComponent: NotFound,
});

function useOnline() {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('online', cb);
      window.addEventListener('offline', cb);
      return () => {
        window.removeEventListener('online', cb);
        window.removeEventListener('offline', cb);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

function Root() {
  const { choice } = useTheme();
  const { t } = useI18n();
  const online = useOnline();
  const dark =
    choice === 'dark' ||
    (choice === 'system' &&
      typeof matchMedia !== 'undefined' &&
      matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <>
      {online ? null : (
        <div
          role="status"
          className="fixed inset-x-0 top-0 z-[60] bg-kajal px-4 py-2 pt-safe text-center text-sm text-khadi"
        >
          {t('offline')}
        </div>
      )}
      <Outlet />
      <Toaster
        position="top-center"
        theme={dark ? 'dark' : 'light'}
        toastOptions={{
          classNames: {
            toast:
              '!rounded-control !border-line !bg-surface !text-kajal !font-sans !text-base !shadow-lg',
          },
        }}
      />
    </>
  );
}

function NotFound() {
  const t = useT();
  return (
    <Page>
      <EmptyState
        icon={Compass}
        title={t('notFoundTitle')}
        body={t('notFoundBody')}
        action={
          <Button asChild>
            <Link to="/groups">{t('goToGroups')}</Link>
          </Button>
        }
      />
    </Page>
  );
}
