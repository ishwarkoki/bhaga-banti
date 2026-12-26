import { createFileRoute, Link } from '@tanstack/react-router';
import { useId, useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { useT } from '@/i18n';
import { authClient } from '@/lib/auth-client';

export const Route = createFileRoute('/forgot-password')({
  component: ForgotPassword,
});

const linkClass =
  'font-semibold text-kajal underline decoration-haldi decoration-2 underline-offset-4';

function ForgotPassword() {
  const t = useT();
  const ids = useId();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(undefined);
    const { error: authError } = await authClient.requestPasswordReset({
      email: String(form.get('email') ?? '').trim(),
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setPending(false);
    // The API answers the same for unknown emails, so success is always neutral. Only
    // transport or rate-limit failures surface here.
    if (authError) {
      setError(authError.message ?? t('errorBody'));
      return;
    }
    setSent(true);
  }

  return (
    <AuthLayout
      title={t('forgotTitle')}
      lead={t('forgotLead')}
      footer={
        <Link to="/sign-in" className={linkClass}>
          {t('backToSignIn')}
        </Link>
      }
    >
      {sent ? (
        <p role="status" className="rounded-control bg-surface px-4 py-3 text-base text-kajal">
          {t('resetLinkSent')}
        </p>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <Field label={t('email')} htmlFor={`${ids}-email`}>
            <Input
              id={`${ids}-email`}
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
            />
          </Field>
          {error ? (
            <p role="alert" className="rounded-control bg-owe-soft px-3 py-2 text-sm text-owe">
              {error}
            </p>
          ) : null}
          <Button type="submit" size="lg" disabled={pending} className="mt-2">
            {pending ? t('sendingLink') : t('sendResetLink')}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
