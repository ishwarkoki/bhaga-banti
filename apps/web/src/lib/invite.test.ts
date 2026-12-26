import { afterEach, describe, expect, it, vi } from 'vitest';
import { inviteProblem, shareOrCopy } from './invite';

describe('inviteProblem', () => {
  it.each([
    ['Invite link has expired / ଆମନ୍ତ୍ରଣ ଲିଙ୍କ୍ ମିଆଦି ପାରିଯାଇଛି', 'expired'],
    ['Invite has been revoked / x', 'revoked'],
    ['Invite already used / x', 'used'],
    ['User is already a member / x', 'alreadyMember'],
    ['Invalid invite link / x', 'invalid'],
    ['Request failed (500)', 'invalid'],
  ])('%s -> %s', (message, expected) => {
    expect(inviteProblem(message)).toBe(expected);
  });
});

describe('shareOrCopy', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses the Web Share API when present', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    expect(await shareOrCopy('https://x/invite/t', 'Puri')).toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: 'Puri', url: 'https://x/invite/t' });
  });

  it('reports a dismissed share sheet as cancelled, not copied', async () => {
    vi.stubGlobal('navigator', {
      share: vi.fn().mockRejectedValue(new DOMException('no', 'AbortError')),
    });
    expect(await shareOrCopy('l', 't')).toBe('cancelled');
  });

  it('falls back to the clipboard without Web Share', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await shareOrCopy('link', 't')).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('link');
  });

  it('reports failure when neither works', async () => {
    vi.stubGlobal('navigator', {});
    expect(await shareOrCopy('link', 't')).toBe('failed');
  });
});
