import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { useT } from '@/i18n';
import { api, errorMessage, unwrap } from './api';
import {
  groupExpensesQuery,
  groupQuery,
  groupRecurringQuery,
  groupsQuery,
  meQuery,
  type Expense,
  type Group,
  type GroupListItem,
  type ExpenseMember,
  type RecurringExpense,
  type Me,
  type SplitType,
} from './queries';
import type { SplitLine } from './splits';

type ExpensesData = { expenses: Expense[]; pagination: { total: number } & Record<string, number> };
type GroupsData = {
  groups: GroupListItem[];
  pagination: { total: number } & Record<string, number>;
};

/** Roll back to what the cache held before an optimistic write. */
type Snapshot = [readonly unknown[], unknown][];

async function snapshotOf(
  queryClient: QueryClient,
  keys: (readonly unknown[])[],
): Promise<Snapshot> {
  await Promise.all(keys.map((queryKey) => queryClient.cancelQueries({ queryKey, exact: true })));
  return keys.map((key) => [key, queryClient.getQueryData(key)]);
}

function restore(queryClient: QueryClient, snapshot: Snapshot | undefined) {
  for (const [key, data] of snapshot ?? []) queryClient.setQueryData(key, data);
}

/** Balances and the group's own views depend on expenses; refetch them all. */
function refreshGroup(queryClient: QueryClient, groupId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['groups', groupId] }),
    queryClient.invalidateQueries({ queryKey: ['balances'] }),
  ]);
}

export type ExpenseDraft = {
  groupId: string;
  amount: number;
  description: string;
  /** ISO timestamp. */
  expenseDate: string;
  splitType: SplitType;
  splits: SplitLine[];
  /** Edit only: the member who paid. The API ignores it on create (the caller pays). */
  paidBy?: string;
};

type Actor = { id: string; name: string; email: string; image?: string | null };

function toExpense(
  draft: ExpenseDraft,
  id: string,
  payer: Actor,
  members: ExpenseMember[],
  base?: Expense,
): Expense {
  const now = new Date().toISOString();
  const paidById = draft.paidBy ?? base?.paidBy ?? payer.id;
  const named = members.find((m) => m.userId === paidById)?.user;
  const payerUser =
    base && paidById === base.paidBy
      ? base.payer
      : named
        ? { id: named.id, name: named.name, email: named.email, image: named.image }
        : { ...payer, image: payer.image ?? null };
  return {
    id,
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
    notes: base?.notes ?? null,
    receiptUrl: base?.receiptUrl ?? null,
    isRecurring: base?.isRecurring ?? false,
    category: base?.category ?? 'other',
    paidBy: paidById,
    payer: payerUser,
    groupId: draft.groupId,
    description: draft.description,
    amount: draft.amount,
    expenseDate: draft.expenseDate,
    splitType: draft.splitType,
    splits: draft.splits.map((line) => {
      const user = members.find((m) => m.userId === line.userId)?.user;
      return {
        id: `tmp-${line.userId}`,
        expenseId: id,
        userId: line.userId,
        amount: line.amount,
        percentage: line.percentage ?? null,
        shares: line.shares ?? null,
        user: {
          id: line.userId,
          name: user?.name ?? '',
          email: user?.email ?? '',
          image: user?.image ?? null,
        },
      };
    }),
  } as Expense;
}

function apiBody(draft: ExpenseDraft) {
  return {
    amount: draft.amount,
    description: draft.description,
    expenseDate: draft.expenseDate,
    splits: draft.splits,
  };
}

export function useCreateExpense() {
  const queryClient = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async ({
      draft,
    }: {
      draft: ExpenseDraft;
      payer: Actor;
      members: ExpenseMember[];
    }) =>
      unwrap<Expense>(
        await api.api.expenses.$post({
          json: { ...apiBody(draft), groupId: draft.groupId, splitType: draft.splitType },
        }),
      ),
    onMutate: async ({ draft, payer, members }) => {
      const key = groupExpensesQuery(draft.groupId).queryKey;
      const snapshot = await snapshotOf(queryClient, [key]);
      queryClient.setQueryData<ExpensesData>(key, (old) =>
        old
          ? {
              ...old,
              expenses: [
                toExpense(draft, `tmp-${crypto.randomUUID()}`, payer, members),
                ...old.expenses,
              ],
            }
          : old,
      );
      return { snapshot };
    },
    onSuccess: () => toast.success(t('expenseAdded')),
    onError: (error, _vars, context) => {
      restore(queryClient, context?.snapshot);
      toast.error(errorMessage(error));
    },
    onSettled: (_data, _error, { draft }) => refreshGroup(queryClient, draft.groupId),
  });
}

