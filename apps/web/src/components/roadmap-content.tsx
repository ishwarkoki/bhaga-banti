import { featuresByStatus, type FeatureStatus } from '@bhaga/shared/features';
import { useT, type MessageKey } from '@/i18n';
import { Badge } from './ui/badge';

const SECTIONS: {
  status: FeatureStatus;
  title: MessageKey;
  body: MessageKey;
  badge: MessageKey;
}[] = [
  { status: 'live', title: 'roadmapLive', body: 'roadmapLiveBody', badge: 'live' },
  { status: 'beta', title: 'roadmapBeta', body: 'roadmapBetaBody', badge: 'beta' },
  { status: 'planned', title: 'roadmapPlanned', body: 'roadmapPlannedBody', badge: 'comingSoon' },
];

/** Rendered from the shared feature registry, the same list that gates nav and actions. */
export function RoadmapContent() {
  const t = useT();
  const groups = featuresByStatus();
  return (
    <div className="grid gap-12 lg:grid-cols-3 lg:gap-10">
      {SECTIONS.map((section) => (
        <section key={section.status} aria-labelledby={`rm-${section.status}`} className="min-w-0">
          <div className="flex items-baseline justify-between gap-3 border-b-2 border-kajal pb-2">
            <h2 id={`rm-${section.status}`} className="font-display text-2xl font-extrabold">
              {t(section.title)}
            </h2>
            <span className="font-display text-2xl font-bold text-kajal-muted tabular">
              {groups[section.status].length}
            </span>
          </div>
          <p className="mt-2 text-sm text-kajal-muted">{t(section.body)}</p>
          <ul className="mt-3 divide-y divide-line" data-testid={`roadmap-${section.status}`}>
            {groups[section.status].map((feature) => (
              <li key={feature.id} className="flex flex-col gap-1 py-4">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-semibold">{feature.label}</h3>
                  {/* The column already says "Live"; only beta and planned items carry a badge. */}
                  {section.status === 'live' ? null : (
                    <Badge tone={section.status}>{t(section.badge)}</Badge>
                  )}
                </div>
                <p className="text-kajal-muted">{feature.description}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
