/**
 * Feature registry: the single list of what Bhaga-Banti can do today and what is coming.
 *
 * The web app renders the roadmap page from it and disables nav items/actions for
 * `planned` features (a "Coming soon" badge, never a dead link). `apiRoutes` lists the
 * Hono routes a feature depends on (`METHOD /path`, Hono path syntax), so a test can check
 * that every `live` feature's routes are registered in the API Worker.
 */
export type FeatureStatus = 'live' | 'beta' | 'planned';

export type Feature = {
  id: FeatureId;
  label: string;
  description: string;
  status: FeatureStatus;
  apiRoutes: string[];
};

export const FEATURE_IDS = [
  'auth',
  'groups',
  'members',
  'expenses',
  'balances',
  'simplified-debts',
  'settlements',
  'invites',
  'activity-feed',
  'expense-comments',
  'recurring-expenses',
  'push-notifications',
  'multi-currency',
  'export',
  'group-archive',
  'profile-editing',
  'password-reset',
  'upi-settle-up',
] as const;

export type FeatureId = (typeof FEATURE_IDS)[number];

export const FEATURES: readonly Feature[] = [
  // Live
  {
    id: 'auth',
    label: 'Accounts and sign-in',
    description: 'Create an account with email and password, sign in and stay signed in.',
    status: 'live',
    apiRoutes: ['POST /api/auth/sign-up/email', 'POST /api/auth/sign-in/email', 'GET /api/me'],
  },
  {
    id: 'groups',
    label: 'Groups',
    description: 'Create a group for a trip, a flat or a family and keep its expenses together.',
    status: 'live',
    apiRoutes: [
      'GET /api/groups',
      'POST /api/groups',
      'GET /api/groups/:id',
      'PUT /api/groups/:id',
      'DELETE /api/groups/:id',
    ],
  },
  {
    id: 'export',
    label: 'Export',
    description: 'Download a group’s expenses as a spreadsheet.',
    status: 'live',
    apiRoutes: ['GET /api/groups/:groupId/export'],
  },
  {
    id: 'group-archive',
    label: 'Archive a group',
    description: 'Hide a finished trip without deleting its history.',
    status: 'live',
    apiRoutes: ['POST /api/groups/:id/archive', 'DELETE /api/groups/:id/archive'],
  },
  {
    id: 'members',
    label: 'Group members',
    description: 'Add and remove people, with admins who can manage the group.',
    status: 'live',
    apiRoutes: [
      'GET /api/groups/:id/members',
      'POST /api/groups/:id/members',
      'DELETE /api/groups/:id/members/:userId',
    ],
  },
  {
    id: 'expenses',
    label: 'Expenses with four split types',
    description: 'Split equally, by exact amounts, by percentage or by shares.',
    status: 'live',
    apiRoutes: [
      'GET /api/expenses/group/:groupId',
      'POST /api/expenses',
      'GET /api/expenses/:id',
      'PUT /api/expenses/:id',
      'DELETE /api/expenses/:id',
    ],
  },
  {
    id: 'balances',
    label: 'Balances',
    description: 'See who owes whom in each group and your total across groups.',
    status: 'live',
    apiRoutes: ['GET /api/groups/:groupId/balances', 'GET /api/balances'],
  },
  {
    id: 'simplified-debts',
    label: 'Simplified debts',
    description: 'Fewest payments needed to settle a group.',
    status: 'live',
    apiRoutes: ['GET /api/groups/:groupId/simplify'],
  },
  // Previously beta, now ported to Hono
  {
    id: 'settlements',
    label: 'Record a settlement',
    description: 'Mark a payment between two members so balances update.',
    status: 'live',
    apiRoutes: [
      'POST /api/settlements',
      'GET /api/settlements/group/:groupId',
      'GET /api/settlements/user',
      'DELETE /api/settlements/:id',
    ],
  },
  {
    id: 'invites',
    label: 'Invite links',
    description: 'Share a link so friends can join a group.',
    status: 'live',
    apiRoutes: [
      'POST /api/groups/:groupId/invites',
      'GET /api/groups/:groupId/invites',
      'GET /api/invites/:token',
      'POST /api/invites/:token/accept',
      'DELETE /api/invites/:id',
    ],
  },
  // Planned
  {
    id: 'activity-feed',
    label: 'Activity feed',
    description: 'A timeline of expenses and settlements across your groups.',
    status: 'live',
    apiRoutes: ['GET /api/activity'],
  },
  {
    id: 'expense-comments',
    label: 'Comments and receipts',
    description: 'Discuss an expense and attach a photo of the bill.',
    status: 'planned',
    apiRoutes: [],
  },
  {
    id: 'recurring-expenses',
    label: 'Recurring expenses',
    description: 'Rent, maid, internet: add once, repeat every month.',
    status: 'beta',
    apiRoutes: [
      'GET /api/groups/:groupId/recurring',
      'POST /api/groups/:groupId/recurring',
      'PUT /api/groups/:groupId/recurring/:id',
      'DELETE /api/groups/:groupId/recurring/:id',
      'POST /api/groups/:groupId/recurring/:id/pause',
      'DELETE /api/groups/:groupId/recurring/:id/pause',
    ],
  },
  {
    id: 'push-notifications',
    label: 'Push notifications',
    description: 'Get notified on your phone when someone adds an expense or pays you.',
    status: 'planned',
    apiRoutes: [],
  },
  {
    id: 'multi-currency',
    label: 'Multiple currencies',
    description: 'Add expenses in other currencies for trips abroad.',
    status: 'planned',
    apiRoutes: [],
  },
  {
    id: 'profile-editing',
    label: 'Edit your profile',
    description: 'Change your name, phone, language, time zone and UPI ID.',
    status: 'live',
    apiRoutes: ['PATCH /api/me'],
  },
  {
    id: 'password-reset',
    label: 'Password reset by email',
    description: 'Get a link by email when you forget your password.',
    status: 'planned',
    apiRoutes: [],
  },
  {
    id: 'upi-settle-up',
    label: 'Settle up with UPI',
    description: 'Open your UPI app with the amount and payee filled in.',
    status: 'live',
    apiRoutes: ['GET /api/groups/:groupId/simplify'],
  },
];

const byId = new Map<FeatureId, Feature>(FEATURES.map((feature) => [feature.id, feature]));

export function getFeature(id: FeatureId): Feature {
  const feature = byId.get(id);
  if (!feature) throw new Error(`Unknown feature: ${id}`);
  return feature;
}

export function isAvailable(id: FeatureId): boolean {
  return getFeature(id).status !== 'planned';
}

export function featuresByStatus(): Record<FeatureStatus, Feature[]> {
  return {
    live: FEATURES.filter((f) => f.status === 'live'),
    beta: FEATURES.filter((f) => f.status === 'beta'),
    planned: FEATURES.filter((f) => f.status === 'planned'),
  };
}
