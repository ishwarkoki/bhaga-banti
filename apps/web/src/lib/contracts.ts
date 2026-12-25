/**
 * Response shapes of API routes still being ported to Hono, copied from the Express
 * services. Delete each type once its route is in `AppType` and the hook uses `api.…`.
 */
export type UserSummary = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  /** TODO(api): the API does not return the payee's UPI ID in group payloads yet. */
  upiId?: string | null;
};

export type GroupMember = {
  id: string;
  groupId: string;
  userId: string;
  role: 'admin' | 'member';
  joinedAt: string;
  user: UserSummary;
};

export type Group = {
  id: string;
  name: string;
  description: string | null;
  currency: string;
  createdBy: string;
  createdAt: string;
  members: GroupMember[];
};

export type Pagination = { page: number; limit: number; total: number; totalPages: number };

export type ExpenseSplit = { id: string; userId: string; amount: number; user: UserSummary };

export type Expense = {
  id: string;
  groupId: string;
  description: string;
  amount: number;
  category: string;
  splitType: 'equal' | 'exact' | 'percentage' | 'shares';
  expenseDate: string;
  paidBy: string;
  payer: UserSummary;
  splits: ExpenseSplit[];
};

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
