import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * The sindura band: a flat brand field that reaches the screen edges, finished with the
 * Pattachitra border. Page titles and balance heroes live in it. Content is constrained
 * to the 1240px column while the colour stays full-bleed.
 */
export function Band({
  children,
  className,
  innerClassName,
}: {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
}) {
  return (
    <div className={cn('bg-sindura text-on-sindura', className)}>
      <div
        className={cn(
          'mx-auto w-full max-w-content px-4 pt-4 pb-6 sm:px-6 lg:px-8',
          innerClassName,
        )}
      >
        {children}
      </div>
      <div className="patta-border" aria-hidden="true" />
    </div>
  );
}

/** Page container below the band. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('mx-auto w-full max-w-content px-4 pt-4 pb-8 sm:px-6 lg:px-8', className)}>
      {children}
    </div>
  );
}

export function BandTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-end justify-between gap-3 pt-2">
      <h1 className="min-w-0 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
        {children}
      </h1>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}
