import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/auth-layout';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { useT } from '@/i18n';
import { authClient } from '@/lib/auth-client';

type Search = { token?: string };

export const Route = createFileRoute('/reset-password')({
  validateSearch: (search: Record<string, unknown>): Search => ({
    token: typeof search.token === 'string' && search.token ? search.token : undefined,
  }),
  component: ResetPassword,
});

const linkClass =
  'font-semibold text-kajal underline decoration-haldi decoration-2 underline-offset-4';

function ResetPassword() {
  const t = useT();
  const ids = useId();
  const { token } = Route.useSearch();
  const navigate = useNavigate();
  const [error, setError] = useState<string>();
  const [linkInvalid, setLinkInvalid] = useState(!token);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    if (password.length < 8) {
      setError(t('passwordHint'));
      return;
    }
    if (password !== String(form.get('confirm') ?? '')) {
      setError(t('passwordsDontMatch'));
      return;
    }
    setPending(true);
    setError(undefined);
    const { error: authError } = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (authError) {
      // An expired, used or unknown token is a 400; anything else is a transport problem.
      if (authError.status === 400) setLinkInvalid(true);
      else setError(authError.message ?? t('errorBody'));
      return;
    }
    toast.success(t('passwordResetDone'));
    await navigate({ to: '/sign-in', search: { redirect: undefined } });
  }

  return (
    <AuthLayout
      title={t('resetTitle')}
      lead={t('resetLead')}
      footer={
        <Link to="/sign-in" search={{ redirect: undefined }} className={linkClass}>
          {t('backToSignIn')}
        </Link>
      }
    >
      {linkInvalid ? (
        <div className="flex flex-col gap-4">
          <p role="alert" className="rounded-control bg-owe-soft px-3 py-2 text-sm text-owe">
            {t('resetLinkInvalid')}
          </p>
          <Link to="/forgot-password" className={linkClass}>
            {t('requestNewLink')}
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <Field label={t('newPassword')} htmlFor={`${ids}-password`} hint={t('passwordHint')}>
            <Input
              id={`${ids}-password`}
              name="password"
              type="password"
              autoComplete="new-password"
              required
            />
          </Field>
          <Field label={t('confirmPassword')} htmlFor={`${ids}-confirm`}>
            <Input
              id={`${ids}-confirm`}
              name="confirm"
              type="password"
              autoComplete="new-password"
              required
            />
          </Field>
          {error ? (
            <p role="alert" className="rounded-control bg-owe-soft px-3 py-2 text-sm text-owe">
              {error}
            </p>
          ) : null}
          <Button type="submit" size="lg" disabled={pending} className="mt-2">
            {pending ? t('savingPassword') : t('setNewPassword')}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
