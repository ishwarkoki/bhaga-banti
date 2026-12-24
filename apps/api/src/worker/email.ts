export type EmailMessage = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
};

export type EmailConfig = {
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
};

export type EmailResult = { delivered: boolean; id?: string; error?: string };

const DEFAULT_FROM = 'Bhaga-Banti <onboarding@resend.dev>';

/**
 * Sends via Resend's HTTP API when RESEND_API_KEY is set; otherwise logs a
 * structured line (local dev, tests). Never throws: email is best-effort, so
 * callers should fire it with `c.executionCtx.waitUntil(sendEmail(...))`.
 */
export async function sendEmail(
  env: EmailConfig,
  message: EmailMessage,
  fetchImpl: typeof fetch = fetch,
): Promise<EmailResult> {
  const to = Array.isArray(message.to) ? message.to : [message.to];

  if (!env.RESEND_API_KEY) {
    console.log(
      JSON.stringify({
        level: 'info',
        msg: 'email (not sent: RESEND_API_KEY unset)',
        to,
        subject: message.subject,
      }),
    );
    return { delivered: false };
  }

  try {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM ?? DEFAULT_FROM,
        to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });
    if (!response.ok) {
      const error = `Resend responded ${response.status}: ${await response.text()}`;
      console.error(JSON.stringify({ level: 'error', msg: 'email failed', to, error }));
      return { delivered: false, error };
    }
    const body = (await response.json()) as { id?: string };
    return { delivered: true, id: body.id };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error(JSON.stringify({ level: 'error', msg: 'email failed', to, error }));
    return { delivered: false, error };
  }
}
