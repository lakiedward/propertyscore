import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import en from '@/i18n/locales/en/smartCheck.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { signedInAs } from '@/test/factories/auth';
import { FREIDORF_REPORT_RESULT, buildReportRow } from '@/test/factories/smart-check-report';
import { SEEDED_REPORT } from '@/test/msw/handlers/smart-check';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';
import { parseReportResult } from '../../../report.utils';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

function buildRunwayReport(name: string | null) {
  const parsed = parseReportResult(FREIDORF_REPORT_RESULT);
  if (!parsed?.sections.noise) throw new Error('fixture has no noise section');
  return buildReportRow({
    result: {
      ...FREIDORF_REPORT_RESULT,
      noise: {
        ...parsed.sections.noise,
        sources: [
          { kind: 'air', source_class: 'runway', name, distance_m: 120 },
          ...parsed.sections.noise.sources,
        ],
      },
    },
  });
}

describe('NoiseChapter', { timeout: 20_000 }, () => {
  it('shows the day and night level and the loudest sources at the address', async () => {
    await renderAppRoute(`/check/result/${SEEDED_REPORT.id}?chapter=noise`, {
      auth: signedInAs(),
    });

    expect(await screen.findByRole('heading', { level: 2, name: /55–60 dB/ })).toBeVisible();
    expect(screen.getByText('45–50 dB')).toBeInTheDocument();
    const map = screen.getByRole('region', { name: ro.report.chapters.noise.map.label });
    expect(within(map).getByText('Strada Ardealului')).toBeInTheDocument();
    expect(within(map).getByText(ro.report.chapters.noise.names.tram)).toBeInTheDocument();
  });

  it('lists the four sound references and the colour legend', async () => {
    await renderAppRoute(`/check/result/${SEEDED_REPORT.id}?chapter=noise`, {
      auth: signedInAs(),
    });

    expect(await screen.findByText(ro.report.chapters.noise.references['40'])).toBeInTheDocument();
    expect(screen.getByText(ro.report.chapters.noise.references['70'])).toBeInTheDocument();
    expect(screen.getByText(ro.report.chapters.noise.map.estimate)).toBeInTheDocument();
  });

  it.each([
    ['ro', ro.report.chapters.noise.names.air, ro.report.chapters.noise.classes.runway],
    ['en', en.report.chapters.noise.names.air, en.report.chapters.noise.classes.runway],
  ] as const)(
    'shows the airport runway fallback name and class label in %s',
    async (locale, expectedName, expectedClass) => {
      const report = buildRunwayReport(null);
      server.use(
        http.get(supabaseUrl('/rest/v1/online_reports'), () => HttpResponse.json([report])),
      );

      await renderAppRoute(`/check/result/${report.id}?chapter=noise`, {
        auth: signedInAs(),
        locale,
      });

      expect(await screen.findByText(expectedName)).toBeInTheDocument();
      const summary = screen.getByRole('complementary');
      expect(within(summary).getByText(expectedName)).toBeInTheDocument();
      expect(within(summary).getByText(expectedClass)).toBeInTheDocument();
    },
  );

  it('keeps an explicit runway name while showing the runway class label', async () => {
    const report = buildRunwayReport('11/29');
    server.use(http.get(supabaseUrl('/rest/v1/online_reports'), () => HttpResponse.json([report])));

    await renderAppRoute(`/check/result/${report.id}?chapter=noise`, {
      auth: signedInAs(),
      locale: 'ro',
    });

    expect(await screen.findByText('11/29')).toBeInTheDocument();
    const summary = screen.getByRole('complementary');
    expect(within(summary).getByText('11/29')).toBeInTheDocument();
    expect(within(summary).getByText(ro.report.chapters.noise.classes.runway)).toBeInTheDocument();
  });
});
