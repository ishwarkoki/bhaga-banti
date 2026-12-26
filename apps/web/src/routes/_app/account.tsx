import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { LogOut, Map as MapIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar } from '@/components/avatar';
import { Band, Page } from '@/components/band';
import { ProfileForm } from '@/components/profile-form';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { LOCALES, useI18n, type Locale, type MessageKey } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { cn } from '@/lib/cn';
import { useUpdateProfile } from '@/lib/mutations';
import { meQuery } from '@/lib/queries';
import { sessionQuery } from '@/lib/session';
import { useTheme, type ThemeChoice } from '@/lib/theme';

export const Route = createFileRoute('/_app/account')({
  loader: ({ context }) => void context.queryClient.prefetchQuery(meQuery),
  component: Account,
});

const THEMES: { id: ThemeChoice; label: MessageKey }[] = [
  { id: 'system', label: 'themeSystem' },
  { id: 'light', label: 'themeLight' },
  { id: 'dark', label: 'themeDark' },
];

function Account() {
  const { t, locale, setLocale } = useI18n();
  const theme = useTheme();
  const session = useQuery(sessionQuery);
  const me = useQuery(meQuery);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const user = me.data ?? session.data?.user;
  const update = useUpdateProfile({ silent: true });

  /** Local pref first so the UI flips at once; the server copy follows, reverting on error. */
  function changeLanguage(next: Locale) {
    const previous = locale;
    setLocale(next);
    update.mutate({ preferredLanguage: next }, { onError: () => setLocale(previous) });
  }

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
    toast(t('signedOut'));
    await navigate({ to: '/' });
  }

  return (
    <>
      <Band innerClassName="pb-7">
        <div className="flex min-w-0 items-center gap-4 pt-2">
          {user ? (
            <Avatar
              name={user.name}
              image={user.image}
              size="lg"
              className="ring-2 ring-on-sindura/30"
            />
          ) : (
            <Skeleton className="size-14 rounded-full bg-on-sindura/20" />
          )}
          <div className="min-w-0">
            <h1 className="truncate font-display text-3xl font-extrabold tracking-tight">
              {user?.name ?? t('accountTitle')}
            </h1>
            <p className="truncate text-on-sindura-muted">{user?.email}</p>
          </div>
        </div>
      </Band>
      <Page className="flex max-w-3xl flex-col gap-10 lg:mx-0 lg:max-w-3xl">
        <section aria-labelledby="prefs" className="flex flex-col gap-5">
          <h2 id="prefs" className="text-xl font-bold">
            {t('preferences')}
          </h2>
          <Segmented
            label={t('language')}
            value={locale}
            options={LOCALES.map((l) => ({ id: l.id, label: l.label }))}
            onChange={(id) => changeLanguage(id as Locale)}
          />
          <Segmented
            label={t('theme')}
            value={theme.choice}
            options={THEMES.map((o) => ({ id: o.id, label: t(o.label) }))}
            onChange={(id) => theme.setChoice(id as ThemeChoice)}
          />
        </section>

        <section aria-labelledby="profile" className="flex flex-col gap-4">
          <h2 id="profile" className="text-xl font-bold">
            {t('profile')}
          </h2>
          {me.data ? (
            <ProfileForm key={me.data.id + me.data.name} user={me.data} />
          ) : (
            <Skeleton className="h-72 w-full" />
          )}
        </section>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="outline">
            <Link to="/roadmap">
              <MapIcon aria-hidden="true" />
              {t('navRoadmap')}
            </Link>
          </Button>
          <Button variant="ghost" onClick={() => void signOut()}>
            <LogOut aria-hidden="true" />
            {t('signOut')}
          </Button>
        </div>
      </Page>
    </>
  );
}

function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <span id={`seg-${label}`} className="font-medium">
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={`seg-${label}`}
        className="inline-flex rounded-control bg-surface-sunk p-1"
      >
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={value === option.id}
            onClick={() => onChange(option.id)}
            className={cn(
              'min-h-tap min-w-0 flex-1 rounded-[0.5rem] px-4 text-sm font-medium text-kajal-muted sm:flex-none',
              value === option.id && 'bg-surface font-semibold text-kajal shadow-sm',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
