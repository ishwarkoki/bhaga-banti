/**
 * Response shapes of API routes still being ported to Hono, copied from the Express
 * services. Delete each type once its route is in `AppType` and the hook uses `api.…`.
 */
export type UserSummary = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
};

/** A payer/payee in simplified debts; `upiId` is the payee's UPI handle when they set one. */
export type DebtParty = UserSummary & { userId: string; upiId: string | null };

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

/** GET /api/groups/:groupId/simplify. Per-member nets are `originalBalances` here, not `balances`. */
export type SimplifiedDebts = {
  group: GroupBalances['group'];
  originalBalances: MemberBalance[];
  simplifiedDebts: {
    from: DebtParty;
    to: DebtParty;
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

export type Settlement = {
  id: string;
  groupId: string;
  fromUserId: string;
  toUserId: string;
  amount: number;
  method: 'cash' | 'upi' | 'bank_transfer' | 'other';
  notes: string | null;
  settledAt?: string;
  createdAt: string;
  fromUser: UserSummary;
  toUser: UserSummary;
};

export type GroupInvite = {
  id: string;
  token: string;
  email: string | null;
  status: string;
  expiresAt: string;
  inviteLink: string;
  invitedBy: UserSummary;
};
