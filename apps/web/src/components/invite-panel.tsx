import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2, Share2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n';
import { apiFetch, errorMessage } from '@/lib/api';
import type { GroupInvite } from '@/lib/contracts';
import { formatDate } from '@/lib/format';
import { copyText, shareOrCopy } from '@/lib/invite';
import { groupInvitesQuery } from '@/lib/queries';

/**
 * Members tab, invite half: create a link (shared with the Web Share API, copy as the
 * fallback), see open links and revoke them. Admins only; the API enforces it too.
 */
export function InvitePanel({
  groupId,
  groupName,
  isAdmin,
}: {
  groupId: string;
  groupName?: string;
  isAdmin: boolean;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const invites = useQuery({ ...groupInvitesQuery(groupId), enabled: isAdmin });

  const announce = async (link: string) => {
    const outcome = await shareOrCopy(link, groupName ?? t('appName'));
    if (outcome === 'copied') toast.success(t('linkCopied'));
    else if (outcome === 'shared') toast.success(t('inviteLinkReady'));
    else if (outcome === 'failed') toast(link);
  };

  const create = useMutation({
    mutationFn: () =>
      apiFetch<{ invite: GroupInvite }>(`/api/groups/${groupId}/invites`, {
        method: 'POST',
        body: '{}',
      }),
    onSuccess: async ({ invite }) => {
      await queryClient.invalidateQueries({ queryKey: groupInvitesQuery(groupId).queryKey });
      await announce(invite.inviteLink);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const revoke = useMutation({
    mutationFn: (inviteId: string) => apiFetch(`/api/invites/${inviteId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('inviteRevoked'));
      await queryClient.invalidateQueries({ queryKey: groupInvitesQuery(groupId).queryKey });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (!isAdmin) {
    return <p className="mt-4 text-sm text-kajal-muted">{t('inviteAdminOnly')}</p>;
  }

  const open = invites.data ?? [];

  return (
    <section aria-labelledby="open-invites" className="mt-6 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h3 id="open-invites" className="mr-auto font-display text-lg font-bold">
          {t('pendingInvites')}
        </h3>
        <Button variant="outline" disabled={create.isPending} onClick={() => create.mutate()}>
          <Link2 aria-hidden="true" />
          {t('inviteCreate')}
          <Badge tone="beta">{t('beta')}</Badge>
        </Button>
      </div>
      {open.length > 0 ? (
        <ul className="divide-y divide-line">
          {open.map((invite) => (
            <li key={invite.id} className="flex min-h-16 flex-wrap items-center gap-2 py-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{invite.email ?? t('inviteLinkReady')}</span>
                <span className="text-sm text-kajal-muted">
                  {t('inviteExpires', { date: formatDate(invite.expiresAt) })}
                </span>
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('inviteShare')}
                onClick={() => void announce(invite.inviteLink)}
              >
                <Share2 aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('copyLink')}
                onClick={async () => {
                  if (await copyText(invite.inviteLink)) toast.success(t('linkCopied'));
                  else toast(invite.inviteLink);
                }}
              >
                <Copy aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(invite.id)}
              >
                <X aria-hidden="true" />
                {t('revoke')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
