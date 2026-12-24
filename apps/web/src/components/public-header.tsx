import { Link } from '@tanstack/react-router';
import { useT } from '@/i18n';
import { Wordmark } from './logo';
import { Button } from './ui/button';

/** Header for signed-out pages, sitting on the sindura field. */
export function PublicHeader({ showAuth = true }: { showAuth?: boolean }) {
  const t = useT();
  return (
    <header className="pt-safe">
      <div className="mx-auto flex h-16 w-full max-w-content items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link to="/" aria-label={t('appName')} className="min-w-0 text-on-sindura">
          <Wordmark label={t('appName')} />
        </Link>
        {showAuth ? (
          <nav className="flex shrink-0 items-center gap-1 sm:gap-2" aria-label={t('navMain')}>
            <Button asChild variant="band" size="sm">
              <Link to="/sign-in">{t('signIn')}</Link>
            </Button>
            <Button asChild variant="haldi" size="sm" className="hidden sm:inline-flex">
              <Link to="/sign-up">{t('signUp')}</Link>
            </Button>
          </nav>
        ) : null}
      </div>
    </header>
  );
}
