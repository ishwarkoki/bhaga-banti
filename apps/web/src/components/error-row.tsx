import { useT } from '@/i18n';
import { Button } from './ui/button';

/** Inline load error for a section, with retry. */
export function ErrorRow({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="flex flex-col items-start gap-3 py-8">
      <p className="text-kajal-muted">
        {message}. {t('errorBody')}
      </p>
      <Button variant="outline" onClick={onRetry}>
        {t('tryAgain')}
      </Button>
    </div>
  );
}
