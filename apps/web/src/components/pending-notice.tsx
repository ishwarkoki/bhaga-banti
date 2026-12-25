import { Hourglass } from 'lucide-react';
import { useT } from '@/i18n';

/** Shown when an endpoint has not been ported to the new API yet (404). */
export function PendingNotice() {
  const t = useT();
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-panel border border-dashed border-line-strong px-4 py-4 text-kajal-muted"
    >
      <Hourglass aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <p>{t('apiPending')}</p>
    </div>
  );
}
