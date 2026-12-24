import { cn } from '@/lib/cn';

/** The mark: a coin split in two (bhaga = share), khadi and haldi on sindura. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" className={cn('size-8 shrink-0', className)}>
      <rect width="512" height="512" rx="112" fill="var(--c-sindura)" />
      <path d="M256 112a144 144 0 0 0 0 288z" fill="#F6F3EE" />
      <path d="M272 112a144 144 0 0 1 0 288z" fill="var(--c-haldi)" />
    </svg>
  );
}

export function Wordmark({ label, className }: { label: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="font-display text-xl font-extrabold tracking-tight">{label}</span>
    </span>
  );
}
