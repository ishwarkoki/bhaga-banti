import { useT } from '@/i18n';
import { Badge } from './ui/badge';

export function ComingSoonBadge({ compact = false }: { compact?: boolean }) {
  const t = useT();
  return <Badge tone="planned">{compact ? t('soon') : t('comingSoon')}</Badge>;
}
