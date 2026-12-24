import { useT } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { Button } from './ui/button';

/** Google sign-in, shown only when the deployment enables it (VITE_GOOGLE_AUTH=true). */
export function GoogleButton({ redirect }: { redirect: string }) {
  const t = useT();
  if (import.meta.env.VITE_GOOGLE_AUTH !== 'true') return null;
  return (
    <>
      <div className="flex items-center gap-3 text-sm text-kajal-muted">
        <span className="h-px flex-1 bg-line" />
        {t('or')}
        <span className="h-px flex-1 bg-line" />
      </div>
      <Button
        variant="outline"
        size="lg"
        onClick={() => authClient.signIn.social({ provider: 'google', callbackURL: redirect })}
      >
        {t('continueWithGoogle')}
      </Button>
    </>
  );
}
