import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 font-semibold whitespace-nowrap select-none transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        // Ink button: the default action on khadi.
        primary: 'bg-kajal text-khadi hover:bg-kajal/85',
        // Haldi: the add action and primary actions sitting on a sindura band.
        haldi: 'bg-haldi text-on-haldi hover:brightness-105 active:brightness-95',
        outline: 'border border-line-strong bg-surface text-kajal hover:bg-surface-sunk',
        ghost: 'text-kajal hover:bg-kajal/8',
        // Quiet action on a sindura band.
        band: 'bg-on-sindura/12 text-on-sindura hover:bg-on-sindura/20',
        link: 'text-kajal underline underline-offset-4 decoration-haldi decoration-2 hover:decoration-kajal',
      },
      size: {
        md: 'h-11 rounded-control px-4 text-base',
        lg: 'h-12 rounded-control px-5 text-base',
        sm: 'h-11 rounded-control px-3 text-sm', // still a 44px target
        icon: 'size-11 rounded-full',
        inline: 'h-auto p-0',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      className={cn(buttonVariants({ variant, size }), className)}
      type={asChild ? undefined : (type ?? 'button')}
      {...props}
    />
  );
}
