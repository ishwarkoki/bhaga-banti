import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Empty state: what is missing, and the one action that fills it. */
export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 py-10 sm:items-center sm:py-16 sm:text-center">
      <span className="inline-flex size-12 items-center justify-center rounded-full bg-haldi/25 text-kajal">
        <Icon aria-hidden="true" className="size-6" />
      </span>
      <h2 className="font-display text-xl font-bold">{title}</h2>
      <p className="max-w-[46ch] text-kajal-muted">{body}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
