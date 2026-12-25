import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/auth-layout';
import { GoogleButton } from '@/components/google-button';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { useT } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { safeRedirect, sessionQuery } from '@/lib/session';

type Search = { redirect?: string };

export const Route = createFileRoute('/sign-up')({
  validateSearch: (search: Record<string, unknown>): Search => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  beforeLoad: async ({ context, search }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery).catch(() => null);
    if (session) throw redirect({ to: safeRedirect(search.redirect) });
  },
  component: SignUp,
});

function SignUp() {
  const t = useT();
  const ids = useId();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    if (password.length < 8) {
      setError(t('passwordHint'));
      return;
    }
    setPending(true);
    setError(undefined);
    const { error: authError } = await authClient.signUp.email({
      name: String(form.get('name') ?? '').trim(),
      email: String(form.get('email') ?? '').trim(),
      password,
    });
    setPending(false);
    if (authError) {
      setError(authError.message ?? t('errorBody'));
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ['session'] });
    toast.success(t('accountCreated'));
    await navigate({ to: safeRedirect(search.redirect) });
  }

  return (
    <AuthLayout
      title={t('signUpTitle')}
      lead={t('signUpLead')}
      footer={
        <>
          {t('haveAccount')}{' '}
          <Link
            to="/sign-in"
            search={{ redirect: search.redirect }}
            className="font-semibold text-kajal underline decoration-haldi decoration-2 underline-offset-4"
          >
            {t('signIn')}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label={t('name')} htmlFor={`${ids}-name`}>
          <Input id={`${ids}-name`} name="name" autoComplete="name" required maxLength={255} />
        </Field>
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
        <Field label={t('password')} htmlFor={`${ids}-password`} hint={t('passwordHint')}>
          <Input
            id={`${ids}-password`}
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            aria-describedby={`${ids}-password-hint`}
          />
        </Field>
        {error ? (
          <p role="alert" className="rounded-control bg-owe-soft px-3 py-2 text-sm text-owe">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" disabled={pending} className="mt-2">
          {pending ? t('creatingAccount') : t('signUp')}
        </Button>
      </form>
      <GoogleButton redirect={safeRedirect(search.redirect)} />
    </AuthLayout>
  );
}
