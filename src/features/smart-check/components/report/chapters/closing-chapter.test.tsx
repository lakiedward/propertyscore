import { screen, within } from '@testing-library/react';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { signedInAs, signedOut } from '@/test/factories/auth';
import { SEEDED_REPORT, SEEDED_SHARE_TOKEN } from '@/test/msw/handlers/smart-check';
import { renderAppRoute } from '@/test/render';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const next = ro.report.chapters.closing.next;

describe('ClosingChapter', { timeout: 20_000 }, () => {
  it('shows the next step and the method without viewing questions', async () => {
    await renderAppRoute(`/check/result/${SEEDED_REPORT.id}?chapter=safety`, {
      auth: signedInAs(),
    });

    expect(await screen.findByRole('heading', { level: 2, name: next.title })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: ro.report.chapters.closing.method.title }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/întrebări pentru proprietar/)).not.toBeInTheDocument();
    expect(screen.queryByText(/din 2 bifate/)).not.toBeInTheDocument();
  });

  it('books the inspection for the report address and offers another check', async () => {
    await renderAppRoute(`/check/result/${SEEDED_REPORT.id}?chapter=safety`, {
      auth: signedInAs(),
    });

    expect(
      within(await screen.findByRole('region', { name: next.title })).getByRole('link', {
        name: new RegExp(`^${next.book}`, 'u'),
      }),
    ).toHaveAttribute('href', `/inspection?report=${SEEDED_REPORT.id}`);
    expect(screen.getByRole('link', { name: next.another })).toHaveAttribute('href', '/check');
  });

  it('does not pass a shared report to the inspection booking', async () => {
    await renderAppRoute(
      `/check/result/${SEEDED_REPORT.id}?chapter=safety&share=${SEEDED_SHARE_TOKEN}`,
      { auth: signedOut },
    );

    expect(
      within(await screen.findByRole('region', { name: next.title })).getByRole('link', {
        name: new RegExp(`^${next.book}`, 'u'),
      }),
    ).toHaveAttribute('href', '/inspection');
  });
});
