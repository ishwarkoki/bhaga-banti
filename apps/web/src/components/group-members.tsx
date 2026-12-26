import { isAvailable } from '@bhaga/shared/features';
import { useQuery } from '@tanstack/react-query';
import { Archive, RotateCcw, UserMinus } from 'lucide-react';
import { useState } from 'react';
import { useT } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { useArchiveGroup, useRemoveMember } from '@/lib/mutations';
import { groupQuery, type GroupMember } from '@/lib/queries';
import { isPendingRoute } from '@/lib/query-client';
import { Avatar } from './avatar';
import { ErrorRow } from './error-row';
import { InvitePanel } from './invite-panel';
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
  const archiveGroup = useArchiveGroup(groupId);
  const [removing, setRemoving] = useState<GroupMember>();

  if (group.isPending) return <RowsSkeleton label={t('members')} rows={3} />;
  if (group.isError) {
    return isPendingRoute(group.error) ? (
      <PendingNotice />
    ) : (
      <ErrorRow message={errorMessage(group.error)} onRetry={() => void group.refetch()} />
    );
  }

  const iAmAdmin = group.data.members.some((m) => m.userId === meId && m.role === 'admin');
  const isArchived = group.data.isArchived === 'true';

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
        <InvitePanel groupId={groupId} groupName={group.data.name} isAdmin={iAmAdmin} />
      ) : null}
      {iAmAdmin ? (
        <section
          aria-label={t('archiveGroup')}
          className="mt-2 flex flex-col items-start gap-2 border-t border-line pt-4"
        >
          <h2 className="font-display text-lg font-bold">{t('archiveGroup')}</h2>
          <p className="text-sm text-kajal-muted">{t('archiveGroupHint')}</p>
          <Button
            variant="outline"
            disabled={archiveGroup.isPending}
            onClick={() => archiveGroup.mutate(!isArchived)}
          >
            {isArchived ? <RotateCcw aria-hidden="true" /> : <Archive aria-hidden="true" />}
            {isArchived ? t('restoreGroup') : t('archiveGroup')}
          </Button>
        </section>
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
