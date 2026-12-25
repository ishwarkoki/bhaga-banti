import { X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Bottom sheet on phones, centred dialog from `sm` up. Radix Dialog handles focus trap,
 * Escape, scroll lock and aria wiring.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  closeLabel,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  closeLabel: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade-in fixed inset-0 z-50 bg-[#1d1712]/50" />
        <Dialog.Content
          className={cn(
            'fixed z-50 flex max-h-[92dvh] flex-col overflow-hidden bg-surface text-kajal shadow-[0_-8px_40px_rgb(0_0_0/0.25)] outline-none',
            'animate-sheet-up inset-x-0 bottom-0 rounded-t-sheet pb-safe',
            'sm:animate-fade-in sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[min(34rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-sheet sm:pb-0',
            className,
          )}
        >
          <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-kajal/20 sm:hidden" />
          <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-3 pb-1 sm:pt-5">
            <Dialog.Title className="font-display text-xl font-bold">{title}</Dialog.Title>
            <Dialog.Close
              className="-mr-2 inline-flex size-11 items-center justify-center rounded-full text-kajal-muted hover:bg-kajal/8 hover:text-kajal"
              aria-label={closeLabel}
            >
              <X className="size-5" />
            </Dialog.Close>
          </div>
          {description ? (
            <Dialog.Description className="px-5 text-sm text-kajal-muted">
              {description}
            </Dialog.Description>
          ) : (
            <Dialog.Description className="sr-only">{title}</Dialog.Description>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
