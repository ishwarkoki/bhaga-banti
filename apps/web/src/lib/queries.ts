import type { InferResponseType } from 'hono/client';
import { queryOptions } from '@tanstack/react-query';
import { api, apiFetch, unwrap } from './api';
import type {
  GroupBalances,
  GroupInvite,
  InvitePreview,
  Pagination,
  Settlement,
  SimplifiedDebts,
  UserTotals,
} from './contracts';

/** Typed end to end through `hc<AppType>`: the user shape comes from the API Worker. */
export type Me = InferResponseType<typeof api.api.me.$get>['data']['user'];

export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: async (): Promise<Me> => {
    const data = await unwrap<{ user: Me }>(await api.api.me.$get());
    return data.user;
  },
});

// Groups and expenses are typed end to end through `hc<AppType>`.
type GroupListResponse = InferResponseType<typeof api.api.groups.$get, 200>;
type GroupResponse = InferResponseType<(typeof api.api.groups)[':id']['$get'], 200>;
type ExpenseListResponse = InferResponseType<
  (typeof api.api.expenses.group)[':groupId']['$get'],
  200
>;

export type Group = GroupResponse['data'];
export type GroupMember = Group['members'][number];
export type GroupListItem = GroupListResponse['data']['groups'][number];
type RawExpense = ExpenseListResponse['data']['expenses'][number];
/**
 * The API's `presentSplit` helper is generic, so `hc` infers only amount/percentage/shares
 * for a split and drops the row fields. The runtime shape (checked by the API's http tests)
 * is restored here until the Worker types it explicitly.
 */
export type ExpenseSplit = RawExpense['splits'][number] & {
  id: string;
  expenseId: string;
  userId: string;
  user: { id: string; name: string; email: string; image: string | null };
};
export type Expense = Omit<RawExpense, 'splits'> & { splits: ExpenseSplit[] };
export type SplitType = Expense['splitType'];

export const groupsQuery = queryOptions({
  queryKey: ['groups'],
  queryFn: async () =>
    unwrap<GroupListResponse['data']>(await api.api.groups.$get({ query: { limit: '100' } })),
});

export const groupQuery = (groupId: string) =>
  queryOptions({
    queryKey: ['groups', groupId],
    queryFn: async () =>
      unwrap<Group>(await api.api.groups[':id'].$get({ param: { id: groupId } })),
  });

export const groupExpensesQuery = (groupId: string) =>
  queryOptions({
    queryKey: ['groups', groupId, 'expenses'],
    queryFn: async () =>
      unwrap<{ expenses: Expense[]; pagination: ExpenseListResponse['data']['pagination'] }>(
        await api.api.expenses.group[':groupId'].$get({
          param: { groupId },
          query: { limit: '100' },
        }),
      ),
  });

export const groupBalancesQuery = (groupId: string) =>
  queryOptions({
    queryKey: ['groups', groupId, 'balances'],
    queryFn: () => apiFetch<GroupBalances>(`/api/groups/${groupId}/balances`),
  });

export const simplifiedDebtsQuery = (groupId: string) =>
  queryOptions({
    queryKey: ['groups', groupId, 'simplify'],
    queryFn: () => apiFetch<SimplifiedDebts>(`/api/groups/${groupId}/simplify`),
  });

export const userTotalsQuery = queryOptions({
  queryKey: ['balances'],
  queryFn: () => apiFetch<UserTotals>('/api/balances'),
});

export const inviteQuery = (token: string) =>
  queryOptions({
    queryKey: ['invite', token],
    queryFn: () => apiFetch<InvitePreview>(`/api/invites/${token}`),
    retry: false,
  });

export const groupSettlementsQuery = (groupId: string) =>
  queryOptions({
    queryKey: ['groups', groupId, 'settlements'],
    queryFn: () =>
      apiFetch<{ settlements: Settlement[]; pagination: Pagination }>(
        `/api/settlements/group/${groupId}?limit=20`,
      ),
  });

/** Admin only: the API answers 403 to other members. */
export const groupInvitesQuery = (groupId: string) =>
  queryOptions({
    queryKey: ['groups', groupId, 'invites'],
    queryFn: () => apiFetch<GroupInvite[]>(`/api/groups/${groupId}/invites`),
    retry: false,
  });
