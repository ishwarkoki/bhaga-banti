import { createFileRoute, Link } from '@tanstack/react-router';
import { History } from 'lucide-react';
import { Band, BandTitle, Page } from '@/components/band';
import { ComingSoonBadge } from '@/components/coming-soon';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n';

export const Route = createFileRoute('/_app/activity')({
  component: Activity,
});

function Activity() {
  const t = useT();
  return (
    <>
      <Band>
        <BandTitle>{t('activityTitle')}</BandTitle>
      </Band>
      <Page>
        <EmptyState
          icon={History}
          title={t('comingSoon')}
          body={t('activityPlannedBody')}
          action={
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild>
                <Link to="/groups">{t('goToGroups')}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/roadmap">{t('seeRoadmap')}</Link>
              </Button>
              <ComingSoonBadge />
            </div>
          }
        />
      </Page>
    </>
  );
}
