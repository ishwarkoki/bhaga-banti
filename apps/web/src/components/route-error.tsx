import { useQueryErrorResetBoundary } from '@tanstack/react-query';
import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { RotateCcw, WifiOff } from 'lucide-react';
import { useEffect } from 'react';
import { useT } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { Page } from './band';
import { Button } from './ui/button';

/** Per-route error boundary with retry (resets the query cache and reloads the route). */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const t = useT();
  const router = useRouter();
  const queryReset = useQueryErrorResetBoundary();

  useEffect(() => {
    queryReset.reset();
  }, [queryReset]);

  return (
    <Page>
      <div role="alert" className="flex flex-col items-start gap-3 py-12">
        <span className="inline-flex size-12 items-center justify-center rounded-full bg-owe-soft text-owe">
          <WifiOff aria-hidden="true" className="size-6" />
        </span>
        <h2 className="font-display text-2xl font-bold">{t('errorTitle')}</h2>
        <p className="max-w-[52ch] text-kajal-muted">
          {errorMessage(error)}. {t('errorBody')}
        </p>
        <Button
          className="mt-2"
          onClick={() => {
            reset();
            void router.invalidate();
          }}
        >
          <RotateCcw aria-hidden="true" />
          {t('tryAgain')}
        </Button>
      </div>
    </Page>
  );
}
