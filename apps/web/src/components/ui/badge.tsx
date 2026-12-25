import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
  {
    variants: {
      tone: {
        live: 'bg-owed-soft text-owed',
        beta: 'bg-haldi/25 text-kajal',
        planned: 'border border-dashed border-line-strong text-kajal-muted',
        neutral: 'bg-surface-sunk text-kajal-muted',
        band: 'bg-on-sindura/15 text-on-sindura',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export function Badge({
  className,
  tone,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
