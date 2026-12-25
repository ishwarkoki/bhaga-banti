import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ChevronRight, Plus, UsersRound } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Avatar } from '@/components/avatar';
import { Band, BandTitle, Page } from '@/components/band';
import { EmptyState } from '@/components/empty-state';
import { ErrorRow } from '@/components/error-row';
import { DirectionChip } from '@/components/money';
import { PendingNotice } from '@/components/pending-notice';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { RowsSkeleton } from '@/components/ui/skeleton';
import { useT } from '@/i18n';
import { apiFetch, errorMessage } from '@/lib/api';
import type { Group } from '@/lib/contracts';
import { isPendingRoute } from '@/lib/query-client';
import { groupsQuery, userTotalsQuery } from '@/lib/queries';

type Search = { new?: boolean };

export const Route = createFileRoute('/_app/groups/')({
  validateSearch: (search: Record<string, unknown>): Search => ({
    new: search.new === true || search.new === 'true' ? true : undefined,
  }),
  loader: ({ context }) => {
    // Prefetch (also on hover/intent); the page renders skeletons until data arrives.
    void context.queryClient.prefetchQuery(groupsQuery);
    void context.queryClient.prefetchQuery(userTotalsQuery);
  },
  component: Groups,
});

function Groups() {
  const t = useT();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const groups = useQuery(groupsQuery);
  const totals = useQuery(userTotalsQuery);
  const setCreating = (open: boolean) =>
    void navigate({ search: open ? { new: true } : {}, replace: true });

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
        ) : groups.data.groups.length === 0 ? (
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
          <ul className="divide-y divide-line">
            {groups.data.groups.map((group) => (
              <GroupRow key={group.id} group={group} balance={balanceOf(group.id)} />
            ))}
          </ul>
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

function GroupRow({ group, balance }: { group: Group; balance?: number }) {
  const t = useT();
  const shown = group.members.slice(0, 2);
  return (
    <li>
      <Link
        to="/groups/$groupId"
        params={{ groupId: group.id }}
        className="-mx-2 flex min-h-18 items-center gap-3 rounded-control px-2 py-3 hover:bg-kajal/4"
      >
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
          <span className="text-sm text-kajal-muted">
            {t('membersCount', { count: group.members.length })}
          </span>
        </span>
        {balance !== undefined ? <DirectionChip net={balance} /> : null}
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-kajal-muted" />
      </Link>
    </li>
  );
}

function CreateGroupForm({ onCreated }: { onCreated: () => void }) {
  const t = useT();
  const ids = useId();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      apiFetch<Group>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
        }),
      }),
    onSuccess: async (group) => {
      toast.success(t('groupCreated'));
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      onCreated();
      if (group?.id) await navigate({ to: '/groups/$groupId', params: { groupId: group.id } });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() && !mutation.isPending) mutation.mutate();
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
      <Button type="submit" size="lg" disabled={!name.trim() || mutation.isPending}>
        {t('createGroup')}
      </Button>
    </form>
  );
}
