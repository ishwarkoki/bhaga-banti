export type InviteProblem = 'expired' | 'revoked' | 'used' | 'alreadyMember' | 'invalid';

/**
 * Classifies an invite API error message (`"English / Odia"`, see ERROR_MESSAGES in
 * @bhaga/shared/constants) into a screen state.
 */
export function inviteProblem(message: string): InviteProblem {
  const m = message.toLowerCase();
  if (m.includes('expired')) return 'expired';
  if (m.includes('revoked')) return 'revoked';
  if (m.includes('already used')) return 'used';
  if (m.includes('already a member')) return 'alreadyMember';
  return 'invalid';
}

/** Share the link with the Web Share API, falling back to the clipboard. */
export async function shareOrCopy(
  link: string,
  title: string,
): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url: link });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      // Fall through to copy when sharing is refused for another reason.
    }
  }
  return (await copyText(link)) ? 'copied' : 'failed';
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
