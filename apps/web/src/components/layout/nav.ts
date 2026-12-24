import type { FeatureId } from '@bhaga/shared/features';
import { CircleUserRound, History, Scale, UsersRound, type LucideIcon } from 'lucide-react';
import type { MessageKey } from '@/i18n';

export type NavItem = {
  id: string;
  to: '/groups' | '/activity' | '/balances' | '/account';
  label: MessageKey;
  icon: LucideIcon;
  /** When set, the item follows the feature registry: `planned` renders disabled. */
  feature?: FeatureId;
};

export const NAV_ITEMS: NavItem[] = [
  { id: 'groups', to: '/groups', label: 'navGroups', icon: UsersRound, feature: 'groups' },
  {
    id: 'activity',
    to: '/activity',
    label: 'navActivity',
    icon: History,
    feature: 'activity-feed',
  },
  { id: 'balances', to: '/balances', label: 'navBalances', icon: Scale, feature: 'balances' },
  { id: 'account', to: '/account', label: 'navAccount', icon: CircleUserRound },
];
