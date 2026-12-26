/**
 * Response shapes of API routes still being ported to Hono, copied from the Express
 * services. Delete each type once its route is in `AppType` and the hook uses `api.…`.
 */
export type UserSummary = { id: string; name: string; email: string; image?: string | null };

export type Pagination = { page: number; limit: number; total: number; totalPages: number };

export type MemberBalance = {
  userId: string;
  name: string;
  email: string;
  image?: string | null;
  paid: number;
  owes: number;
  net: number;
};

export type GroupBalances = {
  group: { id: string; name: string; currency: string };
  balances: MemberBalance[];
};

export type SimplifiedDebts = GroupBalances & {
  simplifiedDebts: {
    from: UserSummary & { userId: string };
    to: UserSummary & { userId: string };
    amount: number;
  }[];
  totalTransactions: number;
};

export type UserTotals = {
  totalOwed: number;
  totalOwes: number;
  netBalance: number;
  groupBalances: { groupId: string; groupName: string; balance: number }[];
};

export type InvitePreview = {
  invite: { id: string; token: string; status: string; expiresAt: string };
  group: { id: string; name: string; description: string | null };
  invitedBy: UserSummary;
};
