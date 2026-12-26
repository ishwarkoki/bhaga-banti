import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Archive, ChevronDown, ChevronRight, Plus, UsersRound } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Avatar } from '@/components/avatar';
import { Band, BandTitle, Page } from '@/components/band';
import { EmptyState } from '@/components/empty-state';
import { ErrorRow } from '@/components/error-row';
import { DirectionChip } from '@/components/money';
import { PendingNotice } from '@/components/pending-notice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { RowsSkeleton } from '@/components/ui/skeleton';
import { useT } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';

import { isPendingRoute } from '@/lib/query-client';
import { useCreateGroup } from '@/lib/mutations';
import {
  archivedGroupsQuery,
  groupsQuery,
  userTotalsQuery,
  type GroupListItem,
} from '@/lib/queries';
import { sessionQuery } from '@/lib/session';

type Search = { new?: boolean };

export const Route = createFileRoute('/_app/groups/')({
  validateSearch: (search: Record<string, unknown>): Search => ({
    new: search.new === true || search.new === 'true' ? true : undefined,
  }),
  loader: ({ context }) => {
    // Prefetch (also on hover/intent); the page renders skeletons until data arrives.
    void context.queryClient.prefetchQuery(groupsQuery);
    void context.queryClient.prefetchQuery(archivedGroupsQuery);
    void context.queryClient.prefetchQuery(userTotalsQuery);
  },
  component: Groups,
});

function Groups() {
  const t = useT();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const groups = useQuery(groupsQuery);
  const archived = useQuery(archivedGroupsQuery);
  const totals = useQuery(userTotalsQuery);
  const [showArchived, setShowArchived] = useState(false);
  const setCreating = (open: boolean) =>
    void navigate({ search: open ? { new: true } : {}, replace: true });

  const activeGroups = groups.data?.groups ?? [];
  const archivedGroups = archived.data?.groups ?? [];
  const balanceOf = (groupId: string) =>
    totals.data?.groupBalances.find((g) => g.groupId === groupId)?.balance;

  return (
    <>
      <Band>
        <BandTitle
          actions={
            <Button variant="haldi" onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" />
              <span className="max-sm:sr-only">{t('newGroup')}</span>
            </Button>
          }
        >
          {t('groupsTitle')}
        </BandTitle>
      </Band>

      <Page>
        {groups.isPending ? (
          <RowsSkeleton label={t('groupsTitle')} />
        ) : groups.isError ? (
          isPendingRoute(groups.error) ? (
            <PendingNotice />
          ) : (
            <ErrorRow message={errorMessage(groups.error)} onRetry={() => void groups.refetch()} />
          )
        ) : activeGroups.length === 0 && archivedGroups.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title={t('groupsEmptyTitle')}
            body={t('groupsEmptyBody')}
            action={
              <Button onClick={() => setCreating(true)}>
                <Plus aria-hidden="true" />
                {t('createGroup')}
              </Button>
            }
          />
        ) : (
          <>
            {activeGroups.length > 0 ? (
              <ul className="divide-y divide-line">
                {activeGroups.map((group) => (
                  <GroupRow key={group.id} group={group} balance={balanceOf(group.id)} />
                ))}
              </ul>
            ) : null}
            {archivedGroups.length > 0 ? (
              <section className="mt-6 border-t border-line pt-2">
                <button
                  type="button"
                  aria-expanded={showArchived}
                  onClick={() => setShowArchived((open) => !open)}
                  className="-mx-2 flex min-h-tap w-[calc(100%+1rem)] items-center gap-2 rounded-control px-2 text-left text-sm font-semibold text-kajal-muted hover:bg-kajal/4 hover:text-kajal"
                >
                  <Archive aria-hidden="true" className="size-4 shrink-0" />
                  <span className="flex-1">
                    {t('archivedCount', { count: archivedGroups.length })}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={cn(
                      'size-5 shrink-0 transition-transform',
                      showArchived && 'rotate-180',
                    )}
                  />
                </button>
                {showArchived ? (
                  <ul className="divide-y divide-line">
                    {archivedGroups.map((group) => (
                      <GroupRow key={group.id} group={group} archived />
                    ))}
                  </ul>
                ) : null}
              </section>
            ) : null}
          </>
        )}
      </Page>

      <Sheet
        open={Boolean(search.new)}
        onOpenChange={setCreating}
        title={t('newGroup')}
        closeLabel={t('close')}
      >
        <CreateGroupForm onCreated={() => setCreating(false)} />
      </Sheet>
    </>
  );
}

function GroupRow({
  group,
  balance,
  archived = false,
}: {
  group: GroupListItem;
  balance?: number;
  archived?: boolean;
}) {
  const t = useT();
  const shown = group.members.slice(0, 2);
  const rowClass = '-mx-2 flex min-h-18 items-center gap-3 rounded-control px-2 py-3';
  const content = (
    <>
      <span className="flex shrink-0 -space-x-2" aria-hidden="true">
        {shown.map((m) => (
          <Avatar
            key={m.userId}
            name={m.user.name}
            image={m.user.image}
            className="ring-2 ring-khadi"
          />
        ))}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-display text-lg font-bold">{group.name}</span>
        <span className="flex min-w-0 items-center gap-2 text-sm text-kajal-muted">
          <span className="truncate">{t('membersCount', { count: group.members.length })}</span>
          {archived ? <Badge>{t('archived')}</Badge> : null}
        </span>
      </span>
      {balance !== undefined ? <DirectionChip net={balance} /> : null}
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-kajal-muted" />
    </>
  );
  // A just-created group has a temporary id until the server answers; it cannot be opened yet.
  if (group.id.startsWith('tmp-')) {
    return (
      <li>
        <div aria-busy="true" aria-disabled="true" className={`${rowClass} opacity-60`}>
          {content}
        </div>
      </li>
    );
  }
  return (
    <li>
      <Link
        to="/groups/$groupId"
        params={{ groupId: group.id }}
        className={`${rowClass} hover:bg-kajal/4`}
      >
        {content}
      </Link>
    </li>
  );
}

function CreateGroupForm({ onCreated }: { onCreated: () => void }) {
  const t = useT();
  const ids = useId();
  const session = useQuery(sessionQuery);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const create = useCreateGroup(session.data?.user);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || create.isPending) return;
    create.mutate({
      name: name.trim(),
      ...(description.trim() ? { description: description.trim() } : {}),
    });
    onCreated();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field label={t('groupName')} htmlFor={`${ids}-name`}>
        <Input
          id={`${ids}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('groupNamePlaceholder')}
          maxLength={255}
          autoFocus
          required
        />
      </Field>
      <Field label={t('groupDescription')} htmlFor={`${ids}-desc`}>
        <Input
          id={`${ids}-desc`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={1000}
        />
      </Field>
      <Button type="submit" size="lg" disabled={!name.trim() || create.isPending}>
        {t('createGroup')}
      </Button>
    </form>
  );
}
