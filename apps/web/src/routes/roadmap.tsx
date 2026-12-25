import { createFileRoute } from '@tanstack/react-router';
import { Band, Page } from '@/components/band';
import { PublicHeader } from '@/components/public-header';
import { RoadmapContent } from '@/components/roadmap-content';
import { useT } from '@/i18n';

export const Route = createFileRoute('/roadmap')({
  component: Roadmap,
});

function Roadmap() {
  const t = useT();
  return (
    <div className="min-h-dvh">
      <div className="bg-sindura text-on-sindura">
        <PublicHeader />
      </div>
      <Band innerClassName="pt-2 pb-10">
        <h1 className="max-w-[18ch] font-display text-4xl leading-[1.05] font-extrabold tracking-tight sm:text-5xl">
          {t('roadmapTitle')}
        </h1>
        <p className="mt-4 max-w-[56ch] text-lg text-on-sindura-muted">{t('roadmapLead')}</p>
      </Band>
      <Page className="py-10">
        <RoadmapContent />
      </Page>
    </div>
  );
}
