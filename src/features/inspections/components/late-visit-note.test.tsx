import { render, screen } from '@testing-library/react';
import { loadFeatureNamespaces } from '@/i18n/i18n';
import ro from '@/i18n/locales/ro/inspections.json';
import { LateVisitNote } from './late-visit-note';

const DAY_MS = 86_400_000;

describe('LateVisitNote', () => {
  beforeEach(async () => {
    await loadFeatureNamespaces(['inspections']);
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('warns only when the visit starts in less than 24 hours', () => {
    const at = (offset: number) => new Date(Date.now() + DAY_MS + offset).toISOString();
    const { rerender } = render(<LateVisitNote startsAt={at(0)} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    rerender(<LateVisitNote startsAt={at(-1)} />);
    expect(screen.getByRole('alert')).toHaveTextContent(ro.booking.date.lateVisit);
  });
});
