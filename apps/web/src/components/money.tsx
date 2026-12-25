import { ArrowDownLeft, ArrowUpRight, Check } from 'lucide-react';
import { useT } from '@/i18n';
import { cn } from '@/lib/cn';
import { directionOf, formatINRAbs } from '@/lib/format';

/**
 * A net balance, never colour alone: sign + arrow icon + words + colour.
 * Positive = you get money back (teal), negative = you owe (ochre), zero = settled.
 */
export function NetAmount({
  net,
  size = 'md',
  showLabel = true,
  onBand = false,
  className,
}: {
  net: number;
  size?: 'sm' | 'md' | 'lg' | 'hero';
  showLabel?: boolean;
  onBand?: boolean;
  className?: string;
}) {
  const t = useT();
  const direction = directionOf(net);
  const label =
    direction === 'owed' ? t('youGetBack') : direction === 'owe' ? t('youOwe') : t('settledUp');
  const Icon = direction === 'owed' ? ArrowDownLeft : direction === 'owe' ? ArrowUpRight : Check;
  const sign = direction === 'owed' ? '+' : direction === 'owe' ? '−' : '';
  const tone = onBand
    ? 'text-on-sindura'
    : direction === 'owed'
      ? 'text-owed'
      : direction === 'owe'
        ? 'text-owe'
        : 'text-kajal-muted';

  const figure = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-2xl',
    hero: 'text-4xl sm:text-5xl',
  }[size];

  return (
    <span className={cn('inline-flex min-w-0 flex-col', size === 'sm' && 'items-end', className)}>
      {showLabel ? (
        <span
          className={cn(
            'inline-flex items-center gap-1 text-xs font-semibold',
            onBand ? 'text-on-sindura-muted' : tone,
          )}
        >
          <Icon aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
          {label}
        </span>
      ) : (
        <span className="sr-only">{label}</span>
      )}
      <span
        className={cn('font-display font-bold tabular leading-[1.05] tracking-tight', figure, tone)}
      >
        {direction === 'settled' ? formatINRAbs(0) : `${sign}${formatINRAbs(net)}`}
      </span>
    </span>
  );
}

/** Small inline direction chip: "+₹1,200" with arrow, for list rows. */
export function DirectionChip({ net }: { net: number }) {
  const t = useT();
  const direction = directionOf(net);
  if (direction === 'settled') {
    return <span className="text-sm text-kajal-muted">{t('settledUp')}</span>;
  }
  const Icon = direction === 'owed' ? ArrowDownLeft : ArrowUpRight;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm font-semibold tabular',
        direction === 'owed' ? 'bg-owed-soft text-owed' : 'bg-owe-soft text-owe',
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
      <span className="sr-only">{direction === 'owed' ? t('youGetBack') : t('youOwe')}</span>
      {direction === 'owed' ? '+' : '−'}
      {formatINRAbs(net)}
    </span>
  );
}