export function useUpdateExpense() {
  const queryClient = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async ({
      expense,
      draft,
    }: {
      expense: Expense;
      draft: ExpenseDraft;
      members: ExpenseMember[];
    }) =>
      unwrap<Expense>(
        await api.api.expenses[':id'].$put({
          param: { id: expense.id },
          json: {
            ...apiBody(draft),
            splitType: draft.splitType,
            ...(draft.paidBy && { paidBy: draft.paidBy }),
          },
        }),
      ),
    onMutate: async ({ expense, draft, members }) => {
      const key = groupExpensesQuery(expense.groupId).queryKey;
      const snapshot = await snapshotOf(queryClient, [key]);
      queryClient.setQueryData<ExpensesData>(key, (old) =>
        old
          ? {
              ...old,
              expenses: old.expenses.map((e) =>
                e.id === expense.id ? toExpense(draft, e.id, e.payer, members, e) : e,
              ),
            }
          : old,
      );
      return { snapshot };
    },
    onSuccess: () => toast.success(t('expenseUpdated')),
    onError: (error, _vars, context) => {
      restore(queryClient, context?.snapshot);
      toast.error(errorMessage(error));
    },
    onSettled: (_data, _error, { expense }) => refreshGroup(queryClient, expense.groupId),
  });
}

export function useDeleteExpense() {
  const queryClient = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async (expense: Expense) =>
      unwrap<undefined>(await api.api.expenses[':id'].$delete({ param: { id: expense.id } })),
    onMutate: async (expense) => {
      const key = groupExpensesQuery(expense.groupId).queryKey;
      const snapshot = await snapshotOf(queryClient, [key]);
      queryClient.setQueryData<ExpensesData>(key, (old) =>
        old ? { ...old, expenses: old.expenses.filter((e) => e.id !== expense.id) } : old,
      );
      return { snapshot };
    },
    onSuccess: () => toast.success(t('expenseDeleted')),
    onError: (error, _vars, context) => {
      restore(queryClient, context?.snapshot);
      toast.error(errorMessage(error));
    },
    onSettled: (_data, _error, expense) => refreshGroup(queryClient, expense.groupId),
  });
}

export function useCreateGroup(me: Actor | undefined) {
  const queryClient = useQueryClient();
  const t = useT();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async (input: { name: string; description?: string }) =>
      unwrap<{ id: string }>(await api.api.groups.$post({ json: input })),
    onMutate: async (input) => {
      const key = groupsQuery.queryKey;
      const snapshot = await snapshotOf(queryClient, [key]);
      if (me) {
        const now = new Date().toISOString();
        const id = `tmp-${crypto.randomUUID()}`;
        const optimistic = {
          id,
          name: input.name,
          description: input.description ?? null,
          createdBy: me.id,
          createdAt: now,
          updatedAt: now,
          members: [
            {
              id: `tmp-${me.id}`,
              groupId: id,
              userId: me.id,
              role: 'admin',
              joinedAt: now,
              user: { id: me.id, name: me.name, email: me.email, image: me.image ?? null },
            },
          ],
          creator: { id: me.id, name: me.name, email: me.email },
        } as unknown as GroupListItem;
        queryClient.setQueryData<GroupsData>(key, (old) =>
          old ? { ...old, groups: [optimistic, ...old.groups] } : old,
        );
      }
      return { snapshot };
    },
    onSuccess: async (group: { id: string }) => {
      toast.success(t('groupCreated'));
      await navigate({ to: '/groups/$groupId', params: { groupId: group.id } });
    },
    onError: (error, _vars, context) => {
      restore(queryClient, context?.snapshot);
      toast.error(errorMessage(error));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['groups'], exact: true }),
  });
}

export function useArchiveGroup(groupId: string) {
  const queryClient = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async (archived: boolean) =>
      unwrap<{ id: string; isArchived: string | null }>(
        archived
          ? await api.api.groups[':id'].archive.$post({ param: { id: groupId } })
          : await api.api.groups[':id'].archive.$delete({ param: { id: groupId } }),
      ),
    onSuccess: (group) => {
      // The response is the bare group row; keep the cached detail's members intact.
      queryClient.setQueryData<Group>(groupQuery(groupId).queryKey, (old) =>
        old ? { ...old, isArchived: group.isArchived } : old,
      );
      toast.success(t(group.isArchived === 'true' ? 'groupArchived' : 'groupRestored'));
    },
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
        queryClient.invalidateQueries({ queryKey: ['balances'] }),
      ]),
  });
}

