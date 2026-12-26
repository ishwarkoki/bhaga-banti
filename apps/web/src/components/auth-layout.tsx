import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useT } from '@/i18n';
import { Wordmark } from './logo';

/**
 * Sign-in/up frame. Phone: sindura band with the title, form below on khadi.
 * Desktop: sindura column on the left, form on the right.
 */
export function AuthLayout({
  title,
  lead,
  children,
  footer,
}: {
  title: string;
  lead: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  const t = useT();
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <div className="relative flex shrink-0 flex-col bg-sindura text-on-sindura md:w-[42%] md:max-w-xl">
        <div className="flex flex-1 flex-col pt-safe">
          <div className="flex flex-1 flex-col gap-8 px-4 pt-4 pb-8 sm:px-8 md:justify-between md:py-10">
            <Link to="/" className="inline-flex self-start" aria-label={t('appName')}>
              <Wordmark label={t('appName')} />
            </Link>
            <div className="flex flex-col gap-3">
              <h1 className="font-display text-4xl leading-[1.05] font-extrabold tracking-tight md:text-5xl">
                {title}
              </h1>
              <p className="max-w-[36ch] text-lg text-on-sindura-muted">{lead}</p>
            </div>
            <div className="hidden md:block" />
          </div>
        </div>
        <div className="patta-border" aria-hidden="true" />
      </div>
      <main className="flex flex-1 items-start justify-center px-4 py-8 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-8 md:items-center md:py-12">
        <div className="flex w-full max-w-sm flex-col gap-6">
          {children}
          <div className="text-center text-kajal-muted">
            <div>{footer}</div>
            <p className="mt-3 text-sm">
              {t('legalAgreeStart')}
              <a
                href="/terms.html"
                className="font-semibold text-kajal underline decoration-haldi decoration-2 underline-offset-4"
              >
                {t('legalTerms')}
              </a>
              {t('legalAnd')}
              <a
                href="/privacy.html"
                className="font-semibold text-kajal underline decoration-haldi decoration-2 underline-offset-4"
              >
                {t('legalPrivacy')}
              </a>
              {t('legalAgreeEnd')}
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
