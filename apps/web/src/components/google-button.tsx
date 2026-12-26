import { useT } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { Button } from './ui/button';

/** Google's multicolour "G", per the Google sign-in branding guidelines. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.52 12.273c0-.851-.076-1.67-.218-2.455H12v4.642h6.458a5.52 5.52 0 0 1-2.394 3.622v3.007h3.871c2.266-2.086 3.585-5.16 3.585-8.816Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.956-1.075 7.942-2.911l-3.87-3.007c-1.074.72-2.445 1.144-4.072 1.144-3.132 0-5.786-2.115-6.733-4.957H1.264v3.092A11.997 11.997 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.267 14.27A7.2 7.2 0 0 1 4.89 12c0-.788.136-1.553.377-2.27V6.638H1.264A11.994 11.994 0 0 0 0 12c0 1.936.464 3.77 1.264 5.362l4.003-3.092Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.773c1.762 0 3.345.606 4.59 1.796l3.444-3.444C17.95 1.19 15.235 0 12 0 7.31 0 3.253 2.69 1.264 6.638l4.003 3.092C6.214 6.89 8.868 4.773 12 4.773Z"
      />
    </svg>
  );
}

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
        <GoogleMark />
        {t('continueWithGoogle')}
      </Button>
    </>
  );
}
