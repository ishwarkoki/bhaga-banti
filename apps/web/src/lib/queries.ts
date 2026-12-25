import type { InferResponseType } from 'hono/client';
import { queryOptions } from '@tanstack/react-query';
import { api, apiFetch, unwrap } from './api';
import type {
  Expense,
  Group,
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

// Routes below follow the Express contract and are being ported to Hono (see contracts.ts).
export const groupsQuery = queryOptions({
  queryKey: ['groups'],
  queryFn: () => apiFetch<{ groups: Group[]; pagination: Pagination }>('/api/groups?limit=100'),
});

export const groupQuery = (groupId: string) =>
  queryOptions({
    queryKey: ['groups', groupId],
    queryFn: () => apiFetch<Group>(`/api/groups/${groupId}`),
  });

export const groupExpensesQuery = (groupId: string) =>
  queryOptions({
    queryKey: ['groups', groupId, 'expenses'],
    queryFn: () =>
      apiFetch<{ expenses: Expense[]; pagination: Pagination }>(
        `/api/expenses/group/${groupId}?limit=50`,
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
