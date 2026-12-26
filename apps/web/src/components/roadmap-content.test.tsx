import { FEATURES, featuresByStatus } from '@bhaga/shared/features';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RoadmapContent } from './roadmap-content';

describe('roadmap', () => {
  it('renders every registry feature under its status', () => {
    render(<RoadmapContent />);
    const groups = featuresByStatus();
    for (const status of ['live', 'beta', 'planned'] as const) {
      const list = screen.getByTestId(`roadmap-${status}`);
      const items = within(list).queryAllByRole('listitem');
      expect(items).toHaveLength(groups[status].length);
      for (const feature of groups[status]) {
        expect(within(list).getByRole('heading', { name: feature.label })).toBeInTheDocument();
      }
    }
    expect(screen.getAllByRole('listitem')).toHaveLength(FEATURES.length);
  });

  it('marks planned features as coming soon', () => {
    render(<RoadmapContent />);
    const planned = within(screen.getByTestId('roadmap-planned'));
    expect(planned.getAllByText('Coming soon')).toHaveLength(featuresByStatus().planned.length);
    expect(planned.getByRole('heading', { name: 'Password reset by email' })).toBeInTheDocument();
  });
});
