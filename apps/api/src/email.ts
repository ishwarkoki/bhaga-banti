export type EmailMessage = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
};

export type EmailConfig = {
  /** Cloudflare Email Service `send_email` binding (primary sender). */
  EMAIL?: SendEmail;
  /** Resend API key (fallback sender). */
  RESEND_API_KEY?: string;
  /** Sender, e.g. `Bhaga-Banti <noreply@example.com>`. Required for Cloudflare. */
  EMAIL_FROM?: string;
};

export type EmailProvider = 'cloudflare' | 'resend';

export type EmailResult = {
  delivered: boolean;
  provider?: EmailProvider;
  id?: string;
  error?: string;
};

/** Resend's shared test sender; only used when EMAIL_FROM is unset. */
const RESEND_DEFAULT_FROM = 'Bhaga-Banti <onboarding@resend.dev>';

/** Splits `Name <addr@x>` into Cloudflare's `{ name, email }`; a bare address passes through. */
export function parseSender(from: string): string | { name: string; email: string } {
  const match = /^\s*(.+?)\s*<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/.exec(from);
  if (!match) return from.trim();
  return { name: match[1]!.replace(/^"|"$/g, ''), email: match[2]! };
}

function logFailure(provider: EmailProvider, to: string[], error: string, code?: string) {
  console.error(JSON.stringify({ level: 'error', msg: 'email failed', provider, to, code, error }));
}

async function sendViaCloudflare(
  binding: SendEmail,
  from: string,
  to: string[],
  message: EmailMessage,
): Promise<EmailResult> {
  try {
    const result = await binding.send({
      from: parseSender(from),
      to,
      subject: message.subject,
      html: message.html,
      ...(message.text ? { text: message.text } : {}),
    });
    return { delivered: true, provider: 'cloudflare', id: result.messageId };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    const code = (err as { code?: unknown } | null)?.code;
    logFailure('cloudflare', to, error, typeof code === 'string' ? code : undefined);
    return { delivered: false, provider: 'cloudflare', error };
  }
}

async function sendViaResend(
  apiKey: string,
  from: string,
  to: string[],
  message: EmailMessage,
  fetchImpl: typeof fetch,
): Promise<EmailResult> {
  try {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });
    if (!response.ok) {
      const error = `Resend responded ${response.status}: ${await response.text()}`;
      logFailure('resend', to, error);
      return { delivered: false, provider: 'resend', error };
    }
    const body = (await response.json()) as { id?: string };
    return { delivered: true, provider: 'resend', id: body.id };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    logFailure('resend', to, error);
    return { delivered: false, provider: 'resend', error };
  }
}

/**
 * Sends through Cloudflare Email Service when the `EMAIL` binding and EMAIL_FROM are set.
 * If that is unavailable or fails (beta quota, Free-plan recipient restriction, unverified
 * domain...), falls back to Resend when RESEND_API_KEY is set. With neither, logs a
 * structured line (local dev, tests). Never throws: email is best-effort, so callers fire it
 * with `c.executionCtx.waitUntil(sendEmail(...))`.
 */
export async function sendEmail(
  env: EmailConfig,
  message: EmailMessage,
  fetchImpl: typeof fetch = fetch,
): Promise<EmailResult> {
  const to = Array.isArray(message.to) ? message.to : [message.to];
  let cloudflare: EmailResult | undefined;

  if (env.EMAIL && env.EMAIL_FROM) {
    cloudflare = await sendViaCloudflare(env.EMAIL, env.EMAIL_FROM, to, message);
    if (cloudflare.delivered) return cloudflare;
  }

  if (env.RESEND_API_KEY) {
    return sendViaResend(
      env.RESEND_API_KEY,
      env.EMAIL_FROM ?? RESEND_DEFAULT_FROM,
      to,
      message,
      fetchImpl,
    );
  }

  if (cloudflare) return cloudflare;

  console.log(
    JSON.stringify({
      level: 'info',
      msg: 'email (not sent: no EMAIL binding with EMAIL_FROM, and no RESEND_API_KEY)',
      to,
      subject: message.subject,
    }),
  );
  return { delivered: false };
}