export function useRemoveMember(groupId: string) {
  const queryClient = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async (userId: string) =>
      unwrap<undefined>(
        await api.api.groups[':id'].members[':userId'].$delete({ param: { id: groupId, userId } }),
      ),
    onMutate: async (userId) => {
      const key = groupQuery(groupId).queryKey;
      const snapshot = await snapshotOf(queryClient, [key]);
      queryClient.setQueryData<Group>(key, (old) =>
        old ? { ...old, members: old.members.filter((m) => m.userId !== userId) } : old,
      );
      return { snapshot };
    },
    onSuccess: () => toast.success(t('memberRemoved')),
    onError: (error, _vars, context) => {
      restore(queryClient, context?.snapshot);
      toast.error(errorMessage(error));
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['groups', groupId] }),
        queryClient.invalidateQueries({ queryKey: ['groups'], exact: true }),
        queryClient.invalidateQueries({ queryKey: ['balances'] }),
      ]),
  });
}

export type ProfileChanges = {
  name?: string;
  phone?: string | null;
  preferredLanguage?: 'en' | 'or';
  timezone?: string;
  upiId?: string | null;
};

/** PATCH /api/me with an optimistic write to the cached profile, rolled back on error. */
export function useUpdateProfile({ silent = false }: { silent?: boolean } = {}) {
  const queryClient = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async (changes: ProfileChanges) =>
      unwrap<{ user: Me }>(await api.api.me.$patch({ json: changes })),
    onMutate: async (changes) => {
      const key = meQuery.queryKey;
      const snapshot = await snapshotOf(queryClient, [key]);
      queryClient.setQueryData<Me>(key, (old) => (old ? { ...old, ...changes } : old));
      return { snapshot };
    },
    onSuccess: ({ user }) => {
      queryClient.setQueryData(meQuery.queryKey, user);
      if (!silent) toast.success(t('profileSaved'));
    },
    onError: (error, _changes, context) => {
      restore(queryClient, context?.snapshot);
      toast.error(errorMessage(error));
    },
  });
}

export type RecurrenceDraft = {
  groupId: string;
  amount: number;
  description: string;
  splitType: SplitType;
  splits: SplitLine[];
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  /** `YYYY-MM-DD`: the schedule anchor (the date of the expense just recorded). */
  startDate: string;
  endDate?: string;
  category?: string;
};

/**
 * Creates a recurring template. A template that starts today records an expense at once, so
 * the group's expenses, balances and activity are refreshed too. The only caller sets it up
 * after the first expense was saved, so a failure says exactly that.
 */
export function useCreateRecurring() {
  const queryClient = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async (draft: RecurrenceDraft) =>
      unwrap<RecurringExpense>(
        await api.api.groups[':groupId'].recurring.$post({
          param: { groupId: draft.groupId },
          json: {
            amount: draft.amount,
            description: draft.description,
            category: (draft.category ?? 'other') as 'other',
            splitType: draft.splitType,
            splits: draft.splits,
            frequency: draft.frequency,
            startDate: draft.startDate,
            ...(draft.endDate && { endDate: draft.endDate }),
            skipStart: true,
          },
        }),
      ),
    onSuccess: () => toast.success(t('recurringCreated')),
    onError: (error) =>
      toast.error(t('recurringCreateFailed', { reason: errorMessage(error) }), { duration: 8000 }),
    onSettled: (_data, _error, draft) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: groupRecurringQuery(draft.groupId).queryKey }),
        refreshGroup(queryClient, draft.groupId),
        queryClient.invalidateQueries({ queryKey: ['activity'] }),
      ]),
  });
}

function refreshRecurring(queryClient: QueryClient, groupId: string) {
  return queryClient.invalidateQueries({ queryKey: groupRecurringQuery(groupId).queryKey });
}

/** Pause (true) or resume (false) a template. */
export function useSetRecurringPaused(groupId: string) {
  const queryClient = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async ({ id, paused }: { id: string; paused: boolean }) => {
      const param = { groupId, id };
      return unwrap<RecurringExpense>(
        paused
          ? await api.api.groups[':groupId'].recurring[':id'].pause.$post({ param })
          : await api.api.groups[':groupId'].recurring[':id'].pause.$delete({ param }),
      );
    },
    onSuccess: (_data, { paused }) =>
      toast.success(t(paused ? 'recurringPausedToast' : 'recurringResumedToast')),
    onError: (error) => toast.error(errorMessage(error)),
    // Resuming can record missed runs, so refresh expenses and balances as well.
    onSettled: () =>
      Promise.all([refreshRecurring(queryClient, groupId), refreshGroup(queryClient, groupId)]),
  });
}

export function useDeleteRecurring(groupId: string) {
  const queryClient = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<undefined>(
        await api.api.groups[':groupId'].recurring[':id'].$delete({ param: { groupId, id } }),
      ),
    onSuccess: () => toast.success(t('recurringDeletedToast')),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: () => refreshRecurring(queryClient, groupId),
  });
}
