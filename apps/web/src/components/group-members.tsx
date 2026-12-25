import { isAvailable } from '@bhaga/shared/features';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link2, UserMinus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useT } from '@/i18n';
import { api, errorMessage, unwrap } from '@/lib/api';
import { useRemoveMember } from '@/lib/mutations';
import { groupQuery, type GroupMember } from '@/lib/queries';
import { isPendingRoute } from '@/lib/query-client';
import { Avatar } from './avatar';
import { ErrorRow } from './error-row';
import { PendingNotice } from './pending-notice';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Sheet } from './ui/sheet';
import { RowsSkeleton } from './ui/skeleton';

/**
 * The Members tab. People join through invite links (the API adds a member by user id
 * only, so there is no add-by-email box); admins can remove anyone but themselves.
 */
export function MembersTab({ groupId, meId }: { groupId: string; meId?: string }) {
  const t = useT();
  const group = useQuery(groupQuery(groupId));
  const removeMember = useRemoveMember(groupId);
  const [removing, setRemoving] = useState<GroupMember>();

  const invite = useMutation({
    mutationFn: async () => {
      const data = await unwrap<{ invite: { inviteLink: string } }>(
        await api.api.groups[':groupId'].invites.$post({ param: { groupId }, json: {} }),
      );
      return data.invite.inviteLink;
    },
    onSuccess: async (link) => {
      if (navigator.share) {
        await navigator.share({ title: group.data?.name, url: link }).catch(() => undefined);
      } else {
        await navigator.clipboard?.writeText(link).catch(() => undefined);
        toast.success(t('inviteLinkCopied'), { description: link });
      }
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (group.isPending) return <RowsSkeleton label={t('members')} rows={3} />;
  if (group.isError) {
    return isPendingRoute(group.error) ? (
      <PendingNotice />
    ) : (
      <ErrorRow message={errorMessage(group.error)} onRetry={() => void group.refetch()} />
    );
  }

  const iAmAdmin = group.data.members.some((m) => m.userId === meId && m.role === 'admin');

  return (
    <div className="flex flex-col gap-2">
      <ul className="divide-y divide-line">
        {group.data.members.map((m) => (
          <li key={m.userId} className="flex min-h-16 items-center gap-3 py-3">
            <Avatar name={m.user.name} image={m.user.image} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">
                {m.userId === meId ? `${m.user.name} (${t('you')})` : m.user.name}
              </span>
              <span className="truncate text-sm text-kajal-muted">{m.user.email}</span>
            </span>
            {m.role === 'admin' ? <Badge>{t('admin')}</Badge> : null}
            {iAmAdmin && m.userId !== meId ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('removeMember', { name: m.user.name })}
                onClick={() => setRemoving(m)}
              >
                <UserMinus aria-hidden="true" className="size-5" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {isAvailable('invites') ? (
        <Button
          variant="outline"
          className="self-start"
          disabled={invite.isPending}
          onClick={() => invite.mutate()}
        >
          <Link2 aria-hidden="true" />
          {t('inviteMembers')}
          <Badge tone="beta">{t('beta')}</Badge>
        </Button>
      ) : null}

      <Sheet
        open={Boolean(removing)}
        onOpenChange={(open) => !open && setRemoving(undefined)}
        title={removing ? t('removeMember', { name: removing.user.name }) : ''}
        closeLabel={t('close')}
      >
        {removing ? (
          <div
            role="alertdialog"
            aria-label={t('removeMember', { name: removing.user.name })}
            className="flex flex-col gap-4 pb-5"
          >
            <p>{t('removeMemberAsk', { name: removing.user.name })}</p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="border-danger text-danger"
                onClick={() => {
                  removeMember.mutate(removing.userId);
                  setRemoving(undefined);
                }}
              >
                {t('confirmDelete')}
              </Button>
              <Button variant="outline" onClick={() => setRemoving(undefined)}>
                {t('cancel')}
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
