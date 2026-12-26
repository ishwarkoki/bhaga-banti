import { PHONE_PATTERN } from '@bhaga/shared/validators';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { useT } from '@/i18n';
import { useUpdateProfile } from '@/lib/mutations';
import type { Me } from '@/lib/queries';
import { isValidUpiId } from '@/lib/upi';

const FALLBACK_ZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'UTC'];

/** Asia/Kolkata first (home turf), then every IANA zone the runtime knows. */
export function timezoneOptions(current: string): string[] {
  let all: string[] = FALLBACK_ZONES;
  try {
    all = Intl.supportedValuesOf('timeZone');
  } catch {
    /* older runtime: fall back to the short list */
  }
  return [...new Set(['Asia/Kolkata', current, ...all])];
}

type Errors = Partial<Record<'name' | 'phone' | 'upiId', string>>;

/** Editable profile: name, phone, UPI ID and time zone. Language lives next to the theme. */
export function ProfileForm({ user }: { user: Me }) {
  const t = useT();
  const update = useUpdateProfile();
  const initial = {
    name: user.name,
    phone: user.phone ?? '',
    upiId: user.upiId ?? '',
    timezone: user.timezone ?? 'Asia/Kolkata',
  };
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const dirty = (Object.keys(initial) as (keyof typeof initial)[]).some(
    (k) => values[k].trim() !== initial[k],
  );

  function validate(): Errors {
    const next: Errors = {};
    if (!values.name.trim()) next.name = t('nameRequired');
    if (values.phone.trim() && !PHONE_PATTERN.test(values.phone.trim()))
      next.phone = t('phoneInvalid');
    if (values.upiId.trim() && !isValidUpiId(values.upiId)) next.upiId = t('upiInvalid');
    return next;
  }

  const set = (key: keyof typeof initial) => (value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key as keyof Errors]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    update.mutate({
      name: values.name.trim(),
      phone: values.phone.trim() || null,
      upiId: values.upiId.trim() || null,
      timezone: values.timezone,
    });
  }

  const describedBy = (id: string, error?: string) => (error ? `${id}-error` : `${id}-hint`);

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field label={t('email')} htmlFor="profile-email">
        <Input id="profile-email" value={user.email} readOnly disabled />
      </Field>
      <Field label={t('name')} htmlFor="profile-name" error={errors.name}>
        <Input
          id="profile-name"
          value={values.name}
          autoComplete="name"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? 'profile-name-error' : undefined}
          onChange={(e) => set('name')(e.target.value)}
        />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('upiId')} htmlFor="profile-upi" error={errors.upiId} hint={t('upiHint')}>
          <Input
            id="profile-upi"
            value={values.upiId}
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="asha@okhdfc"
            aria-invalid={Boolean(errors.upiId)}
            aria-describedby={describedBy('profile-upi', errors.upiId)}
            onChange={(e) => set('upiId')(e.target.value)}
            onBlur={() => setErrors((e) => ({ ...e, upiId: validate().upiId }))}
          />
        </Field>
        <Field
          label={t('phone')}
          htmlFor="profile-phone"
          error={errors.phone}
          hint={t('phoneHint')}
        >
          <Input
            id="profile-phone"
            value={values.phone}
            type="tel"
            autoComplete="tel"
            placeholder="+91 98765 43210"
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={describedBy('profile-phone', errors.phone)}
            onChange={(e) => set('phone')(e.target.value)}
          />
        </Field>
      </div>
      <Field label={t('timezone')} htmlFor="profile-tz" hint={t('timezoneHint')}>
        <select
          id="profile-tz"
          value={values.timezone}
          aria-describedby="profile-tz-hint"
          onChange={(e) => set('timezone')(e.target.value)}
          className="h-12 w-full min-w-0 rounded-control border border-line-strong bg-surface px-3.5 text-base text-kajal focus-visible:border-kajal focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-haldi/60"
        >
          {timezoneOptions(initial.timezone).map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </Field>
      <div>
        <Button type="submit" disabled={!dirty || update.isPending}>
          {update.isPending ? t('saving') : t('saveChanges')}
        </Button>
      </div>
    </form>
  );
}
